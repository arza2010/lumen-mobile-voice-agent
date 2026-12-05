"""Free tests for the cards the caller's screen shows. No model, no network."""
import json

from agent import new_call
import cards
from cards import card_for
from store import MemoryStore


def tool(agent, name):
    return next(t for t in agent.tools if t.info.name == name)


async def run_flow():
    sent = []

    async def emit(card):
        sent.append(card)

    agent, _ = new_call(MemoryStore(), greet=False, emit=emit)
    await tool(agent, "lookup_account")(None, "40012345", "Priya Nair")
    await tool(agent, "propose_plan_change")(None, "5G unlimited")
    await tool(agent, "confirm_plan_change")(None, "yes")
    await tool(agent, "check_outage")(None)
    await tool(agent, "open_ticket")(None, "internet down")
    await tool(agent, "create_handoff")(None, "caller_requested")
    return sent


async def test_each_tool_sends_one_card_in_order():
    sent = await run_flow()
    assert [c["kind"] for c in sent] == ["account", "plan_change", "plan_change", "outage", "ticket", "handoff"]
    assert [c.get("step") for c in sent if c["kind"] == "plan_change"] == ["confirm", "requested"]


async def test_cards_are_plain_json_and_hide_the_full_account_number():
    sent = await run_flow()
    text = json.dumps(sent)
    assert "40012345" not in text
    assert sent[0]["account"] == "••••2345"
    assert sent[0]["bill_this_month"] == 799


async def test_a_failed_screen_does_not_break_the_tool():
    async def broken(card):
        raise RuntimeError("screen gone")

    agent, _ = new_call(MemoryStore(), greet=False, emit=broken)
    out = await tool(agent, "lookup_account")(None, "40012345", "Priya Nair")
    assert out["status"] == "ok"


def test_failed_lookups_show_a_notice_with_no_account_data():
    for status in ("timeout", "not_found", "empty", "verification_failed", "invalid_number"):
        card = card_for("lookup_account", {"status": status})
        assert card["kind"] == "notice" and card["title"] and card["text"]
    # Never say which of number or name was wrong.
    assert "name" not in card_for("lookup_account", {"status": "verification_failed"})["text"].lower()


def test_declined_plan_change_is_shown_as_cancelled():
    assert card_for("confirm_plan_change", {"status": "cancelled"}) == {"kind": "plan_change", "step": "cancelled"}


def test_no_card_for_results_that_need_none():
    assert card_for("propose_plan_change", {"status": "already_on_plan"}) is None
    assert card_for("check_outage", {"status": "unknown_area"}) is None


def test_call_card_carries_the_call_id():
    assert cards.call_card(7) == {"kind": "call", "call_id": 7}


def test_latency_card_splits_a_reply_into_steps():
    c = cards.latency_card(2, {"e2e_latency": 3.66, "llm_node_ttft": 1.2, "tts_node_ttfb": 0.34}, 0.41)
    assert c == {"kind": "latency", "n": 2, "wait": 0.41, "model": 1.2, "voice": 0.34,
                 "other": 1.71, "total": 3.66}
    # No separate "other" step when the parts add up to the total.
    c = cards.latency_card(1, {"e2e_latency": 1.9, "llm_node_ttft": 1.2, "tts_node_ttfb": 0.3}, 0.4)
    assert c["other"] is None
    # A reply with no timing makes no card.
    assert cards.latency_card(1, {}, None) is None
