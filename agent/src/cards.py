"""Turns a tool result into a small card for the caller's screen.

Pure Python, no LiveKit, so it is tested without a call. The agent sends each card as JSON on the
text-stream topic "lumen.card"; the web app draws it. Cards show only what the tool returned.
Nothing here is shown to the model.
"""

import re

CARD_TOPIC = "lumen.card"


def mask(account_number: str) -> str:
    return "••••" + account_number[-4:]


def card_for(tool: str, result: dict) -> dict | None:
    status = result.get("status")

    if tool == "lookup_account":
        if status == "ok":
            return {"kind": "account", "name": result["name"], "account": mask(result["account_number"]),
                    "plan": result["plan"], "renewal_date": result["renewal_date"],
                    "bill_this_month": result["bill_this_month"],
                    "bill_last_month": result["bill_last_month"], "currency": result["currency"]}
        notices = {
            "timeout": ("Could not check the account", "The lookup did not answer. Nothing was read."),
            "not_found": ("Account number not found", "Check the number and say it again."),
            "empty": ("No record for that account", "The lookup answered with no details."),
            "verification_failed": ("Could not verify the caller", "No account details are shown."),
            "invalid_number": ("That number is not 8 digits", "Say the account number again."),
        }
        if status in notices:
            title, text = notices[status]
            return {"kind": "notice", "title": title, "text": text}
        return None

    if tool == "propose_plan_change" and status == "needs_confirmation":
        return {"kind": "plan_change", "step": "confirm", "from_plan": result["current_plan"],
                "to_plan": result["new_plan"], "price": result["price_per_month"],
                "currency": result["currency"]}

    if tool == "confirm_plan_change":
        if status == "request_recorded":
            return {"kind": "plan_change", "step": "requested", "to_plan": result["new_plan"],
                    "request_id": result["request_id"]}
        if status == "cancelled":
            return {"kind": "plan_change", "step": "cancelled"}
        return None

    if tool == "check_outage" and status == "ok":
        return {"kind": "outage", "area": result["area"], "area_status": result["area_status"],
                "message": result["message"], "eta": result["eta"]}

    if tool == "open_ticket" and status == "ticket_opened":
        return {"kind": "ticket", "ticket_id": result["ticket_id"], "area": result["area"]}

    if tool == "create_handoff" and status == "handoff_created":
        summary = re.sub(r"\b\d{8}\b", lambda m: mask(m.group(0)), result["summary"])
        return {"kind": "handoff", "handoff_id": result["handoff_id"], "summary": summary}

    return None


def call_card(call_id: int) -> dict:
    """Tells the caller's screen which call this is, so it can link to the manager's view of it."""
    return {"kind": "call", "call_id": int(call_id)}


def latency_card(n: int, metrics: dict, wait: float | None) -> dict | None:
    """One reply's timing, for the live waterfall on the caller's screen. Seconds, rounded.
    wait is how long the agent waited to be sure the caller had finished (from the caller's turn)."""
    total = metrics.get("e2e_latency")
    if total is None:
        return None

    def r(v):
        return None if v is None else round(float(v), 2)

    model, voice = r(metrics.get("llm_node_ttft")), r(metrics.get("tts_node_ttfb"))
    wait = r(wait)
    other = round(float(total) - (wait or 0) - (model or 0) - (voice or 0), 2)
    return {"kind": "latency", "n": n, "wait": wait, "model": model, "voice": voice,
            "other": other if other > 0.05 else None, "total": r(total)}
