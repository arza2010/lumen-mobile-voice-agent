# Usage log

One line per run that used a service. Estimates are marked.

| Date | What ran | Service used | Usage | Cost |
|---|---|---|---|---|
| 2026-12-04 | Phase 0 research (web pages only) | none of the metered services | 0 | $0 |
| 2026-12-04 | Phase 1 tool tests (28 tests, in-memory) | none | 0 | $0 |
| 2026-12-04 | Neon migration (9 tables) and Neon write test | Neon free (Frankfurt) | a few rows, deleted after test; negligible compute | $0 |
| 2026-12-04 | Phase 2 dashboard: local runs against Neon, 12 sample calls seeded, 1 approve click | Neon free (Frankfurt) | a few hundred rows read, tiny compute; no OpenRouter, LiveKit or STT/TTS calls | $0 |
| 2026-12-04 | Phase 3 build: 49 free tests (no model), one OpenRouter key read | none paid; OpenRouter /key endpoint (read only) | 0 tokens | $0 |
| 2026-12-04 | Phase 3 smoke: test line 1, default thinking (2 turns) | OpenRouter, google/gemini-3.8-flash | 4,409 in / 1,260 out tokens (estimate from reported tokens) | about $0.008 |
| 2026-12-04 | Phase 3 smoke: test line 1, LLM_REASONING_EFFORT=low | OpenRouter, google/gemini-3.8-flash | 4,415 in / 472 out tokens (estimate) | about $0.005 |
| 2026-12-04 | Phase 3 full text pass 1 (17 lines + yes-path), Flash-Lite, effort low | OpenRouter, google/gemini-3.1-flash-lite | estimate from reported tokens | about $0.017 |
| 2026-12-04 | Phase 3 full pass 2 (after prompt fix) | OpenRouter, Flash-Lite | estimate | about $0.035 |
| 2026-12-04 | Phase 3 targeted reruns (5 tests, then lines 14 and 15 twice) | OpenRouter, Flash-Lite | estimate | about $0.013 |
| 2026-12-04 | Phase 3 full pass 3 (clean, saved to Neon as test run 12) | OpenRouter, Flash-Lite | estimate | about $0.036 |

Phase 3 total on OpenRouter, estimated from reported tokens: about $0.11. OpenRouter's own usage figure lagged, so these are estimates, not a bill.
