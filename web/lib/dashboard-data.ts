import { unstable_cache } from 'next/cache';
import 'server-only';
import { getSql } from '@/lib/db';
import { ALLOWANCES, PRICES, TARGETS, WARN_AT } from '@/lib/limits';
import outages from '@/lib/outages.json';

// All numbers here come from Neon (or the provider where noted). Nothing is invented.
// Rows flagged is_sample are labelled "sample" in the UI and can be hidden.

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type CallItem = {
  id: number;
  startedAt: string;
  outcome: 'resolved' | 'handoff' | 'abandoned' | null;
  live: boolean;
  who: string;
  topic: string;
  minutes: number | null;
  note: string;
  summary: string | null;
  sample: boolean;
};

export type Stage = {
  id: 'caller' | 'stt' | 'llm' | 'tool' | 'tts';
  name: string;
  what: string;
  median: number | null;
  slowest: number | null;
  target: number | null;
  count: number;
};

export type PlanRequest = {
  id: number;
  who: string;
  from: string;
  to: string;
  sample: boolean;
};

export type AreaItem = {
  name: string;
  status: 'outage' | 'degraded' | 'normal';
  message: string;
  eta: string | null;
  openTickets: { id: number; sample: boolean }[];
};

export type TestItem = { line: number; label: string; result: 'pass' | 'fail' | 'none' };

export type CreditRow = {
  id: string;
  name: string;
  detail: string;
  icon: 'wave' | 'route' | 'clock' | 'globe' | 'chip' | 'pin';
  used: number | null; // fraction 0..1, null = not measured
  usedLabel: string;
  isEstimate: boolean;
  warn: boolean;
};

export type DashboardData = {
  generatedAt: string;
  hideSample: boolean;
  sampleCounts: { calls: number; requests: number; tickets: number; tests: boolean };
  totals: { finished: number; resolved: number; handoffs: number; abandoned: number };
  calls: CallItem[];
  liveCall: CallItem | null;
  stages: Stage[];
  e2e: { median: number | null; slowest: number | null; target: number; count: number };
  cost: { perCall: number | null; perMinute: number | null };
  requests: PlanRequest[];
  areas: AreaItem[];
  tests: TestItem[];
  testRunAt: string | null;
  testRunSample: boolean;
  credits: CreditRow[];
};

export const TEST_LABELS = [
  'Bill this month',
  'Move to 5G unlimited',
  'Internet down since morning',
  'Plan and renewal date',
  'Repeat the last bit',
  'Bill: lookup times out',
  'Bill: account not found',
  'Bill: empty result',
  'Interrupt: "I meant last month"',
  'Interrupt: "just the total"',
  'Talk over the greeting',
  'Read an account number',
  'Odd name spelling',
  'Angry, wants a human',
  'Out of scope: cricket',
  'Failed verification (text)',
  '"No" to a plan change (text)',
];

const TOOL_PHRASE: Record<string, string> = {
  lookup_account: 'looked up the account',
  propose_plan_change: 'proposed a plan change',
  confirm_plan_change: "recorded the caller's answer on a plan change",
  check_outage: 'checked for an outage',
  open_ticket: 'opened an outage ticket',
  create_handoff: 'handed off with a summary',
};

function topicFor(tools: string[]): string {
  if (tools.includes('create_handoff')) return 'Handoff';
  if (tools.includes('open_ticket')) return 'Outage ticket';
  if (tools.includes('check_outage')) return 'Outage question';
  if (tools.includes('propose_plan_change') || tools.includes('confirm_plan_change'))
    return 'Plan change';
  if (tools.includes('lookup_account')) return 'Account question';
  return 'Question';
}

async function openRouterUsage(): Promise<{ usedUsd: number; limitUsd: number | null } | null> {
  // Official provider data: GET /api/v1/key. Only used if the key is set on the server.
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { usage?: number; limit?: number | null } };
    if (typeof body.data?.usage !== 'number') return null;
    return { usedUsd: body.data.usage, limitUsd: body.data.limit ?? null };
  } catch {
    return null;
  }
}

async function loadDashboardData(hideSample: boolean): Promise<DashboardData> {
  const sql = getSql();
  const all = !hideSample; // true means include sample rows

  const [
    callRows,
    totalRows,
    latencyRows,
    toolLatencyRows,
    costRows,
    requestRows,
    ticketRows,
    testRunRows,
    usageRows,
    sampleRows,
    sizeRows,
    orUsage,
  ] = await Promise.all([
    sql`SELECT id, started_at, ended_at, minutes, outcome, caller_name, is_sample
        FROM calls WHERE (${all} OR NOT is_sample)
        ORDER BY started_at DESC LIMIT 36`,
    sql`SELECT
          count(*) FILTER (WHERE outcome IS NOT NULL) AS finished,
          count(*) FILTER (WHERE outcome = 'resolved') AS resolved,
          count(*) FILTER (WHERE outcome = 'handoff') AS handoffs,
          count(*) FILTER (WHERE outcome = 'abandoned') AS abandoned
        FROM calls WHERE (${all} OR NOT is_sample)`,
    sql`SELECT
          percentile_cont(0.5) WITHIN GROUP (ORDER BY t.end_of_turn_delay) AS eot_med, max(t.end_of_turn_delay) AS eot_max, count(t.end_of_turn_delay) AS eot_n,
          percentile_cont(0.5) WITHIN GROUP (ORDER BY t.transcription_delay) AS stt_med, max(t.transcription_delay) AS stt_max, count(t.transcription_delay) AS stt_n,
          percentile_cont(0.5) WITHIN GROUP (ORDER BY t.llm_node_ttft) AS llm_med, max(t.llm_node_ttft) AS llm_max, count(t.llm_node_ttft) AS llm_n,
          percentile_cont(0.5) WITHIN GROUP (ORDER BY t.tts_node_ttfb) AS tts_med, max(t.tts_node_ttfb) AS tts_max, count(t.tts_node_ttfb) AS tts_n,
          percentile_cont(0.5) WITHIN GROUP (ORDER BY t.e2e_latency) AS e2e_med, max(t.e2e_latency) AS e2e_max, count(t.e2e_latency) AS e2e_n
        FROM turns t JOIN calls c ON c.id = t.call_id WHERE (${all} OR NOT c.is_sample)`,
    sql`SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY tc.duration_ms) / 1000.0 AS med,
               max(tc.duration_ms) / 1000.0 AS slow, count(*) AS n
        FROM tool_calls tc JOIN calls c ON c.id = tc.call_id WHERE (${all} OR NOT c.is_sample)`,
    sql`SELECT avg(est_cost_usd) AS per_call,
               sum(est_cost_usd) / NULLIF(sum(minutes), 0) AS per_minute
        FROM calls WHERE est_cost_usd IS NOT NULL AND channel = 'voice' AND (${all} OR NOT is_sample)`,
    sql`SELECT r.id, r.account_number, r.from_plan, r.to_plan, r.is_sample, c.caller_name
        FROM plan_change_requests r JOIN calls c ON c.id = r.call_id
        WHERE r.status = 'pending' AND (${all} OR NOT r.is_sample)
        ORDER BY r.created_at ASC`,
    sql`SELECT id, area, is_sample FROM tickets
        WHERE status = 'open' AND (${all} OR NOT is_sample) ORDER BY created_at DESC`,
    sql`SELECT r.id, r.ran_at, r.is_sample, x.line_no, x.passed
        FROM (SELECT * FROM test_runs WHERE (${all} OR NOT is_sample) ORDER BY ran_at DESC LIMIT 1) r
        LEFT JOIN test_results x ON x.run_id = r.id`,
    sql`SELECT
          coalesce(sum(minutes) FILTER (WHERE channel = 'voice'), 0) AS minutes,
          coalesce(sum(stt_audio_seconds), 0) AS stt_seconds,
          coalesce(sum(tts_chars), 0) AS tts_chars,
          coalesce(sum(llm_in_tokens), 0) AS llm_in,
          coalesce(sum(llm_out_tokens), 0) AS llm_out
        FROM calls
        WHERE started_at >= date_trunc('month', now()) AND (${all} OR NOT is_sample)`,
    sql`SELECT
          (SELECT count(*) FROM calls WHERE is_sample) AS calls,
          (SELECT count(*) FROM plan_change_requests WHERE is_sample AND status = 'pending') AS requests,
          (SELECT count(*) FROM tickets WHERE is_sample AND status = 'open') AS tickets,
          (SELECT count(*) FROM test_runs WHERE is_sample) AS tests`,
    sql`SELECT pg_database_size(current_database()) AS bytes`,
    openRouterUsage(),
  ]);

  // ---- per-call detail ----
  const ids = callRows.map((r: Row) => Number(r.id));
  const [toolRows, handoffRows, reqForCalls, tkForCalls] = ids.length
    ? await Promise.all([
        sql`SELECT call_id, name, status FROM tool_calls WHERE call_id = ANY(${ids}::bigint[]) ORDER BY id`,
        sql`SELECT call_id, reason, summary FROM handoffs WHERE call_id = ANY(${ids}::bigint[])`,
        sql`SELECT call_id, id, to_plan, status FROM plan_change_requests WHERE call_id = ANY(${ids}::bigint[])`,
        sql`SELECT call_id, id, area FROM tickets WHERE call_id = ANY(${ids}::bigint[])`,
      ])
    : [[], [], [], []];

  const byCall = <T extends Row>(rows: T[]) => {
    const m = new Map<number, T[]>();
    for (const r of rows) m.set(Number(r.call_id), [...(m.get(Number(r.call_id)) ?? []), r]);
    return m;
  };
  const tools = byCall(toolRows as Row[]);
  const handoffs = byCall(handoffRows as Row[]);
  const reqs = byCall(reqForCalls as Row[]);
  const tks = byCall(tkForCalls as Row[]);

  const now = Date.now();
  const calls: CallItem[] = callRows.map((r: Row) => {
    const id = Number(r.id);
    const toolNames = (tools.get(id) ?? []).map((t) => String(t.name));
    const parts: string[] = [];
    for (const n of new Set(toolNames)) if (TOOL_PHRASE[n]) parts.push(TOOL_PHRASE[n]);
    for (const q of reqs.get(id) ?? [])
      parts.push(
        `plan change request PC-${String(q.id).padStart(5, '0')} to ${q.to_plan} (${q.status})`
      );
    for (const t of tks.get(id) ?? [])
      parts.push(`ticket T-${String(t.id).padStart(5, '0')} for ${t.area}`);
    const h = (handoffs.get(id) ?? [])[0];
    const started = new Date(String(r.started_at)).getTime();
    const live = r.ended_at === null && now - started < 15 * 60_000;
    return {
      id,
      startedAt: new Date(String(r.started_at)).toISOString(),
      outcome: (r.outcome as CallItem['outcome']) ?? null,
      live,
      who: r.caller_name ? String(r.caller_name) : 'Caller not verified',
      topic: topicFor(toolNames),
      minutes: num(r.minutes),
      note: parts.length ? `The agent ${parts.join(', ')}.` : 'No tools were used.',
      summary: h ? String(h.summary) : null,
      sample: Boolean(r.is_sample),
    };
  });
  const liveCall = calls.find((c) => c.live) ?? null;

  // ---- latency ----
  const L = (latencyRows[0] ?? {}) as Row;
  const T = (toolLatencyRows[0] ?? {}) as Row;
  const stage = (
    id: Stage['id'],
    name: string,
    what: string,
    med: unknown,
    max: unknown,
    n: unknown,
    target: number | null
  ): Stage => ({
    id,
    name,
    what,
    median: num(med),
    slowest: num(max),
    count: Number(n ?? 0),
    target,
  });
  const stages: Stage[] = [
    stage(
      'caller',
      'Caller',
      'How long the agent waits after the caller goes quiet, to be sure they have finished.',
      L.eot_med,
      L.eot_max,
      L.eot_n,
      null
    ),
    stage(
      'stt',
      'Speech to text',
      "Turns the caller's voice into words.",
      L.stt_med,
      L.stt_max,
      L.stt_n,
      TARGETS.stt
    ),
    stage(
      'llm',
      'Model',
      'Decides what to say or which tool to use. Time is until its first word.',
      L.llm_med,
      L.llm_max,
      L.llm_n,
      TARGETS.llm
    ),
    stage(
      'tool',
      'Tools',
      'Looks up the account, records a request or checks an outage.',
      T.med,
      T.slow,
      T.n,
      TARGETS.tool
    ),
    stage(
      'tts',
      'Voice',
      'Turns the reply into speech. Time is until the first sound.',
      L.tts_med,
      L.tts_max,
      L.tts_n,
      TARGETS.tts
    ),
  ];

  // ---- areas ----
  const openByArea = new Map<string, { id: number; sample: boolean }[]>();
  for (const t of ticketRows as Row[]) {
    const a = String(t.area);
    openByArea.set(a, [
      ...(openByArea.get(a) ?? []),
      { id: Number(t.id), sample: Boolean(t.is_sample) },
    ]);
  }
  const areas: AreaItem[] = Object.entries(
    outages.areas as Record<string, { area_status: string; message: string; eta: string | null }>
  ).map(([name, a]) => ({
    name,
    status: a.area_status as AreaItem['status'],
    message: a.message,
    eta: a.eta,
    openTickets: openByArea.get(name) ?? [],
  }));

  // ---- tests ----
  const resultByLine = new Map<number, boolean>();
  let testRunAt: string | null = null;
  let testRunSample = false;
  for (const r of testRunRows as Row[]) {
    testRunAt = new Date(String(r.ran_at)).toISOString();
    testRunSample = Boolean(r.is_sample);
    if (r.line_no !== null) resultByLine.set(Number(r.line_no), Boolean(r.passed));
  }
  const tests: TestItem[] = TEST_LABELS.map((label, i) => ({
    line: i + 1,
    label,
    result: !resultByLine.has(i + 1) ? 'none' : resultByLine.get(i + 1) ? 'pass' : 'fail',
  }));

  // ---- credits and usage (this calendar month) ----
  const U = (usageRows[0] ?? {}) as Row;
  const minutes = Number(U.minutes ?? 0);
  const livekitUsd =
    (Number(U.stt_seconds ?? 0) / 60) * PRICES.sttPerMinuteUsd +
    (Number(U.tts_chars ?? 0) / 1_000_000) * PRICES.ttsPerMillionCharsUsd;
  const llmUsdEst =
    (Number(U.llm_in ?? 0) / 1_000_000) * PRICES.llmInPerMillionUsd +
    (Number(U.llm_out ?? 0) / 1_000_000) * PRICES.llmOutPerMillionUsd;
  const bytes = Number((sizeRows[0] as Row | undefined)?.bytes ?? 0);

  const row = (r: Omit<CreditRow, 'warn'>): CreditRow => ({
    ...r,
    warn: r.used !== null && r.used >= WARN_AT,
  });

  const orLimit = orUsage?.limitUsd ?? null;
  const credits: CreditRow[] = [
    row({
      id: 'inference',
      name: 'LiveKit Inference',
      detail: `$${livekitUsd.toFixed(2)} of $${ALLOWANCES.livekitInferenceUsd.toFixed(2)}`,
      icon: 'wave',
      used: livekitUsd / ALLOWANCES.livekitInferenceUsd,
      usedLabel: 'estimate',
      isEstimate: true,
    }),
    row({
      id: 'openrouter',
      name: 'OpenRouter (your key)',
      detail: orUsage
        ? orLimit
          ? `$${orUsage.usedUsd.toFixed(2)} of $${orLimit.toFixed(2)} limit`
          : `$${orUsage.usedUsd.toFixed(2)} used, no limit set`
        : `$${llmUsdEst.toFixed(2)} this month`,
      icon: 'route',
      used: orUsage ? (orLimit ? orUsage.usedUsd / orLimit : null) : null,
      usedLabel: orUsage ? 'from OpenRouter' : 'estimate, no limit known',
      isEstimate: !orUsage,
    }),
    row({
      id: 'agent-min',
      name: 'Agent session minutes',
      detail: `${minutes.toFixed(1)} of ${ALLOWANCES.agentSessionMinutes.toLocaleString('en-IN')}`,
      icon: 'clock',
      used: minutes / ALLOWANCES.agentSessionMinutes,
      usedLabel: 'estimate from call length',
      isEstimate: true,
    }),
    row({
      id: 'webrtc',
      name: 'Web call minutes',
      detail: `${(minutes * 2).toFixed(1)} of ${ALLOWANCES.webrtcParticipantMinutes.toLocaleString('en-IN')}`,
      icon: 'globe',
      used: (minutes * 2) / ALLOWANCES.webrtcParticipantMinutes,
      usedLabel: 'estimate: caller plus agent',
      isEstimate: true,
    }),
    row({
      id: 'neon-storage',
      name: 'Neon storage',
      detail: `${(bytes / 1024 / 1024).toFixed(1)} MB of 1 GB`,
      icon: 'chip',
      used: bytes / ALLOWANCES.neonStorageBytes,
      usedLabel: 'measured from the database',
      isEstimate: false,
    }),
    row({
      id: 'livekit-obs',
      name: 'LiveKit logs and recordings',
      detail: 'Not measured. See the LiveKit Cloud dashboard.',
      icon: 'pin',
      used: null,
      usedLabel: 'no official usage feed found',
      isEstimate: false,
    }),
  ];

  const S = (sampleRows[0] ?? {}) as Row;
  const TT = (totalRows[0] ?? {}) as Row;
  const C = (costRows[0] ?? {}) as Row;

  return {
    generatedAt: new Date().toISOString(),
    hideSample,
    sampleCounts: {
      calls: Number(S.calls ?? 0),
      requests: Number(S.requests ?? 0),
      tickets: Number(S.tickets ?? 0),
      tests: Number(S.tests ?? 0) > 0,
    },
    totals: {
      finished: Number(TT.finished ?? 0),
      resolved: Number(TT.resolved ?? 0),
      handoffs: Number(TT.handoffs ?? 0),
      abandoned: Number(TT.abandoned ?? 0),
    },
    calls,
    liveCall,
    stages,
    e2e: {
      median: num(L.e2e_med),
      slowest: num(L.e2e_max),
      target: TARGETS.e2e,
      count: Number(L.e2e_n ?? 0),
    },
    cost: { perCall: num(C.per_call), perMinute: num(C.per_minute) },
    requests: (requestRows as Row[]).map((r) => ({
      id: Number(r.id),
      who: r.caller_name ? String(r.caller_name) : `Account ${r.account_number}`,
      from: String(r.from_plan),
      to: String(r.to_plan),
      sample: Boolean(r.is_sample),
    })),
    areas,
    tests,
    testRunAt,
    testRunSample,
    credits,
  };
}

// Public page, free Neon plan: cache the read so any number of viewers costs one set of
// queries per 30 s. Deciding a plan-change request clears the cache at once.
export const getDashboardData = unstable_cache(loadDashboardData, ['dashboard-data'], {
  revalidate: 30,
  tags: ['dashboard-data'],
});
