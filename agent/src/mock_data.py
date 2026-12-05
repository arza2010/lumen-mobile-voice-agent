"""Loads the mock data files. Nothing here talks to a network."""
import json
import re
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def _load(name: str) -> dict:
    return json.loads((DATA_DIR / name).read_text())


def load_accounts() -> dict:
    raw = _load("accounts.json")
    return {
        "currency": raw["currency"],
        "accounts": {a["account_number"]: a for a in raw["accounts"]},
        "forced_failures": raw["forced_failures"],
    }


def load_plans() -> list:
    return _load("plans.json")["plans"]


def load_outages() -> dict:
    return _load("outages.json")["areas"]


def norm(text: str) -> str:
    """Lower-case, collapse spaces, drop punctuation. Used for names, plans, areas."""
    return re.sub(r"[^a-z0-9 ]", "", re.sub(r"\s+", " ", text.strip().lower()))


def digits_only(text: str) -> str:
    return re.sub(r"\D", "", text)


HONORIFICS = {"mr", "mrs", "ms", "miss", "shri", "smt", "sri", "dr", "sir", "madam"}


def norm_name(text: str) -> str:
    """Like norm, but ignores titles callers often add in India: "Ms. Priya Nair" is "Priya Nair"."""
    return " ".join(w for w in norm(text).split() if w not in HONORIFICS)


def same_area(spoken: str, known: str) -> bool:
    """Area names are often heard with different spacing: "Indira nagar", "HSR" for "HSR Layout".
    Spaces are ignored, and a spoken name of 3+ letters that starts a known name still matches."""
    a, k = norm(spoken).replace(" ", ""), norm(known).replace(" ", "")
    return bool(a) and (a == k or (len(a) >= 3 and k.startswith(a)))
