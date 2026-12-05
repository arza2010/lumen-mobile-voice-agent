"""Test setup.

Model-backed tests (marked llm) cost OpenRouter money, so they run only when you ask:
    RUN_LLM_TESTS=1 uv run pytest -m llm
By default they are skipped, so a plain `pytest` and CI never spend anything.

Records go to memory unless you also set LUMEN_RECORD=neon. Then every test call, with its
transcript, tool calls and cost estimate, is written to Neon, plus one test_runs row with a
pass or fail per test line, so the dashboard fills.
"""
import os

import pytest
from dotenv import load_dotenv

import bench
import budget
from agent import load_env, model_name
from lines import LABELS, TEXT_PROXY_NOTE
from store import MemoryStore

load_env()
RECORD_TO_NEON = os.environ.get("LUMEN_RECORD") == "neon"
_line_results: dict[int, tuple[bool, str | None]] = {}
_case_results: dict[str, tuple[bool, str | None, tuple]] = {}


def pytest_collection_modifyitems(config, items):
    run_llm = os.environ.get("RUN_LLM_TESTS") == "1"
    for item in items:
        if "llm" in item.keywords and not run_llm:
            item.add_marker(pytest.mark.skip(reason="costs OpenRouter money: set RUN_LLM_TESTS=1"))
        elif "llm" in item.keywords and not os.environ.get("OPENROUTER_API_KEY"):
            item.add_marker(pytest.mark.skip(reason="OPENROUTER_API_KEY is not set"))


@pytest.fixture
def store():
    if RECORD_TO_NEON:
        from db import PgStore
        s = PgStore()
        yield s
        s.close()
    else:
        yield MemoryStore()


def pytest_runtest_setup(item):
    marker = item.get_closest_marker("line")
    bench.start_line(marker.args[0] if marker else None)


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    report = outcome.get_result()
    marker = item.get_closest_marker("line")
    case_marker = item.get_closest_marker("case")
    if report.when != "call" or (marker is None and case_marker is None) or report.skipped:
        return
    notes = None
    if report.failed:
        text = report.longreprtext.strip().splitlines()
        # The assertion line is the useful part. Keep it short.
        notes = next((ln for ln in reversed(text) if ln.startswith("E ")), text[-1] if text else "")
        notes = notes.lstrip("E ").strip()[:400]
    if case_marker is not None:
        _case_results[case_marker.args[0]] = (report.passed, notes, case_marker.args)
        return
    line_no = marker.args[0]
    bench.line_result(line_no, report.passed)
    if report.failed:
        pass
    elif marker.kwargs.get("proxy"):
        notes = TEXT_PROXY_NOTE
    _line_results[line_no] = (report.passed, notes)


def _save_cases() -> None:
    from cases import CASES
    if len(_case_results) < len(CASES):
        print(f"\n[lumen] only {len(_case_results)} of {len(CASES)} cases ran: "
              "results not saved to the dashboard (the calls themselves were saved)")
        return
    from db import PgStore
    store = PgStore()
    try:
        run_id = store.start_test_run(model_name(), "text", suite="cases")
        for n, (cid, (passed, notes, args)) in enumerate(_case_results.items(), start=1):
            store.add_test_result(run_id, n, args[3], passed, notes, case_id=cid, grp=args[1], rule=args[2])
        print(f"\n[lumen] case run {run_id} saved to Neon: {len(_case_results)} cases")
    finally:
        store.close()


def pytest_sessionfinish(session, exitstatus):
    bench.dump((os.environ.get("LLM_PROVIDER") or "openrouter").lower(), model_name())
    if RECORD_TO_NEON and _case_results:
        _save_cases()
    if not (RECORD_TO_NEON and _line_results):
        return
    if len(_line_results) < len(LABELS):
        # A partial run would replace the full results on the dashboard. Keep it out.
        print(f"\n[lumen] only {len(_line_results)} of {len(LABELS)} lines ran: "
              "results not saved to the dashboard (the calls themselves were saved)")
        return
    from db import PgStore
    store = PgStore()
    try:
        run_id = store.start_test_run(model_name(), "text")
        for line_no, (passed, notes) in sorted(_line_results.items()):
            store.add_test_result(run_id, line_no, LABELS[line_no], passed, notes)
        print(f"\n[lumen] test run {run_id} saved to Neon: {len(_line_results)} lines")
    finally:
        store.close()


def pytest_terminal_summary(terminalreporter):
    if budget.spent() > 0:
        terminalreporter.write_line(
            f"[lumen] estimated model spend this run: ${budget.spent():.4f} "
            f"(cap ${budget.CAP:.2f}). Estimate from reported tokens, not a bill.")


def pytest_exception_interact(node, call, report):
    if call.excinfo and call.excinfo.errisinstance(budget.BudgetReached):
        pytest.exit(f"Stopped: {call.excinfo.value}", returncode=3)
