"""In-memory store. Same methods as PgStore in db.py, used by tests and offline runs."""


class MemoryStore:
    def __init__(self):
        self.calls = {}
        self.tool_calls = []
        self.plan_changes = []
        self.tickets = []
        self.handoffs = []
        self._next_call = 1

    def start_call(self) -> int:
        call_id = self._next_call
        self._next_call += 1
        self.calls[call_id] = {"verified": False}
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
