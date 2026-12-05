"""The wider case suite (tests/cases.py), run in text mode against the real model. Costs money.

    RUN_LLM_TESTS=1 LUMEN_RECORD=neon LLM_BUDGET_USD=0.20 uv run pytest tests/test_cases.py -q
Run a single case with -k, for example -k A4 (a partial run is not saved to the dashboard).
"""
import pytest

from cases import CASES
from convo import open_convo

pytestmark = pytest.mark.llm


@pytest.mark.parametrize(
    "spec",
    [pytest.param(c, id=c["id"], marks=pytest.mark.case(c["id"], c["group"], c["rule"], c["title"])) for c in CASES],
)
async def test_case(store, spec):
    async with open_convo(store) as c:
        await spec["fn"](c)
