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
| 2026-12-04 | Phase 3 final recorded pass (saved to Neon as test run 18): 18 tests passed, 17 lines | OpenRouter, google/gemini-3.8-flash (the pinned demo model), cap $0.20 | estimate from reported tokens, 189 s | about $0.091 |
| 2026-12-04 | Phase 4 build: caller screen, token guard tests (3 token requests with dummy keys), 59 free agent tests, agent worker start (rejected by LiveKit, 401, no session opened) | Neon free (a few tiny count queries); no OpenRouter, no LiveKit session, no STT or TTS | 0 tokens, 0 call minutes | $0 |
| 2026-12-04 | Phase 4 live typed calls through the caller screen (calls 138, 139, 142: bill question, verify, plan-change request, handoff; local agent worker, no microphone) | OpenRouter google/gemini-3.8-flash + LiveKit Inference TTS (Deepgram Aura-2); no STT because input was typed | 18,762 in / 1,152 out LLM tokens, 846 TTS characters, 3.3 call minutes | about $0.046 (LLM about $0.020, TTS about $0.025); about 1% of the $2.50 LiveKit credit |
| 2026-12-04 | Phase 4 live VOICE call 143 (your test: verify, outage check, ticket) through the caller screen | OpenRouter google/gemini-3.8-flash, LiveKit Inference STT (Nova-3) and TTS (Aura-2) | 18,718 in / 1,357 out LLM tokens, 101 s STT, 688 TTS characters, 2.14 call minutes | about $0.050 (estimate) |
| 2026-12-04 | Phase 4 live VOICE call 144 with LLM_REASONING_EFFORT=low (your test: verify, outage check) | OpenRouter google/gemini-3.8-flash, LiveKit Inference STT and TTS | 13,114 in / 493 out LLM tokens, 70 s STT, 491 TTS characters, 1.60 call minutes | about $0.033 (estimate) |
| 2026-12-04 | Phase 4 live VOICE call 145 on Flash-Lite, effort low (short: greeting, hello, goodbye; no tools) | OpenRouter google/gemini-3.1-flash-lite, LiveKit Inference STT and TTS | 3,012 in / 196 out LLM tokens, 20 s STT, 242 TTS characters, 0.78 call minutes | about $0.010 (estimate) |
| 2026-12-04 | Phase 4 live VOICE calls 146, 147, 148 on Flash-Lite, effort low (146: failed verification, 147: greeting only, 148: full call with outage check and ticket) | OpenRouter google/gemini-3.1-flash-lite, LiveKit Inference STT and TTS | 25,631 in / 1,812 out LLM tokens, 120.5 s STT, 1,010 TTS characters, 3.39 call minutes | about $0.049 (estimate: 0.0125 + 0.0045 + 0.0322) |
| 2026-12-04 | Phase 4 recorded pass on Flash-Lite (test run 22): 18 tests passed, 17 lines, cap $0.10 | OpenRouter google/gemini-3.1-flash-lite | estimate from reported tokens | about $0.0354 |
| 2026-12-04 | Indian-context change, first recorded attempt: 16 of 18 passed (tests 13 and 15 still held old surname letters and a strict judge wording; not saved to Neon) | OpenRouter Flash-Lite | estimate | about $0.0355 |
| 2026-12-04 | Indian-context change, recorded pass (test run 27): 18 tests passed, 17 lines, after fixing tests 13 and 15. Also one silent-audio probe of the speech-to-text gateway (en-IN with key terms, about 1 s of silence, 2 connections) | OpenRouter Flash-Lite; LiveKit Inference STT (negligible) | estimate | about $0.0358 |
| 2026-12-05 | Business-dashboard pass: first run of the 48-case suite, not recorded (46 passed; C2 and D4 exposed a plan-name matching gap and a 'near me' prompt gap, both fixed) | OpenRouter Flash-Lite, cap $0.20 | estimate from reported tokens | about $0.0775 |
| 2026-12-05 | Reruns of cases C2, D4, D1, D7 after the fixes (4 passed) | OpenRouter Flash-Lite, cap $0.05 | estimate | about $0.0078 |
| 2026-12-05 | Recorded passes: 48 cases (Neon run 30) + the 17 fixed lines (Neon run 31) + plan-change yes path: 66 tests passed, 379 s | OpenRouter Flash-Lite, cap $0.20 | estimate | about $0.1147 |
| 2026-12-05 | 60 simulated calls (scripted callers through the real agent, text mode, channel 'simulated'), 0 errors | OpenRouter Flash-Lite, cap $0.25 | estimate | about $0.1368 |
| 2026-12-05 | Two reproduction runs of case C2 and one typed call through the new caller screen (call 345) | OpenRouter Flash-Lite, LiveKit Inference TTS | a few hundred tokens each | under $0.01 |
| 2026-12-05 | Phase 5 cloud agent (eu-central) and motion pass: typed calls through the caller screen against the deployed agent (about 3 calls, no microphone; call 359 was the plan-change test) plus LiveKit Cloud build and deploy | OpenRouter Flash-Lite, LiveKit Inference TTS, LiveKit Cloud Build plan (free) | about 3 call minutes; token counts are on each call page | about $0.05 (estimate: the dashboard per-call average of $0.019 times 3) |
| 2026-12-05 | End-call and rating pass: 3 new cases (H3, H5, H6) $0.0088; one full unrecorded run of all 68 model tests (67 passed, 1 intermittent B7 failure where the model invented a bill reason) $0.1363; 9 reruns of B7 around a prompt fix, estimated at about $0.003 each; 2 local typed calls on the cloud agent | OpenRouter Flash-Lite, LiveKit Inference TTS | estimates from reported tokens | about $0.17 (estimate) |
| 2026-12-05 | Goodbye wording change: 2 model tests (H3, H5) plus an agent redeploy. Phase 6: GitHub Actions runs the free text tests on every push (65 passed, 70 skipped, 23 s). It is given no secrets, so it makes no model or database calls | OpenRouter Flash-Lite (2 tests only), GitHub Actions (free for public repos) | under 1,000 tokens in total | under $0.01 (estimate); CI costs $0 |
| 2026-12-05 | Phase 7 design pass: one typed call (2 caller turns) on the cloud agent to check the in-call and after-call screens and the new goodbye wording; the audit itself ran in the browser and used no model | OpenRouter Flash-Lite, LiveKit Inference TTS | about 3,000 tokens in, 150 out, about 100 voice characters (estimate from earlier calls) | about $0.01 (estimate) |

Phase 3 total on OpenRouter, estimated from reported tokens: about $0.20 including the final 3.8 Flash pass. OpenRouter's own usage figure lagged, so these are estimates, not a bill.
