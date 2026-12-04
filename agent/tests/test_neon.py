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
