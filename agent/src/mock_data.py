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
