"""In-memory store. Same methods as PgStore in db.py, used by tests and offline runs."""


class MemoryStore:
    def __init__(self):
        self.calls = {}
        self.tool_calls = []
        self.plan_changes = []
        self.tickets = []
        self.handoffs = []
        self.turns = []
        self.test_runs = []
        self.test_results = []
        self._next_call = 1

    def start_call(self, channel: str = "voice") -> int:
        call_id = self._next_call
        self._next_call += 1
        self.calls[call_id] = {"verified": False, "channel": channel}
        return call_id

    def end_call(self, call_id: int, **fields) -> None:
        self.calls[call_id].update(fields)

    def log_tool_call(self, call_id, name, args, status, ok, duration_ms) -> None:
        self.tool_calls.append(
            {"call_id": call_id, "name": name, "args": args, "status": status,
             "ok": ok, "duration_ms": duration_ms}
        )

    def add_plan_change(self, call_id, account_number, from_plan, to_plan) -> int:
        self.plan_changes.append(
            {"call_id": call_id, "account_number": account_number,
             "from_plan": from_plan, "to_plan": to_plan, "status": "pending"}
        )
        return len(self.plan_changes)

    def add_ticket(self, call_id, account_number, area, summary) -> int:
        self.tickets.append(
            {"call_id": call_id, "account_number": account_number,
             "area": area, "summary": summary, "status": "open"}
        )
        return len(self.tickets)

    def add_handoff(self, call_id, reason, summary) -> int:
        self.handoffs.append({"call_id": call_id, "reason": reason, "summary": summary})
        return len(self.handoffs)

    def add_turn(self, call_id, idx, role, text, metrics=None) -> None:
        self.turns.append({"call_id": call_id, "idx": idx, "role": role, "text": text,
                           "metrics": dict(metrics or {})})

    def start_test_run(self, model, mode="text", suite="lines") -> int:
        self.test_runs.append({"model": model, "mode": mode, "suite": suite})
        return len(self.test_runs)

    def add_test_result(self, run_id, line_no, label, passed, notes=None,
                        case_id=None, grp=None, rule=None) -> None:
        self.test_results.append({"run_id": run_id, "line_no": line_no, "label": label,
                                  "passed": passed, "notes": notes,
                                  "case_id": case_id, "grp": grp, "rule": rule})
