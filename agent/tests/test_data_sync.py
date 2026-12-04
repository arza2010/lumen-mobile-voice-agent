"""The web dashboard keeps its own copy of the outage data (the Vercel build cannot read ../agent).
This test fails if the two copies drift apart."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_outage_files_match():
    agent = json.loads((ROOT / "agent" / "data" / "outages.json").read_text())
    web = json.loads((ROOT / "web" / "lib" / "outages.json").read_text())
    assert agent == web
