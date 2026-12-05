"""The five tools the agent can use. Plain Python, no LiveKit.

In Phase 3 each method gets a thin LiveKit wrapper. Keeping the logic here means the
rules (verify first, confirm before recording, never invent data) are tested without a model.

Every method returns a dict with a "status" field. Tools never raise to the model:
a failure is a status such as "timeout", and the agent must say it could not check.
"""
import os
import time
from dataclasses import dataclass, field

from mock_data import digits_only, load_accounts, load_outages, load_plans, norm, norm_name, same_area

# Statuses that count as a tool FAIL in the metrics. "not_found" and "empty" are
# correct answers from a working tool, so they count as a pass.
FAIL_STATUSES = {"timeout", "error"}

HANDOFF_REASONS = {
    "caller_requested": "Caller asked for a human",
    "caller_angry": "Caller is upset",
    "out_of_scope_accepted": "Out-of-scope request; caller accepted a human",
    "tool_failure_accepted": "Lookup failed; caller accepted a human",
}


@dataclass
class CallContext:
    call_id: int
    verified: dict | None = None      # the account record, once verified
    pending_plan: dict | None = None  # a proposed change waiting for yes/no
    events: list = field(default_factory=list)  # short notes used for the handoff summary
    handoff_made: bool = False        # set when create_handoff succeeds; decides the call outcome


class Tools:
    def __init__(self, store, ctx: CallContext, force: str | None = None):
        self.store = store
        self.ctx = ctx
        # force: "timeout" | "not_found" | "empty". Env var LOOKUP_FORCE works too.
        self.force = force or os.environ.get("LOOKUP_FORCE") or None
        data = load_accounts()
        self.currency = data["currency"]
        self.accounts = data["accounts"]
        self.forced = data["forced_failures"]
        self.plans = load_plans()
        self.outages = load_outages()

    # ---- helpers -------------------------------------------------------------

    def _run(self, name: str, args: dict, fn) -> dict:
        start = time.perf_counter()
        result = fn()
        ms = (time.perf_counter() - start) * 1000
        status = result["status"]
        self.store.log_tool_call(
            self.ctx.call_id, name, args, status, status not in FAIL_STATUSES, round(ms, 2)
        )
        return result

    def _find_plan(self, text: str) -> dict | None:
        wanted = norm(text)
        for plan in self.plans:
            if norm(plan["name"]) == wanted or norm(plan["name"]).replace("lumen ", "") == wanted:
                return plan
        # Callers say "the Basic plan" or "Family Share". Accept it when exactly one plan has all
        # the words they said (ignoring "lumen" and "plan").
        words = [w for w in wanted.split() if w not in ("lumen", "plan", "the", "a")]
        if not words:
            return None
        hits = [p for p in self.plans if all(w in norm(p["name"]).split() for w in words)]
        return hits[0] if len(hits) == 1 else None

    # ---- 1. lookup_account ---------------------------------------------------

    def lookup_account(self, account_number: str, name: str) -> dict:
        """Verify account number and name, then return bill, plan and renewal.
        This is the only source of account data (R2, R3)."""
        return self._run("lookup_account", {"account_number": account_number},
                         lambda: self._lookup(account_number, name))

    def _lookup(self, account_number: str, name: str) -> dict:
        number = digits_only(account_number)
        forced = self.force or self.forced.get(number)
        if forced == "timeout":
            self.ctx.events.append("account lookup timed out")
            return {"status": "timeout"}
        if forced == "not_found":
            self.ctx.events.append("account number not found")
            return {"status": "not_found"}
        if forced == "empty":
            self.ctx.events.append("lookup returned no record")
            return {"status": "empty"}
        if len(number) != 8:
            return {"status": "invalid_number",
                    "note": "Account numbers have 8 digits. Ask the caller to say it again."}
        account = self.accounts.get(number)
        if account is None:
            self.ctx.events.append("account number not found")
            return {"status": "not_found"}
        if norm_name(name) != norm_name(account["name"]):
            self.ctx.events.append("name did not match the account")
            return {"status": "verification_failed",
                    "note": "Name and number do not match. Do not say which one is wrong."}
        self.ctx.verified = account
        self.ctx.events.append(f"verified {account['name']}")
        return {
            "status": "ok",
            "account_number": account["account_number"],
            "name": account["name"],
            "plan": account["plan"],
            "renewal_date": account["renewal_date"],
            "bill_this_month": account["bill_this_month"],
            "bill_last_month": account["bill_last_month"],
            "currency": self.currency,
        }

    # ---- 2. plan change: propose, then confirm -------------------------------

    def propose_plan_change(self, new_plan: str) -> dict:
        """Step 1 of R4. Records nothing. Returns what to read back to the caller."""
        return self._run("propose_plan_change", {"new_plan": new_plan},
                         lambda: self._propose(new_plan))

    def _propose(self, new_plan: str) -> dict:
        if self.ctx.verified is None:
            return {"status": "not_verified", "note": "Verify the caller first."}
        plan = self._find_plan(new_plan)
        if plan is None:
            return {"status": "unknown_plan", "available_plans": [p["name"] for p in self.plans]}
        current = self.ctx.verified["plan"]
        if plan["name"] == current:
            return {"status": "already_on_plan", "plan": current}
        self.ctx.pending_plan = plan
        self.ctx.events.append(f"plan change to {plan['name']} proposed")
        return {
            "status": "needs_confirmation",
            "current_plan": current,
            "new_plan": plan["name"],
            "price_per_month": plan["price"],
            "currency": self.currency,
            "note": "Read this back and ask the caller to confirm. Nothing is recorded yet.",
        }

    def confirm_plan_change(self, decision: str) -> dict:
        """Step 2 of R4. decision is "yes" or "no". Only "yes" records a request."""
        return self._run("confirm_plan_change", {"decision": decision},
                         lambda: self._confirm(decision))

    def _confirm(self, decision: str) -> dict:
        pending = self.ctx.pending_plan
        if pending is None:
            return {"status": "nothing_to_confirm",
                    "note": "Propose a plan change first and read it back."}
        answer = norm(decision)
        if answer == "no":
            self.ctx.pending_plan = None
            self.ctx.events.append("caller declined the plan change")
            return {"status": "cancelled", "note": "Nothing was recorded."}
        if answer != "yes":
            return {"status": "invalid_decision", "note": 'Decision must be "yes" or "no".'}
        account = self.ctx.verified
        request_id = self.store.add_plan_change(
            self.ctx.call_id, account["account_number"], account["plan"], pending["name"]
        )
        self.ctx.pending_plan = None
        self.ctx.events.append(f"plan change request recorded for {pending['name']}")
        return {
            "status": "request_recorded",
            "request_id": f"PC-{request_id:05d}",
            "new_plan": pending["name"],
            "note": "This is a REQUEST waiting for manager approval. It has NOT been applied. "
                    "Never say the plan has changed.",
        }

    # ---- 3. outages ----------------------------------------------------------

    def check_outage(self, area: str | None = None) -> dict:
        """Outage status for an area. Defaults to the verified caller's area."""
        return self._run("check_outage", {"area": area}, lambda: self._outage(area))

    def _resolve_area(self, area: str | None) -> str | None:
        if area:
            for known in self.outages:
                if same_area(area, known):
                    return known
            return None
        if self.ctx.verified:
            return self.ctx.verified["area"]
        return None

    def _outage(self, area: str | None) -> dict:
        resolved = self._resolve_area(area)
        if resolved is None:
            return {"status": "unknown_area", "known_areas": list(self.outages),
                    "note": "Ask the caller which area they are in."}
        info = self.outages[resolved]
        self.ctx.events.append(f"outage check for {resolved}: {info['area_status']}")
        return {"status": "ok", "area": resolved, "area_status": info["area_status"],
                "message": info["message"], "eta": info["eta"]}

    def open_ticket(self, summary: str, area: str | None = None) -> dict:
        """Open an outage ticket for an area."""
        return self._run("open_ticket", {"area": area}, lambda: self._ticket(summary, area))

    def _ticket(self, summary: str, area: str | None) -> dict:
        resolved = self._resolve_area(area)
        if resolved is None:
            return {"status": "unknown_area", "known_areas": list(self.outages),
                    "note": "Ask the caller which area they are in."}
        account = self.ctx.verified["account_number"] if self.ctx.verified else None
        ticket_id = self.store.add_ticket(self.ctx.call_id, account, resolved, summary)
        self.ctx.events.append(f"ticket opened for {resolved}")
        return {"status": "ticket_opened", "ticket_id": f"T-{ticket_id:05d}", "area": resolved}

    # ---- 4. handoff ----------------------------------------------------------

    def create_handoff(self, reason: str, note: str = "") -> dict:
        """Write a short summary for a human. No live human joins (R7)."""
        return self._run("create_handoff", {"reason": reason}, lambda: self._handoff(reason, note))

    def _handoff(self, reason: str, note: str) -> dict:
        if reason not in HANDOFF_REASONS:
            return {"status": "invalid_reason", "allowed": list(HANDOFF_REASONS)}
        who = (f"{self.ctx.verified['name']} (account {self.ctx.verified['account_number']})"
               if self.ctx.verified else "not verified")
        lines = [f"Reason: {HANDOFF_REASONS[reason]}", f"Caller: {who}"]
        if self.ctx.events:
            lines.append("What happened: " + "; ".join(self.ctx.events))
        if note.strip():
            lines.append(f"Note: {note.strip()}")
        summary = "\n".join(lines)
        handoff_id = self.store.add_handoff(self.ctx.call_id, reason, summary)
        self.ctx.handoff_made = True
        return {"status": "handoff_created", "handoff_id": f"H-{handoff_id:05d}",
                "summary": summary,
                "note": "The summary is shown on screen. No live human joins. Tell the caller so."}
