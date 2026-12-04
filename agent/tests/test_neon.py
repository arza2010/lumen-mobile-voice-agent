"""Writes a few rows to the real Neon database, then removes them.
Skipped unless DATABASE_URL is set in agent/.env.local. Uses no paid service."""
import os

import pytest
from dotenv import load_dotenv

from db import ENV_FILE, PgStore
from tools import CallContext, Tools

load_dotenv(ENV_FILE)
pytestmark = [
    pytest.mark.neon,
    pytest.mark.skipif(not os.environ.get("DATABASE_URL"), reason="DATABASE_URL not set"),
]


def test_tools_write_to_neon(monkeypatch):
    monkeypatch.delenv("LOOKUP_FORCE", raising=False)
    store = PgStore()
    call_id = store.start_call()
    try:
        tools = Tools(store, CallContext(call_id=call_id))
        tools.lookup_account("40012345", "Priya Nair")
        tools.propose_plan_change("5G unlimited")
        assert tools.confirm_plan_change("yes")["status"] == "request_recorded"
        assert tools.open_ticket("Internet down")["status"] == "ticket_opened"
        assert tools.create_handoff("caller_requested")["status"] == "handoff_created"
        store.end_call(call_id, outcome="handoff", verified=True)
        with store._c().cursor() as cur:
            for table, expected in [("tool_calls", 5), ("plan_change_requests", 1),
                                    ("tickets", 1), ("handoffs", 1)]:
                cur.execute(f"SELECT count(*) FROM {table} WHERE call_id = %s", (call_id,))
                assert cur.fetchone()[0] == expected, table
    finally:
        with store._c().cursor() as cur:
            cur.execute("DELETE FROM calls WHERE id = %s", (call_id,))  # cascades
        store.close()


def test_turns_and_test_results_write_to_neon():
    store = PgStore()
    call_id = store.start_call()
    run_id = store.start_test_run("test/model", "text")
    try:
        store.add_turn(call_id, 0, "user", "What is my bill?", {"transcription_delay": 0.3})
        store.add_turn(call_id, 1, "assistant", "799 rupees.", {"llm_node_ttft": 0.42, "e2e_latency": 1.0})
        store.add_turn(call_id, 1, "assistant", "duplicate index is ignored", {})
        store.add_test_result(run_id, 1, "Bill this month", True, None)
        store.add_test_result(run_id, 9, "Interrupt", False, "note")
        store.end_call(call_id, outcome="resolved", verified=True, llm_model="test/model",
                       llm_in_tokens=100, llm_out_tokens=10, est_cost_usd=0.0001)
        with store._c().cursor() as cur:
            cur.execute("SELECT idx, role, llm_node_ttft FROM turns WHERE call_id = %s ORDER BY idx", (call_id,))
            rows = cur.fetchall()
            assert [(r[0], r[1]) for r in rows] == [(0, "user"), (1, "assistant")]
            assert float(rows[1][2]) == 0.42
            cur.execute("SELECT count(*) FROM test_results WHERE run_id = %s", (run_id,))
            assert cur.fetchone()[0] == 2
    finally:
        with store._c().cursor() as cur:
            cur.execute("DELETE FROM calls WHERE id = %s", (call_id,))
            cur.execute("DELETE FROM test_runs WHERE id = %s", (run_id,))  # cascades
        store.close()
