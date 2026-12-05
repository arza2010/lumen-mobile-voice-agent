# Phase 0 plan: Lumen Mobile voice agent

Checked 4 Dec 2026 against official pages. Plan only, no code written.
"Unverified" means I could not confirm it from an official page.

## 1. What I found that changes or sharpens the brief

- [ ] **OpenRouter in LiveKit works, but the docs page is thin.** `openai.LLM.with_openrouter(model=..., ...)` exists in the plugin source and reads `OPENROUTER_API_KEY`. The LiveKit docs list OpenRouter as a Python-only plugin, but the OpenAI plugin page does not mention it. Default model is `"auto"`, so I will always pass a model ID.
  Source: https://github.com/livekit/agents/blob/main/livekit-plugins/livekit-plugins-openai/livekit/plugins/openai/llm.py
  Docs table: https://docs.livekit.io/agents/models/llm/
- [ ] **Usage collection API changed.** `UsageCollector` and the session-level `metrics_collected` are deprecated. Use `session_usage_updated` / `session.usage`, plus per-message `metrics`. Source: https://docs.livekit.io/testing/observability/data.md
- [ ] **Free-plan agent cold start:** 10 to 20 s before the agent joins after idle. 1 deployed agent only. Source: https://docs.livekit.io/deploy/admin/quotas-and-limits/
- [ ] **LiveKit credit is a hard cap.** No overage charge; requests fail once used. The only paid exposure is OpenRouter.
- [ ] **Credit window is tight.** $2.50 resets 1 Dec and again 1 Jan. Everything up to 23 Dec shares one $2.50. See section 4.
- [ ] **Vercel Hobby:** pages say it cannot connect repos owned by a GitHub *organisation*. Keep the repo under your personal GitHub account. Private personal repo is unconfirmed from the docs; the import flow will show it in Phase 2.
- [ ] **Neon Free:** compute suspends after 5 minutes idle (cannot be turned off), so the first dashboard load after idle is slower.

## 2. Model choice (OpenRouter, Gemini Flash, one pinned ID)

Prices per 1M tokens, input / output. Source: https://openrouter.ai/models?q=gemini%20flash and each model page under https://openrouter.ai/google/

| Model ID | Price | Notes |
|---|---|---|
| **google/gemini-3.8-flash** (recommended) | $0.825 / $4.125 (was $0.75 / $3.75; rechecked 4 Dec) | Newest Flash, 1M context, tools accepted. Best chance of correct tool use. |
| google/gemini-3.1-flash-lite | $0.25 / $1.50 | GA, 3x cheaper, likely faster. Good swap for the latency benchmark. |
| google/gemini-3.5-flash-lite | $0.30 / $2.50 | Lite tier. |
| google/gemini-2.5-flash-lite | $0.10 / $0.40 | Cheapest, oldest. |
| google/gemini-3-flash-preview | $0.50 / $3.00 | "preview": avoid for a graded demo. |

- Not checked: 3.7 and 3.6 Flash pages (same headline price as 3.8, no reason to prefer them).
- `google/gemini-2.5-flash` returned a 404 page; not usable as a pin.
- Do not use `~google/gemini-flash-latest`: it is an alias that moves, which breaks "pin one ID".
- Time to first token is not published. I will measure it in Phase 8 rather than guess.
- Estimated model cost per 5-minute call (about 10 turns, 30k input and 1.5k output tokens, my estimate): about $0.03 on 3.8 Flash, about $0.01 on 3.1 Flash-Lite. Small either way.
- Swap plan: model is one env var (`LLM_MODEL`) plus one switch (`LLM_PROVIDER=openrouter|inference`), so you can compare with a LiveKit Inference model.

## 3. Speech-to-text and voice on the free credit

Source for all: https://livekit.com/pricing/inference and https://docs.livekit.io/agents/models/stt/ , /tts/

| Role | Option | Price | Note |
|---|---|---|---|
| STT (recommended) | `deepgram/nova-3` | $0.0048 / min | Simple, widely used, one vendor. |
| STT | `assemblyai` Universal-Streaming | $0.0025 / min | Half the cost. |
| STT | `deepgram` Flux | $0.0065 / min | Built-in turn handling, dearer. |
| TTS (recommended) | `deepgram/aura-2` | $30 / 1M chars | Same vendor as STT. |
| TTS | Inworld Realtime TTS 2.0 Flash | $15 / 1M chars | Half the cost. |
| TTS | `cartesia/sonic-3` | $50 / 1M chars | Dearest here. |

- My estimate (assumes the agent speaks about half the call, about 450 characters per minute): recommended pair is about **$0.018 per call-minute**, so $2.50 covers about 135 minutes.
- Cheaper pair (AssemblyAI + Inworld Flash) is about $0.009 per minute, so about 270 minutes.
- The exact model strings (voice IDs, Inworld and AssemblyAI strings) I will confirm in Phase 3 before use. Retired strings exist (old Cartesia, Deepgram `aura`, Inworld `tts-1*`), so I will not copy from memory.
- Turn detection and adaptive interruption (for R8) are on by default on LiveKit Cloud, and need LiveKit Cloud credentials when running locally. Needs `livekit-agents` 1.5 or later. Latest stable is **1.9.1** (2 Dec 2026). Ignore 2.0.0b2 (pre-release).

## 4. Estimated credit use per phase

Estimates only, to be replaced by real numbers after each run. "LK credit" = the $2.50 LiveKit Inference credit. "OR" = your OpenRouter balance.

| Phase | LK credit | Agent minutes | OR spend | Note |
|---|---|---|---|---|
| 1 Tools and tests | $0 | 0 | $0 | Pure Python, no model. |
| 2 Dashboard | $0 | 0 | $0 | |
| 3 Agent, text tests | $0 | 0 | about $0.10 to $0.25 per full pass of 17 tests | Text mode skips STT and TTS. I will use exact checks (tool name, arguments) and keep the LLM judge to a few tests. Expect 3 to 5 passes. |
| 4 Caller screen | about $0.5 (about 10 short calls) | about 30 | about $0.1 | |
| 5 Deploy | about $0.4 | about 15 | about $0.05 | Cold start 10 to 20 s. |
| 6 CI | $0 | 0 | $0 | Plan: CI runs tool tests and non-LLM checks. LLM tests stay manual so CI never spends money. |
| 7 Design pass | about $0.1 | about 5 | small | |
| 8 Benchmark | about $0.8 to 1.0 | about 45 | about $0.3 | 15 lines, several runs, plus one comparison with a LiveKit Inference model. |
| **Total** | **about $1.8 to 2.1 of $2.50** | about 100 of 1,000 | about $1 | Crosses the 70% warning ($1.75) late. Cheaper pair gives double headroom. |

## 5. Accounts and keys you must create (you type the secrets)

| What | Where | I need | Goes in |
|---|---|---|---|
| LiveKit Cloud project (Build plan) | cloud.livekit.io | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | `.env.local`, Vercel env (server only) |
| OpenRouter key with a spend limit | openrouter.ai | `OPENROUTER_API_KEY` | `.env.local`, LiveKit Cloud secrets |
| Neon project (free) | neon.com | `DATABASE_URL` (pooled string) | `.env.local`, Vercel env, LiveKit Cloud secrets |
| GitHub and Vercel | already signed in | personal account for the repo | nothing to type |

- Neon access: I only need `DATABASE_URL` in `.env.local`. I will run migrations from my side with it. Pick the region nearest your LiveKit region.
- OpenRouter limit: the docs describe a per-key USD `limit` set through the management API (`POST/PATCH /api/v1/keys`). I did **not** find a dashboard button for it. Before the first paid call I will ask you to set it and confirm. If there is no button, I will give you the exact request to run.
- Provider usage data: OpenRouter has an official `GET /api/v1/key` that returns usage and `limit_remaining`. For LiveKit credit, Neon and Vercel I did **not** find an official usage API; I will recheck in Phase 2. Where none exists, the dashboard shows my own per-call estimate, marked "estimate".

## 6. File tree

```
telecom-agent-build/
├── PLAN.md  USAGE.md  README.md  .gitignore  .env.example
├── .github/workflows/tests.yml          # phase 6
├── agent/                               # Python, LiveKit Agents
│   ├── pyproject.toml
│   ├── src/
│   │   ├── agent.py                     # session setup, model/STT/TTS swap by env
│   │   ├── prompts.py                   # R1 to R9 as instructions
│   │   ├── tools.py                     # lookup, request_plan_change, check_outage, open_ticket, handoff
│   │   ├── mock_data.py                 # loads data/*.json, failure triggers
│   │   ├── db.py                        # writes to Neon
│   │   └── metrics.py                   # per-turn metrics + usage -> db, report files
│   ├── data/ accounts.json plans.json outages.json
│   ├── tests/ test_tools.py test_lines.py test_extra.py
│   └── reports/                         # session reports (files you can open)
├── web/                                 # Next.js from agent-starter-react
│   ├── app/ (caller screen) (dashboard/) (api/token/route.ts)
│   ├── components/agents-ui/            # LiveKit Agents UI
│   ├── components/viz/                  # voice visual, latency waterfall, gauges, live feed
│   └── lib/ db.ts auth.ts
└── db/ schema.sql seed_sample.sql       # seed rows flagged is_sample
```

## 7. Database tables (Neon)

| Table | Holds | Key columns |
|---|---|---|
| `calls` | one row per call | id, started_at, ended_at, minutes, outcome (resolved / handoff / abandoned), verified, stt_audio_seconds, llm_in_tokens, llm_out_tokens, tts_chars, est_cost, is_sample |
| `turns` | transcript and per-turn metrics | call_id, idx, role, text, transcription_delay, end_of_turn_delay, llm_node_ttft, tts_node_ttfb, e2e_latency |
| `tool_calls` | each tool use | call_id, turn_idx, name, args, duration_ms, ok, error |
| `plan_change_requests` | R4 requests | id, call_id, account, from_plan, to_plan, status (pending / approved / rejected), decided_at |
| `tickets` | R5 outages | id, call_id, area, summary, status |
| `handoffs` | R7 and R9 summaries | call_id, reason, summary |
| `test_runs` | one run of the 17 tests | id, ran_at, model, mode |
| `test_results` | per test line | run_id, line_no, passed, notes |
| `usage_snapshots` | provider-reported usage | service, taken_at, used, allowance, source |

Neon free 1 GB is far more than this needs. Source: https://neon.com/pricing

## 8. Dashboard access (changed in Phase 2)

The brief asked for a password. You decided the dashboard is public so people can see it. It holds mock data only. Neon is read only in server code, and the read is cached for 30 s so public traffic cannot drain the free Neon hours. Anyone can approve or reject a pending request.

## 9. Risks

1. **Latency target (end to end under 1 s)** may not be met with a cold Build-plan agent, the model through OpenRouter and mid-price voice. I will report real numbers, not tune silently.
2. **Credit is tight** (section 4). Mitigation: swap to the cheaper STT and voice pair; keep benchmark runs short.
3. **Cold start** of 10 to 20 s on the first call after idle. For the demo, I will start a call a minute before presenting.
4. **OpenRouter in LiveKit is documented only in source**, so a future plugin update could change it. Pin the package version.
5. **Neon sleep** adds a delay to the first dashboard load. Writes happen after the call, not during it.
6. **R8 (stop within about 1 s)** depends on LiveKit's interruption handling; I will test it on a real call, since text tests cannot.
7. **Hosting rules:** Hobby plan is for personal, non-commercial use (unverified from the pages I read). Fine for a portfolio.
8. **Docs drift:** several LiveKit doc URLs moved. I will re-read the relevant page right before each API use.

## 10. Decisions I made (say if you disagree)

- Model: `google/gemini-3.1-flash-lite` with reasoning effort `low` (decided 4 Dec 2026, Phase 4, after live voice calls 143 to 148: median 1.22 s to the first word against 1.95 s on 3.8 Flash, and about $0.018 against $0.023 per call minute). Swappable to `google/gemini-3.8-flash` with one env var. The Phase 3 text-test pass was recorded on 3.8 Flash.
- STT `deepgram/nova-3`, voice `deepgram/aura-2`. Cheaper pair held in reserve.
- CI runs no LLM calls.
- Repo under your personal GitHub, private.
