"""A hard spend cap for model-backed test runs.

The OpenRouter key is shared and has no limit of its own, so the tests stop themselves.
Spend is ESTIMATED from the tokens LiveKit reports, at the pinned model's price (or the dearest
known Gemini price when the model is unpriced). Judge calls are small and not counted.
Set LLM_BUDGET_USD to change the cap. Default $0.05.
"""
import os

from pricing import LLM_PRICES

CAP = float(os.environ.get("LLM_BUDGET_USD", "0.05"))
_done = 0.0  # spend of finished calls


class BudgetReached(Exception):
    pass


def price_for(model: str) -> tuple[float, float]:
    return LLM_PRICES.get(model) or max(LLM_PRICES.values())


def cost(model: str, in_tokens: int, out_tokens: int) -> float:
    p = price_for(model)
    return in_tokens / 1e6 * p[0] + out_tokens / 1e6 * p[1]


def check(model: str, live_in: int = 0, live_out: int = 0) -> None:
    """Call before every model turn. live_* are the tokens used so far in the current call."""
    total = _done + cost(model, live_in, live_out)
    if total >= CAP:
        raise BudgetReached(f"estimated spend ${total:.4f} reached the cap ${CAP:.2f}")


def add_finished(model: str, in_tokens: int, out_tokens: int) -> None:
    global _done
    _done += cost(model, in_tokens, out_tokens)


def spent() -> float:
    return _done
