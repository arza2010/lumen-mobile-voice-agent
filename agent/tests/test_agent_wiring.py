"""Free tests: no model, no network. They check the parts around the model.

- the agent exposes exactly the six tools, and each one reaches the logic and the store
- the prompt covers every rule and tool the logic offers
- the model is pinned and swappable
- the recorder writes turns, usage, cost, outcome and a report file
- the 17 labels match the dashboard
"""
import json
import re
from pathlib import Path
from types import SimpleNamespace

import pytest

import agent as agent_module
from agent import LumenAgent, build_llm, model_name, new_call
from lines import LABELS
from livekit.agents.llm import ChatMessage
from livekit.agents.metrics import LLMModelUsage, STTModelUsage, TTSModelUsage
from metrics import CallRecorder
from pricing import estimate_cost
from prompts import GREETING, INSTRUCTIONS
from store import MemoryStore
from tools import HANDOFF_REASONS

REPO = Path(__file__).resolve().parents[2]
TOOL_NAMES = {"lookup_account", "propose_plan_change", "confirm_plan_change",
              "check_outage", "open_ticket", "create_handoff"}
# Plus LiveKit's prebuilt end_call (R10). It has no logic of ours, so it is not in TOOL_NAMES.
ALL_TOOL_NAMES = TOOL_NAMES | {"end_call"}


def tool(agent, name):
    return next(t for t in agent.tools if t.info.name == name)


# ---- tools reach the logic and the store ---------------------------------------------------

async def test_agent_exposes_exactly_the_six_tools_plus_end_call():
    agent, _ = new_call(MemoryStore(), greet=False)
    assert {t.info.name for t in agent.tools} == ALL_TOOL_NAMES


async def test_every_tool_has_a_description_for_the_model():
    agent, _ = new_call(MemoryStore(), greet=False)
    for t in agent.tools:
        assert t.info.description and len(t.info.description) > 30, t.info.name


async def test_tool_wrappers_run_the_real_logic_and_log_to_the_store(monkeypatch):
    monkeypatch.delenv("LOOKUP_FORCE", raising=False)
    store = MemoryStore()
    agent, ctx = new_call(store, greet=False)
    out = await tool(agent, "lookup_account")(None, "4 0 0 1 2 3 4 5", "priya nair")
    assert out["status"] == "ok" and out["bill_this_month"] == 799
    assert (await tool(agent, "propose_plan_change")(None, "5G unlimited"))["status"] == "needs_confirmation"
    assert store.plan_changes == []                       # nothing recorded before the yes
    assert (await tool(agent, "confirm_plan_change")(None, "yes"))["status"] == "request_recorded"
    assert store.plan_changes[0]["status"] == "pending"   # a request, never applied
    assert (await tool(agent, "check_outage")(None))["area"] == "Indiranagar"
    assert (await tool(agent, "open_ticket")(None, "internet down"))["status"] == "ticket_opened"
    assert (await tool(agent, "create_handoff")(None, "caller_requested"))["status"] == "handoff_created"
    assert [t["name"] for t in store.tool_calls] == [
        "lookup_account", "propose_plan_change", "confirm_plan_change",
        "check_outage", "open_ticket", "create_handoff"]
    assert ctx.handoff_made


async def test_tool_failure_comes_back_as_a_status_not_an_exception():
    agent, _ = new_call(MemoryStore(), greet=False)
    out = await tool(agent, "lookup_account")(None, "99999001", "Anyone")
    assert out == {"status": "timeout"}


# ---- the prompt covers the rules ------------------------------------------------------------

def test_prompt_mentions_every_tool_and_handoff_reason():
    for name in TOOL_NAMES:
        assert name in INSTRUCTIONS, name
    for reason in HANDOFF_REASONS:
        assert reason in INSTRUCTIONS, reason


def test_prompt_covers_the_rules():
    text = INSTRUCTIONS.lower()
    for needle in ["verify first", "never say", "timeout", "not_found", "empty", "verification_failed",
                   "no one joins this call live", "repeat", "out of scope", "digit by digit",
                   "request has been recorded", "manager must approve"]:
        assert needle in text, needle


def test_greeting_says_what_the_agent_can_help_with():
    g = GREETING.lower()
    assert "lumen mobile" in g
    for topic in ["bill", "plan", "outage"]:
        assert topic in g


# ---- the model is pinned and swappable --------------------------------------------------------

def test_model_is_pinned_not_auto(monkeypatch):
    monkeypatch.delenv("LLM_MODEL", raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key-not-real")
    assert model_name() == "google/gemini-3.1-flash-lite"
    llm = build_llm()
    assert llm.model == "google/gemini-3.1-flash-lite"
    assert "auto" not in llm.model and "latest" not in llm.model


def test_model_swaps_with_one_env_var(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key-not-real")
    monkeypatch.setenv("LLM_MODEL", "google/gemini-3.8-flash")
    assert build_llm().model == "google/gemini-3.8-flash"


def test_reasoning_effort_defaults_to_low_and_can_be_changed(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key-not-real")
    seen = []
    monkeypatch.setattr(agent_module.openai.LLM, "with_openrouter",
                        classmethod(lambda cls, **kw: seen.append(kw) or object()))
    monkeypatch.delenv("LLM_REASONING_EFFORT", raising=False)
    build_llm()
    monkeypatch.setenv("LLM_REASONING_EFFORT", "high")
    build_llm()
    monkeypatch.setenv("LLM_REASONING_EFFORT", "")
    build_llm()
    assert [kw.get("reasoning_effort") for kw in seen] == ["low", "high", None]
    assert all(kw["model"] == "google/gemini-3.1-flash-lite" for kw in seen)


def test_unknown_provider_is_refused(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "somewhere-else")
    with pytest.raises(ValueError):
        build_llm()


# ---- recorder -----------------------------------------------------------------------------------

class FakeSession:
    """Just enough of AgentSession for the recorder: on() and usage."""

    def __init__(self, usage=()):
        self.handlers = {}
        self.usage = SimpleNamespace(model_usage=list(usage))

    def on(self, event, cb):
        self.handlers[event] = cb

    def say(self, role, text, **metrics):
        item = ChatMessage(role=role, content=[text], metrics=metrics)
        self.handlers["conversation_item_added"](SimpleNamespace(item=item))


USAGE = [
    LLMModelUsage(provider="openai", model="google/gemini-3.8-flash", input_tokens=20_000, output_tokens=800),
    STTModelUsage(provider="x", model="y", audio_duration=60.0),
    TTSModelUsage(provider="x", model="y", characters_count=450),
]


async def run_call(tmp_path, store, ctx_changes=None, turns=()):
    from tools import CallContext
    ctx = CallContext(call_id=store.start_call())
    for key, value in (ctx_changes or {}).items():
        setattr(ctx, key, value)
    session = FakeSession(USAGE)
    rec = CallRecorder(session, store, ctx, "google/gemini-3.8-flash", reports_dir=tmp_path)
    rec.start()
    for role, text, metrics in turns:
        session.say(role, text, **metrics)
    return ctx, await rec.finish()


async def test_recorder_writes_turns_in_order_with_latency(tmp_path):
    store = MemoryStore()
    _, report = await run_call(tmp_path, store, turns=[
        ("user", "What is my bill?", {"transcription_delay": 0.3, "end_of_turn_delay": 0.4}),
        ("assistant", "It is 799 rupees.", {"llm_node_ttft": 0.5, "tts_node_ttfb": 0.2, "e2e_latency": 1.1}),
    ])
    assert [(t["idx"], t["role"]) for t in store.turns] == [(0, "user"), (1, "assistant")]
    assert store.turns[0]["metrics"] == {"transcription_delay": 0.3, "end_of_turn_delay": 0.4}
    assert store.turns[1]["metrics"]["e2e_latency"] == 1.1
    assert report["turns"][1]["llm_node_ttft"] == 0.5


async def test_recorder_totals_usage_and_estimates_cost(tmp_path):
    store = MemoryStore()
    ctx, report = await run_call(tmp_path, store, turns=[("assistant", "Hello.", {})])
    call = store.calls[ctx.call_id]
    assert call["llm_in_tokens"] == 20_000 and call["llm_out_tokens"] == 800
    assert call["stt_audio_seconds"] == 60.0 and call["tts_chars"] == 450
    # 20k in at 0.825/M + 800 out at 4.125/M + 1 min STT + 450 chars TTS
    expected = 0.0165 + 0.0033 + 0.0048 + 0.0135
    assert call["est_cost_usd"] == pytest.approx(expected, abs=1e-5)
    assert report["cost_is_estimate"] is True


async def test_recorder_outcomes(tmp_path):
    cases = [
        ({"handoff_made": True}, [("user", "human please", {}), ("assistant", "Done.", {})], "handoff"),
        ({}, [("user", "hello", {}), ("assistant", "Hi.", {})], "resolved"),
        ({}, [("assistant", "Hello.", {}), ("user", "what is my bill", {})], "abandoned"),
        # Said goodbye after being helped, hung up before the agent's reply: finished, not abandoned.
        ({}, [("assistant", "Hello.", {}), ("user", "my bill?", {}), ("assistant", "799 rupees. Anything else?", {}),
              ("user", "Not really.", {})], "resolved"),
        # Same sign-off straight after the greeting: nothing was done, so it still counts as left early.
        ({}, [("assistant", "Hello.", {}), ("user", "No thanks.", {})], "abandoned"),
        # A question that merely starts with "no" is a request, not a goodbye.
        ({}, [("assistant", "Hello.", {}), ("user", "my bill?", {}), ("assistant", "799 rupees. Anything else?", {}),
              ("user", "No, what about my renewal date", {})], "abandoned"),
    ]
    for changes, turns, expected in cases:
        store = MemoryStore()
        ctx, _ = await run_call(tmp_path, store, changes, turns)
        assert store.calls[ctx.call_id]["outcome"] == expected


def test_is_closing_only_matches_short_sign_offs():
    from metrics import is_closing
    for yes in ["Not really.", "Alright. That's it. Thank you.", "No, that's all.", "Okay thanks, bye",
                "Nothing else, thank you so much"]:
        assert is_closing(yes), yes
    for no in ["No, I want a person", "No wait, what about my plan", "Thanks. What is my renewal date?",
               "What is my bill", "", "Yes"]:
        assert not is_closing(no), no


async def test_recorder_saves_caller_and_a_report_file_you_can_open(tmp_path):
    from mock_data import load_accounts
    store = MemoryStore()
    account = load_accounts()["accounts"]["40012345"]
    ctx, report = await run_call(tmp_path, store, {"verified": account}, [("assistant", "Hi.", {})])
    call = store.calls[ctx.call_id]
    assert call["verified"] is True and call["account_number"] == "40012345"
    data = json.loads(Path(report["report_file"]).read_text())
    assert data["call_id"] == ctx.call_id and data["turns"][0]["text"] == "Hi."


def test_cost_estimate_is_none_for_an_unpriced_model():
    assert estimate_cost("some/unknown-model", 1000, 100) is None


# ---- the 17 lines ---------------------------------------------------------------------------------

def test_labels_match_the_dashboard():
    ts = (REPO / "web/lib/dashboard-data.ts").read_text()
    block = ts[ts.index("TEST_LABELS = ["):]
    block = block[:block.index("];")]
    web = [m.replace("\\'", "'") for m in re.findall(r"'((?:[^'\\]|\\.)*)'|\"([^\"]*)\"", block) for m in m if m]
    assert web == [LABELS[i] for i in sorted(LABELS)]
    assert len(LABELS) == 17


def test_every_line_has_a_model_backed_test():
    lines = set()
    for name in ("test_lines.py", "test_extra.py"):
        lines |= {int(n) for n in re.findall(r"@pytest\.mark\.line\((\d+)", (Path(__file__).parent / name).read_text())}
    assert lines == set(LABELS)


def test_agent_module_has_no_leftover_auto_model():
    assert "auto" not in agent_module.DEFAULT_MODEL


# ---- the spend cap -----------------------------------------------------------------------------

def test_budget_cap_stops_the_run(monkeypatch):
    import budget
    monkeypatch.setattr(budget, "CAP", 0.01)
    monkeypatch.setattr(budget, "_done", 0.0)
    budget.check("google/gemini-3.8-flash", 1000, 100)           # about $0.001, fine
    with pytest.raises(budget.BudgetReached):
        budget.check("google/gemini-3.8-flash", 20_000, 0)       # about $0.015, over the cap
    budget.add_finished("google/gemini-3.8-flash", 20_000, 0)
    with pytest.raises(budget.BudgetReached):
        budget.check("google/gemini-3.8-flash")                  # finished calls count too


def test_unpriced_model_uses_the_dearest_known_price():
    import budget
    from pricing import LLM_PRICES
    assert budget.price_for("some/unknown") == max(LLM_PRICES.values())


def test_calls_are_marked_voice_or_text():
    store = MemoryStore()
    _, voice = new_call(store, greet=False)  # default is voice
    _, text = new_call(store, greet=False, channel="text")
    assert store.calls[text.call_id]["channel"] == "text"
    assert store.calls[voice.call_id]["channel"] == "voice"


# ---- the caller screen's demo list ----------------------------------------------------------------

def test_web_demo_callers_match_the_mock_data():
    """The public 'Try it' panel lists made-up callers. It must not drift from the agent's data."""
    from mock_data import load_accounts
    ts = (REPO / "web/lib/demo-callers.ts").read_text()
    data = load_accounts()
    shown = dict(re.findall(r"number: '(\d{8})',\s*name: '([^']+)'", ts))
    # The "lookup breaks" scenario pairs a forced-failure number with any name; it is not an account.
    shown = {n: name for n, name in shown.items() if n not in data["forced_failures"]}
    assert shown == {n: a["name"] for n, a in data["accounts"].items()}
    failures = re.findall(r"number: '(\d{8})',\s*effect:", ts)
    assert sorted(failures) == sorted(data["forced_failures"])


def test_every_shutdown_callback_is_a_coroutine_function():
    """LiveKit awaits each shutdown callback. A lambda that returns a bool (task.cancel()) broke every call."""
    import ast
    tree = ast.parse((Path(__file__).resolve().parents[1] / "src/worker.py").read_text())
    async_defs = {n.name for n in ast.walk(tree) if isinstance(n, ast.AsyncFunctionDef)}
    registered = [c.args[0] for c in ast.walk(tree)
                  if isinstance(c, ast.Call) and getattr(c.func, "attr", "") == "add_shutdown_callback"]
    assert registered, "no shutdown callbacks found"
    for arg in registered:
        assert isinstance(arg, ast.Name) and arg.id in async_defs, ast.dump(arg)
