# Benchmark sheet

`benchmark.csv` has one row per run, line, component and metric:
run, line, component, metric, value, target, pass, change made, samples.

Values are seconds, except "line test", which is pass or fail. Targets are the brief's rules of
thumb: speech to text 0.5, model 0.5, voice 0.3, tool 0.3, end to end 1.0. Median is the headline
number; the slowest is shown beside it. "n/a" means the brief sets no target.

## Where the numbers come from

| Rows | Source | What it can measure |
|---|---|---|
| `openrouter-1` to `-3` | The 15 fixed test lines, run in text mode through OpenRouter | model time to first token, tool time, whether the line passed |
| `inference-1` to `-3` | The same lines, same model (`google/gemini-3.1-flash-lite`, reasoning effort low), through LiveKit Inference | the same |
| `live voice` | Spoken calls stored in Neon (calls where the caller's turns have a speech-to-text delay) | every component, end to end |

Text mode has no speech, so it cannot measure speech to text, voice or end to end. Live voice calls
are not scripted line by line, so those components are reported once for all lines together, not
per line. Lines 9 to 13 (interruptions, talking over the greeting, reading digits, spelling) are
only partly tested in text. Their real behaviour needs spoken calls.

Tool time is the mock lookup running in the same process, so it is a fraction of a millisecond.
It says nothing about a real customer database.

## Re-running

```bash
cd agent
# one pass; change LLM_PROVIDER to inference for the LiveKit Inference route
BENCH_OUT=../benchmark/runs/openrouter-4.json RUN_LLM_TESTS=1 LLM_BUDGET_USD=0.08 \
  uv run pytest tests/test_lines.py -m llm -q
uv run python tests/benchmark_sheet.py
```

One pass costs about $0.03 (estimated from reported tokens). CI never runs these.
