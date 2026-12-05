"""Neon Postgres store. Same methods as MemoryStore in store.py.

One connection per call, opened lazily and reused, so each write is a single round trip.
In Phase 3 the agent runs these in a worker thread so they never block the voice loop.
"""
import json
import os
from pathlib import Path

import psycopg
from dotenv import load_dotenv

ENV_FILE = Path(__file__).resolve().parent.parent / ".env.local"


def database_url() -> str:
    load_dotenv(ENV_FILE)
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        raise RuntimeError("DATABASE_URL is not set. Put it in agent/.env.local.")
    return url


class PgStore:
    def __init__(self, url: str | None = None):
        self._url = url or database_url()
        self._conn = None

    def _c(self):
        if self._conn is None or self._conn.closed:
            self._conn = psycopg.connect(self._url, autocommit=True)
        return self._conn

    def close(self) -> None:
        if self._conn is not None and not self._conn.closed:
            self._conn.close()

    def _one(self, sql: str, params: tuple):
        with self._c().cursor() as cur:
            cur.execute(sql, params)
            return cur.fetchone()[0]

    def start_call(self, channel: str = "voice") -> int:
        return self._one("INSERT INTO calls (channel) VALUES (%s) RETURNING id", (channel,))

    _END_FIELDS = {
        "ended_at", "minutes", "outcome", "verified", "llm_model", "stt_audio_seconds",
        "llm_in_tokens", "llm_out_tokens", "tts_chars", "est_cost_usd",
        "account_number", "caller_name", "scenario",
    }

    def end_call(self, call_id: int, **fields) -> None:
        bad = set(fields) - self._END_FIELDS
        if bad:
            raise ValueError(f"unknown call fields: {sorted(bad)}")
        if not fields:
            return
        sets = ", ".join(f"{k} = %s" for k in fields)
        with self._c().cursor() as cur:
            cur.execute(f"UPDATE calls SET {sets} WHERE id = %s", (*fields.values(), call_id))

    def log_tool_call(self, call_id, name, args, status, ok, duration_ms) -> None:
        with self._c().cursor() as cur:
            cur.execute(
                "INSERT INTO tool_calls (call_id, name, args, status, ok, duration_ms)"
                " VALUES (%s, %s, %s, %s, %s, %s)",
                (call_id, name, json.dumps(args), status, ok, duration_ms),
            )

    def add_plan_change(self, call_id, account_number, from_plan, to_plan) -> int:
        return self._one(
            "INSERT INTO plan_change_requests (call_id, account_number, from_plan, to_plan)"
            " VALUES (%s, %s, %s, %s) RETURNING id",
            (call_id, account_number, from_plan, to_plan),
        )

    def add_ticket(self, call_id, account_number, area, summary) -> int:
        return self._one(
            "INSERT INTO tickets (call_id, account_number, area, summary)"
            " VALUES (%s, %s, %s, %s) RETURNING id",
            (call_id, account_number, area, summary),
        )

    def add_handoff(self, call_id, reason, summary) -> int:
        return self._one(
            "INSERT INTO handoffs (call_id, reason, summary) VALUES (%s, %s, %s) RETURNING id",
            (call_id, reason, summary),
        )

    # Per-turn latency fields, as named by LiveKit (ChatMessage.metrics).
    _TURN_METRICS = ("transcription_delay", "end_of_turn_delay", "llm_node_ttft",
                     "tts_node_ttfb", "e2e_latency")

    def add_turn(self, call_id, idx, role, text, metrics=None) -> None:
        m = metrics or {}
        with self._c().cursor() as cur:
            cur.execute(
                "INSERT INTO turns (call_id, idx, role, text, transcription_delay,"
                " end_of_turn_delay, llm_node_ttft, tts_node_ttfb, e2e_latency, created_at)"
                " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, now())"
                " ON CONFLICT (call_id, idx) DO NOTHING",
                (call_id, idx, role, text, *[m.get(k) for k in self._TURN_METRICS]),
            )

    def start_test_run(self, model, mode="text", suite="lines") -> int:
        return self._one(
            "INSERT INTO test_runs (model, mode, suite) VALUES (%s, %s, %s) RETURNING id",
            (model, mode, suite))

    def add_test_result(self, run_id, line_no, label, passed, notes=None,
                        case_id=None, grp=None, rule=None) -> None:
        with self._c().cursor() as cur:
            cur.execute(
                "INSERT INTO test_results (run_id, line_no, label, passed, notes, case_id, grp, rule)"
                " VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                (run_id, line_no, label, passed, notes, case_id, grp, rule),
            )
