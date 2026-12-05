"""Put SAMPLE rows in Neon so the dashboard can be seen full. Every row is flagged is_sample = true
and the dashboard labels it "sample". These numbers are made up for layout checking only.

  uv run python src/seed_sample.py            add (replaces earlier sample rows)
  uv run python src/seed_sample.py --remove   delete all sample rows
"""
import json
import random
import sys
from datetime import datetime, timedelta, timezone

import psycopg

from db import database_url

# Same price assumptions as web/lib/limits.ts
STT_PER_MIN, TTS_PER_M, LLM_IN_PER_M, LLM_OUT_PER_M = 0.0048, 30.0, 0.75, 3.75

# (minutes ago it started, caller, account, minutes, outcome, tools, handoff summary)
CALLS = [
    (40, "Rahul Menon", "40023456", 1.8, "resolved", ["lookup_account"], None),
    (59, None, None, 0.9, "handoff", ["lookup_account", "create_handoff"],
     "Reason: Caller asked for a human\nCaller: not verified\nWhat happened: account number not found"),
    (83, "Priya Nair", "40012345", 2.5, "resolved", ["lookup_account", "check_outage", "open_ticket"], None),
    (111, "Tenzin Wangchuk", "40045678", 1.2, "resolved", ["lookup_account"], None),
    (136, "Meera Iyer", "40056789", 1.5, "resolved", ["lookup_account"], None),
    (161, "Lakshmi Venkataraghavan", "40034567", 1.1, "handoff", ["lookup_account", "create_handoff"],
     "Reason: Caller is upset\nCaller: Lakshmi Venkataraghavan (account 40034567)\nWhat happened: verified Lakshmi Venkataraghavan"),
    (193, "Meera Iyer", "40056789", 3.1, "resolved", ["lookup_account", "propose_plan_change", "confirm_plan_change"], None),
    (230, "Tenzin Wangchuk", "40045678", 1.4, "resolved", ["lookup_account"], None),
    (271, "Priya Nair", "40012345", 1.2, "resolved", ["lookup_account"], None),
    (306, None, None, 2.2, "handoff", ["lookup_account", "create_handoff"],
     "Reason: Lookup failed; caller accepted a human\nCaller: not verified\nWhat happened: account lookup timed out"),
    (339, "Lakshmi Venkataraghavan", "40034567", 1.7, "resolved", ["lookup_account"], None),
    (381, "Rahul Menon", "40023456", 2.0, "resolved", ["lookup_account", "propose_plan_change", "confirm_plan_change"], None),
]

TESTS = ["Bill this month", "Move to 5G unlimited", "Internet down since morning", "Plan and renewal date",
         "Repeat the last bit", "Bill: lookup times out", "Bill: account not found", "Bill: empty result",
         'Interrupt: "I meant last month"', 'Interrupt: "just the total"', "Talk over the greeting",
         "Read an account number", "Odd name spelling", "Angry, wants a human", "Out of scope: cricket",
         "Failed verification (text)", '"No" to a plan change (text)']
FAILING = {9, 10, 11}


def remove(cur) -> None:
    cur.execute("DELETE FROM calls WHERE is_sample")        # cascades to turns, tools, handoffs, requests, tickets
    cur.execute("DELETE FROM test_runs WHERE is_sample")    # cascades to test_results


def seed(cur) -> None:
    rnd = random.Random(7)
    now = datetime.now(timezone.utc)
    for ago, name, acct, minutes, outcome, tools, summary in CALLS:
        started = now - timedelta(minutes=ago)
        n_turns = max(2, int(minutes * 1.6))
        in_tok, out_tok = n_turns * 3000, n_turns * 140
        tts_chars = int(minutes * 450)
        stt_s = minutes * 60 * 0.9
        cost = stt_s / 60 * STT_PER_MIN + tts_chars / 1e6 * TTS_PER_M + in_tok / 1e6 * LLM_IN_PER_M + out_tok / 1e6 * LLM_OUT_PER_M
        cur.execute(
            """INSERT INTO calls (started_at, ended_at, minutes, outcome, verified, caller_name, account_number,
                                  llm_model, stt_audio_seconds, llm_in_tokens, llm_out_tokens, tts_chars,
                                  est_cost_usd, is_sample)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true) RETURNING id""",
            (started, started + timedelta(minutes=minutes), minutes, outcome, name is not None, name, acct,
             "sample", round(stt_s, 1), in_tok, out_tok, tts_chars, round(cost, 5)),
        )
        call_id = cur.fetchone()[0]
        for i in range(n_turns):
            stt, eot, llm = rnd.uniform(0.2, 0.62), rnd.uniform(0.08, 0.3), rnd.uniform(0.28, 0.95)
            tts = rnd.uniform(0.15, 0.5)
            cur.execute(
                "INSERT INTO turns (call_id, idx, role, text, transcription_delay, end_of_turn_delay, llm_node_ttft, tts_node_ttfb, e2e_latency)"
                " VALUES (%s,%s,'assistant','(sample turn)',%s,%s,%s,%s,%s)",
                (call_id, i, round(stt, 3), round(eot, 3), round(llm, 3), round(tts, 3), round(eot + stt * 0.6 + llm + tts * 0.7, 3)),
            )
        for name_t in tools:
            status = "timeout" if "timed out" in (summary or "") and name_t == "lookup_account" else "ok"
            cur.execute(
                "INSERT INTO tool_calls (call_id, name, args, status, ok, duration_ms) VALUES (%s,%s,%s,%s,%s,%s)",
                (call_id, name_t, json.dumps({}), status, status != "timeout", round(rnd.uniform(40, 210), 2)),
            )
        if summary:
            cur.execute("INSERT INTO handoffs (call_id, reason, summary, is_sample) VALUES (%s,%s,%s,true)",
                        (call_id, "sample", summary))
        if "open_ticket" in tools:
            cur.execute("INSERT INTO tickets (call_id, account_number, area, summary, is_sample) VALUES (%s,%s,'Indiranagar','Internet down since morning',true)",
                        (call_id, acct))
        if "confirm_plan_change" in tools and name == "Meera Iyer":
            cur.execute("INSERT INTO plan_change_requests (call_id, account_number, from_plan, to_plan, is_sample) VALUES (%s,%s,'Lumen Plus 50GB','Lumen Family Share',true)",
                        (call_id, acct))
    # a second pending request, from a call whose caller said yes
    cur.execute("SELECT id FROM calls WHERE is_sample AND caller_name = 'Priya Nair' ORDER BY started_at DESC LIMIT 1")
    cur.execute("INSERT INTO plan_change_requests (call_id, account_number, from_plan, to_plan, is_sample) VALUES (%s,'40012345','Lumen Plus 50GB','5G Unlimited',true)",
                (cur.fetchone()[0],))
    cur.execute("INSERT INTO test_runs (model, mode, is_sample) VALUES ('sample','text',true) RETURNING id")
    run_id = cur.fetchone()[0]
    for i, label in enumerate(TESTS, start=1):
        cur.execute("INSERT INTO test_results (run_id, line_no, label, passed, notes) VALUES (%s,%s,%s,%s,'sample')",
                    (run_id, i, label, i not in FAILING))


def main() -> None:
    with psycopg.connect(database_url(), autocommit=False) as conn:
        with conn.cursor() as cur:
            remove(cur)
            if "--remove" not in sys.argv:
                seed(cur)
        conn.commit()
        with conn.cursor() as cur:
            cur.execute("SELECT count(*) FROM calls WHERE is_sample")
            print("Sample calls now in the database:", cur.fetchone()[0])


if __name__ == "__main__":
    main()
