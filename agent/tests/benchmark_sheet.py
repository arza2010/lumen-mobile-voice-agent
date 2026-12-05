"""Builds benchmark/benchmark.csv from the saved text runs (benchmark/runs/*.json) and from the
live voice calls stored in Neon.

    uv run python tests/benchmark_sheet.py

Columns: run, line, component, metric, value, target, pass, change made, samples.
Targets are the brief's rules of thumb. Median is the headline; the slowest is shown beside it.
Text runs have no speech, so they measure only the model and the tools. Speech-to-text, voice
and end to end come from live voice calls, which are not scripted line by line, so they are
reported once for all lines together.
"""
import csv
import json
import statistics as st
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
RUNS = ROOT / "benchmark" / "runs"
OUT = ROOT / "benchmark" / "benchmark.csv"
sys.path.insert(0, str(ROOT / "agent" / "src"))
sys.path.insert(0, str(ROOT / "agent" / "tests"))

# Seconds. From the brief: speech-to-text 0.5, model 0.5, voice 0.3, tool 0.3, end to end 1.0.
TARGET = {"speech to text": 0.5, "model": 0.5, "voice": 0.3, "tool": 0.3, "end to end": 1.0}

# Changes that were really made, with the evidence recorded at the time (agent.py, PLAN.md).
MODEL_CHANGE = ("4 Dec 2026: model changed from google/gemini-3.8-flash to google/gemini-3.1-flash-lite "
                "with reasoning effort low (live calls 143 to 148: median 1.95 s to 1.22 s). "
                "Still above target.")
LINE8_CHANGE = ("Test check widened to accept 'could not find an account'. The reply was already "
                "correct (no record said, handoff offered); the old check only knew 'no record'.")


def fmt(v: float) -> str:
    return f"{v:.3f}"


def verdict(value: float, target: float | None) -> str:
    return "n/a" if target is None else ("yes" if value <= target else "no")


def stat_rows(run, line, component, metric_base, values, rows, change_if_miss=""):
    """Median and slowest for a list of seconds."""
    if not values:
        return
    target = TARGET.get(component)
    for label, v in (("median", st.median(values)), ("slowest", max(values))):
        ok = verdict(v, target)
        rows.append([run, line, component, f"{metric_base}, {label}", fmt(v),
                     "" if target is None else fmt(target), ok,
                     change_if_miss if ok == "no" else "none needed" if ok == "yes" else "", len(values)])


def text_run_rows(path: Path, rows: list, pool: dict) -> None:
    d = json.loads(path.read_text())
    run = path.stem
    by_line: dict[int, dict] = {}
    for r in d["rows"]:
        e = by_line.setdefault(r["line"], {"ttft": [], "tool": []})
        e["ttft"] += r["llm_node_ttft"]
        e["tool"] += [t["ms"] / 1000 for t in r["tools"]]
    for line in sorted(by_line):
        e = by_line[line]
        stat_rows(run, line, "model", "time to first token", e["ttft"], rows, MODEL_CHANGE)
        stat_rows(run, line, "tool", "tool time", e["tool"], rows)
        pool.setdefault(d["route"], {"ttft": [], "tool": []})
        pool[d["route"]]["ttft"] += e["ttft"]
        pool[d["route"]]["tool"] += e["tool"]
        ok = d["passed"].get(str(line))
        if ok is not None:
            rows.append([run, line, "answer", "line test", "pass" if ok else "fail", "pass",
                         "yes" if ok else "no", "" if ok else (LINE8_CHANGE if line == 8 else ""), 1])
    return d


def voice_rows(rows: list) -> None:
    from dotenv import dotenv_values
    import psycopg
    env = dotenv_values(ROOT / "agent" / ".env.local")
    with psycopg.connect(env["DATABASE_URL"]) as c:
        cur = c.cursor()
        # Spoken calls only: the caller's turns carry a speech-to-text delay. Typed calls do not.
        spoken = """select distinct t.call_id from turns t join calls c on c.id = t.call_id
                    where c.channel = 'voice' and not c.is_sample and t.role = 'user'
                    and t.transcription_delay is not null"""
        def col(sql):
            cur.execute(sql)
            return [float(r[0]) for r in cur.fetchall()]
        sets = {
            "speech to text": col(f"select transcription_delay from turns where role='user' and transcription_delay is not null and call_id in ({spoken})"),
            "end of turn wait": col(f"select end_of_turn_delay from turns where role='user' and end_of_turn_delay is not null and call_id in ({spoken})"),
            "model": col(f"select llm_node_ttft from turns where role='assistant' and idx>0 and llm_node_ttft is not null and call_id in ({spoken})"),
            "voice": col(f"select tts_node_ttfb from turns where role='assistant' and idx>0 and tts_node_ttfb is not null and call_id in ({spoken})"),
            "end to end": col(f"select e2e_latency from turns where role='assistant' and idx>0 and e2e_latency is not null and call_id in ({spoken})"),
            "tool": col(f"select duration_ms/1000 from tool_calls where call_id in ({spoken})"),
        }
        cur.execute(f"select count(*) from ({spoken}) s")
        n_calls = cur.fetchone()[0]
    names = {"speech to text": "transcription delay", "end of turn wait": "end-of-turn wait",
             "model": "time to first token", "voice": "time to first audio", "end to end": "end to end",
             "tool": "tool time"}
    for comp, vals in sets.items():
        base = names[comp]
        if comp == "end of turn wait":  # no target in the brief, so no pass or fail
            for label, v in (("median", st.median(vals)), ("slowest", max(vals))):
                rows.append([f"live voice ({n_calls} spoken calls)", "all lines", comp, f"{base}, {label}",
                             fmt(v), "", "n/a", "", len(vals)])
            continue
        stat_rows(f"live voice ({n_calls} spoken calls)", "all lines", comp, base, vals, rows,
                  MODEL_CHANGE if comp == "model" else "none yet")


def main() -> None:
    rows: list = []
    pool: dict = {}
    for path in sorted(RUNS.glob("*.json")):
        text_run_rows(path, rows, pool)
    for route, e in sorted(pool.items()):
        n = len(list(RUNS.glob(f"{route}-*.json")))
        stat_rows(f"{route} ({n} text runs)", "all lines", "model", "time to first token", e["ttft"], rows, MODEL_CHANGE)
        stat_rows(f"{route} ({n} text runs)", "all lines", "tool", "tool time", e["tool"], rows)
    voice_rows(rows)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["run", "line", "component", "metric", "value", "target", "pass", "change made", "samples"])
        w.writerows(rows)
    print(f"wrote {len(rows)} rows to {OUT}")


if __name__ == "__main__":
    main()
