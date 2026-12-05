-- Lumen Mobile agent: Neon Postgres schema. Safe to run more than once.
-- is_sample = true marks seeded demo rows; the dashboard must label them "sample".

CREATE TABLE IF NOT EXISTS calls (
  id                BIGSERIAL PRIMARY KEY,
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at          TIMESTAMPTZ,
  minutes           NUMERIC(8,2),
  outcome           TEXT CHECK (outcome IN ('resolved', 'handoff', 'abandoned')),
  verified          BOOLEAN NOT NULL DEFAULT false,
  llm_model         TEXT,
  stt_audio_seconds NUMERIC(10,2),
  llm_in_tokens     INTEGER,
  llm_out_tokens    INTEGER,
  tts_chars         INTEGER,
  est_cost_usd      NUMERIC(10,5),
  is_sample         BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS turns (
  id                  BIGSERIAL PRIMARY KEY,
  call_id             BIGINT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  idx                 INTEGER NOT NULL,
  role                TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text                TEXT NOT NULL,
  transcription_delay NUMERIC(8,3),
  end_of_turn_delay   NUMERIC(8,3),
  llm_node_ttft       NUMERIC(8,3),
  tts_node_ttfb       NUMERIC(8,3),
  e2e_latency         NUMERIC(8,3),
  UNIQUE (call_id, idx)
);

CREATE TABLE IF NOT EXISTS tool_calls (
  id          BIGSERIAL PRIMARY KEY,
  call_id     BIGINT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  args        JSONB NOT NULL DEFAULT '{}',
  status      TEXT NOT NULL,
  ok          BOOLEAN NOT NULL,
  duration_ms NUMERIC(10,2) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plan_change_requests (
  id             BIGSERIAL PRIMARY KEY,
  call_id        BIGINT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  account_number TEXT NOT NULL,
  from_plan      TEXT NOT NULL,
  to_plan        TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at     TIMESTAMPTZ,
  is_sample      BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS tickets (
  id             BIGSERIAL PRIMARY KEY,
  call_id        BIGINT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  account_number TEXT,
  area           TEXT NOT NULL,
  summary        TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_sample      BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS handoffs (
  id         BIGSERIAL PRIMARY KEY,
  call_id    BIGINT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  reason     TEXT NOT NULL,
  summary    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_sample  BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS test_runs (
  id     BIGSERIAL PRIMARY KEY,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  model  TEXT,
  mode   TEXT NOT NULL CHECK (mode IN ('text', 'voice'))
);

CREATE TABLE IF NOT EXISTS test_results (
  id      BIGSERIAL PRIMARY KEY,
  run_id  BIGINT NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  label   TEXT NOT NULL,
  passed  BOOLEAN NOT NULL,
  notes   TEXT
);

CREATE TABLE IF NOT EXISTS usage_snapshots (
  id         BIGSERIAL PRIMARY KEY,
  service    TEXT NOT NULL,
  taken_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  used       NUMERIC,
  allowance  NUMERIC,
  unit       TEXT,
  source     TEXT NOT NULL CHECK (source IN ('provider', 'estimate'))
);

CREATE INDEX IF NOT EXISTS idx_turns_call ON turns(call_id);
CREATE INDEX IF NOT EXISTS idx_tool_calls_call ON tool_calls(call_id);
CREATE INDEX IF NOT EXISTS idx_calls_started ON calls(started_at DESC);

-- Added in Phase 2
ALTER TABLE calls      ADD COLUMN IF NOT EXISTS account_number TEXT;
ALTER TABLE calls      ADD COLUMN IF NOT EXISTS caller_name    TEXT;
ALTER TABLE test_runs  ADD COLUMN IF NOT EXISTS is_sample      BOOLEAN NOT NULL DEFAULT false;

-- Added in Phase 3: text-mode test calls use no LiveKit minutes and no speech, so they are marked.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'voice'
  CHECK (channel IN ('voice', 'text'));

-- Added in the business-dashboard pass:
-- 'simulated' = scripted callers run through the real agent in text mode, tagged on screen.
ALTER TABLE calls DROP CONSTRAINT IF EXISTS calls_channel_check;
ALTER TABLE calls ADD CONSTRAINT calls_channel_check CHECK (channel IN ('voice', 'text', 'simulated'));
ALTER TABLE calls ADD COLUMN IF NOT EXISTS scenario TEXT;
-- suite: 'lines' = the 17 fixed lines, 'cases' = the wider case suite.
ALTER TABLE test_runs    ADD COLUMN IF NOT EXISTS suite   TEXT NOT NULL DEFAULT 'lines';
ALTER TABLE test_results ADD COLUMN IF NOT EXISTS case_id TEXT;
ALTER TABLE test_results ADD COLUMN IF NOT EXISTS grp     TEXT;
ALTER TABLE test_results ADD COLUMN IF NOT EXISTS rule    TEXT;

-- Added for the call replay: when each turn was logged. Older calls have no value, and the replay
-- says so instead of guessing where their tool steps fell.
ALTER TABLE turns ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;

-- Added for the caller rating: a 1 to 5 score the caller gives on the after-call screen. Null means
-- the caller did not rate. Ratings come from testers of this demo, not real customers.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS rating   SMALLINT CHECK (rating BETWEEN 1 AND 5);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS rated_at TIMESTAMPTZ;
