"""Collects per-line timings during a model-backed test run, for the benchmark sheet.

Off by default. Set BENCH_OUT=/path/run.json and the tests write one file at the end:
the route (OpenRouter or LiveKit Inference), the model, and for every test line the model time to
first token of each reply, each tool call's time, and whether the line passed.
Text mode has no speech, so it can measure only the model and the tools. Speech-to-text, voice and
end to end are measured on live voice calls (see benchmark_sheet.py).
"""
import json
import os
from pathlib import Path

OUT = os.environ.get("BENCH_OUT")
_current: int | None = None
_rows: list[dict] = []
_passed: dict[int, bool] = {}


def start_line(line_no: int | None) -> None:
    global _current
    _current = line_no


def add_reply(turn_idx: int, ttfts: list[float], tools: list[dict]) -> None:
    """One caller turn: the model time of each reply message and the tools the agent ran."""
    if _current is None or not OUT:
        return
    _rows.append({
        "line": _current,
        "turn": turn_idx,
        "llm_node_ttft": ttfts,
        "tools": [{"name": t["name"], "ms": float(t["duration_ms"]), "ok": bool(t["ok"])} for t in tools],
    })


def line_result(line_no: int, passed: bool) -> None:
    _passed[line_no] = passed


def dump(route: str, model: str) -> None:
    if not OUT or not _rows:
        return
    data = {"route": route, "model": model,
            "reasoning_effort": os.environ.get("LLM_REASONING_EFFORT", "low"),
            "rows": _rows, "passed": {str(k): v for k, v in sorted(_passed.items())}}
    Path(OUT).parent.mkdir(parents=True, exist_ok=True)
    Path(OUT).write_text(json.dumps(data, indent=1))
    print(f"\n[lumen] benchmark timings saved to {OUT}")
