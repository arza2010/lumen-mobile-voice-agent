"""Tool tests. No model, no network, no database: they use MemoryStore."""
import pytest

from mock_data import load_accounts, load_outages, load_plans
from store import MemoryStore
from tools import CallContext, Tools

PRIYA = ("40012345", "Priya Nair")
ODD = ("40034567", "Lakshmi Venkataraghavan")


@pytest.fixture(autouse=True)
def no_env_force(monkeypatch):
    monkeypatch.delenv("LOOKUP_FORCE", raising=False)


@pytest.fixture
def box():
    store = MemoryStore()
    ctx = CallContext(call_id=store.start_call())
    return Tools(store, ctx), store, ctx


def verified_box():
    store = MemoryStore()
    ctx = CallContext(call_id=store.start_call())
    tools = Tools(store, ctx)
    assert tools.lookup_account(*PRIYA)["status"] == "ok"
    return tools, store, ctx


# ---- mock data ---------------------------------------------------------------

def test_data_shape():
    accounts = load_accounts()["accounts"]
    assert len(accounts) == 5
    assert all(len(n) == 8 and n.isdigit() for n in accounts)
    assert any(p["name"] == "5G Unlimited" for p in load_plans())
    assert {a["area"] for a in accounts.values()} <= set(load_outages())


# ---- R2, R3: verify, then answer from the record ------------------------------

def test_lookup_matches_record(box):
    tools, _, _ = box
    r = tools.lookup_account(*PRIYA)
    rec = load_accounts()["accounts"]["40012345"]
    assert r["status"] == "ok"
    assert r["bill_this_month"] == rec["bill_this_month"] == 799.0
    assert r["bill_last_month"] == rec["bill_last_month"]
    assert r["plan"] == rec["plan"] and r["renewal_date"] == rec["renewal_date"]


def test_number_with_spaces_and_hyphens_is_accepted(box):
    tools, _, _ = box
    assert tools.lookup_account("4001 2345", "Priya Nair")["status"] == "ok"
    assert tools.lookup_account("4001-2345", "priya  nair")["status"] == "ok"


def test_odd_spelling_must_match_exactly_apart_from_case(box):
    tools, _, _ = box
    assert tools.lookup_account(*ODD)["status"] == "ok"
    assert tools.lookup_account("40034567", "Lakshmi Venkatraghavan")["status"] == "verification_failed"


def test_wrong_name_gives_no_data(box):
    tools, _, ctx = box
    r = tools.lookup_account("40012345", "Someone Else")
    assert r["status"] == "verification_failed"
    assert "bill_this_month" not in r and "plan" not in r
    assert ctx.verified is None


def test_unknown_number_is_not_found(box):
    tools, _, _ = box
    assert tools.lookup_account("12345678", "Priya Nair")["status"] == "not_found"


def test_short_number_is_invalid(box):
    tools, _, _ = box
    assert tools.lookup_account("4001234", "Priya Nair")["status"] == "invalid_number"


# ---- R6: forced failures never invent data ------------------------------------

@pytest.mark.parametrize("number, status", [
    ("99999001", "timeout"), ("99999002", "not_found"), ("99999003", "empty"),
])
def test_special_numbers_force_failures(box, number, status):
    tools, _, ctx = box
    r = tools.lookup_account(number, "Priya Nair")
    assert r["status"] == status
    assert "bill_this_month" not in r
    assert ctx.verified is None


@pytest.mark.parametrize("force", ["timeout", "not_found", "empty"])
def test_force_setting_overrides_a_valid_account(force):
    store = MemoryStore()
    tools = Tools(store, CallContext(call_id=store.start_call()), force=force)
    r = tools.lookup_account(*PRIYA)
    assert r["status"] == force and "bill_this_month" not in r


def test_force_env_var(monkeypatch):
    monkeypatch.setenv("LOOKUP_FORCE", "timeout")
    store = MemoryStore()
    tools = Tools(store, CallContext(call_id=store.start_call()))
    assert tools.lookup_account(*PRIYA)["status"] == "timeout"


def test_timeout_is_logged_as_fail_but_not_found_is_a_pass(box):
    tools, store, _ = box
    tools.lookup_account("99999001", "x")
    tools.lookup_account("99999002", "x")
    assert [t["ok"] for t in store.tool_calls] == [False, True]
    assert all(t["duration_ms"] >= 0 for t in store.tool_calls)


# ---- R4: plan change is a request, confirmed first ----------------------------

def test_propose_needs_verification(box):
    tools, store, _ = box
    assert tools.propose_plan_change("5G unlimited")["status"] == "not_verified"
    assert store.plan_changes == []


def test_propose_reads_back_and_records_nothing():
    tools, store, _ = verified_box()
    r = tools.propose_plan_change("5G unlimited")
    assert r["status"] == "needs_confirmation"
    assert r["new_plan"] == "5G Unlimited" and r["current_plan"] == "Lumen Plus 50GB"
    assert store.plan_changes == []


def test_yes_records_a_pending_request_not_a_change():
    tools, store, _ = verified_box()
    tools.propose_plan_change("5G unlimited")
    r = tools.confirm_plan_change("yes")
    assert r["status"] == "request_recorded"
    assert "NOT been applied" in r["note"]
    assert len(store.plan_changes) == 1
    pc = store.plan_changes[0]
    assert (pc["status"], pc["to_plan"], pc["from_plan"]) == ("pending", "5G Unlimited", "Lumen Plus 50GB")


def test_no_records_nothing():
    tools, store, ctx = verified_box()
    tools.propose_plan_change("5G unlimited")
    assert tools.confirm_plan_change("no")["status"] == "cancelled"
    assert store.plan_changes == [] and ctx.pending_plan is None


def test_cannot_confirm_without_a_proposal():
    tools, store, _ = verified_box()
    assert tools.confirm_plan_change("yes")["status"] == "nothing_to_confirm"
    assert store.plan_changes == []


def test_confirmation_works_only_once():
    tools, store, _ = verified_box()
    tools.propose_plan_change("5G unlimited")
    tools.confirm_plan_change("yes")
    assert tools.confirm_plan_change("yes")["status"] == "nothing_to_confirm"
    assert len(store.plan_changes) == 1


def test_bad_answers_and_bad_plans():
    tools, store, _ = verified_box()
    assert tools.propose_plan_change("Platinum Galaxy")["status"] == "unknown_plan"
    assert tools.propose_plan_change("Lumen Plus 50GB")["status"] == "already_on_plan"
    tools.propose_plan_change("5G unlimited")
    assert tools.confirm_plan_change("maybe")["status"] == "invalid_decision"
    assert store.plan_changes == []


# ---- R5: outage or ticket ------------------------------------------------------

def test_outage_uses_the_callers_area():
    tools, _, _ = verified_box()          # Priya lives in Indiranagar
    r = tools.check_outage()
    assert (r["status"], r["area"], r["area_status"]) == ("ok", "Indiranagar", "outage")


def test_outage_by_named_area_without_verification(box):
    tools, _, _ = box
    assert tools.check_outage("whitefield")["area_status"] == "degraded"
    assert tools.check_outage()["status"] == "unknown_area"
    assert tools.check_outage("Narnia")["status"] == "unknown_area"


def test_open_ticket_is_saved_with_account():
    tools, store, _ = verified_box()
    r = tools.open_ticket("Internet down since morning")
    assert r["status"] == "ticket_opened" and r["area"] == "Indiranagar"
    assert store.tickets[0]["account_number"] == "40012345"


def test_open_ticket_needs_an_area(box):
    tools, store, _ = box
    assert tools.open_ticket("Internet down")["status"] == "unknown_area"
    assert store.tickets == []


# ---- R7, R9: handoff summary ---------------------------------------------------

def test_handoff_summary_has_reason_caller_and_events():
    tools, store, _ = verified_box()
    tools.check_outage()
    r = tools.create_handoff("caller_angry", note="Wants an engineer visit")
    assert r["status"] == "handoff_created"
    for text in ("Caller is upset", "Priya Nair", "verified Priya Nair", "Indiranagar", "engineer visit"):
        assert text in r["summary"]
    assert store.handoffs[0]["reason"] == "caller_angry"


def test_handoff_without_verification_and_bad_reason(box):
    tools, store, _ = box
    r = tools.create_handoff("caller_requested")
    assert "not verified" in r["summary"]
    assert tools.create_handoff("because")["status"] == "invalid_reason"
    assert len(store.handoffs) == 1


def test_titles_and_spacing_do_not_break_verification():
    """Callers say "Ms. Priya Nair". The title is not part of the name on the account."""
    tools, _, _ = verified_box()
    assert tools.lookup_account("40012345", "Ms. Priya Nair")["status"] == "ok"


def test_area_spoken_with_different_spacing_still_matches(box):
    tools, _, _ = box
    for spoken in ("Indira nagar", "indiranagar", "HSR", "hsr layout", "White field"):
        assert tools.check_outage(spoken)["status"] == "ok", spoken
    assert tools.check_outage("Mars")["status"] == "unknown_area"
    assert tools.check_outage("in")["status"] == "unknown_area"   # too short to guess


def test_partial_plan_names_match_only_when_one_plan_fits():
    tools, _, _ = verified_box()
    for said, expected in (("Lumen Basic", "Lumen Basic 10GB"), ("the Basic plan", "Lumen Basic 10GB"),
                           ("Family Share", "Lumen Family Share"), ("unlimited", "5G Unlimited"),
                           ("5G", "5G Unlimited")):
        r = tools.propose_plan_change(said)
        assert r["status"] == "needs_confirmation" and r["new_plan"] == expected, (said, r)
    assert tools.propose_plan_change("Ultra Platinum")["status"] == "unknown_plan"
    assert tools.propose_plan_change("Lumen")["status"] == "unknown_plan"   # fits several plans
