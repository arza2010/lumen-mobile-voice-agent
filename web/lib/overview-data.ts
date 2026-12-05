import { unstable_cache } from 'next/cache';
import 'server-only';
import { getSql } from '@/lib/db';
import { TARGETS } from '@/lib/limits';
import outages from '@/lib/outages.json';

// Numbers for the manager overview. Everything here is counted from calls logged in Neon.
// Sample rows (is_sample) are left out. Calls from the automated test suites (channel 'text')
// are left out too: they are checks, not callers.

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type Source = 'all' | 'voice' | 'simulated';
export const SOURCES: { id: Source; label: string; note: string }[] = [
  { id: 'all', label: 'All calls', note: 'Live voice calls and simulated calls together.' },
  {
    id: 'voice',
    label: 'Live voice',
    note: 'Real web calls with a microphone, made so far by the builder and testers.',
  },
  {
    id: 'simulated',
    label: 'Simulated',
    note: 'Scripted callers talking to the real agent in text. Not live traffic.',
  },
];

export type IntentId = 'account' | 'plan' | 'outage' | 'person' | 'lookup' | 'other';
export const INTENTS: Record<IntentId, { label: string; hint: string }> = {
  account: { label: 'Bill, plan or renewal', hint: 'Verified, then answered from the account.' },
  plan: { label: 'Plan change', hint: 'Asked to move to another plan.' },
  outage: { label: 'Outage or slow service', hint: 'Asked about the network in an area.' },
  person: { label: 'Wanted a person', hint: 'Asked for a human, or was upset.' },
  lookup: { label: 'Could not verify or look up', hint: 'Wrong details, or the lookup failed.' },
  other: { label: 'Outside what it does', hint: 'Asked about something else.' },
};

export type IntentRow = {
  id: IntentId;
  label: string;
  hint: string;
  calls: number;
  resolved: number;
};

export type DayBar = {
  day: string;
  label: string;
  resolved: number;
  handoff: number;
  other: number;
};

export type QueueRequest = {
  id: number;
  who: string;
  from: string;
  to: string;
  callId: number;
  simulated: boolean;
};
export type QueueHandoff = {
  id: number;
  callId: number;
  reason: string;
  summary: string;
  at: string;
  simulated: boolean;
};
export type QueueTicket = { id: number; area: string; callId: number; simulated: boolean };

export type AreaRow = {
  name: string;
  status: 'outage' | 'degraded' | 'normal';
  message: string;
  eta: string | null;
  tickets: number;
};

export type Overview = {
  generatedAt: string;
  source: Source;
  counts: { all: number; voice: number; simulated: number };
  calls: number;
  resolved: number;
  handoffs: number;
  abandoned: number;
  intents: IntentRow[];
  days: DayBar[];
  voice: {
    calls: number;
    avgCostUsd: number | null;
    avgMinutes: number | null;
    e2eMedian: number | null;
    e2eTarget: number;
    turns: number;
  };
  simulatedAvgCostUsd: number | null;
  /** Ratings callers gave after live voice calls. Testers of this demo, not real customers. */
  rating: { avg: number | null; count: number; voiceCalls: number };
  containment: { all: number | null; voice: number | null; simulated: number | null };
  requests: QueueRequest[];
  requestsPending: number;
  handoffList: QueueHandoff[];
  tickets: QueueTicket[];
  areas: AreaRow[];
  firstCallAt: string | null;
};

const IST = 'Asia/Kolkata';
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: IST }); // 2026-12-05

export function intentOf(
  tools: string[],
  lookups: string[],
  handoffReason: string | null
): IntentId {
  if (handoffReason === 'tool_failure_accepted') return 'lookup';
  if (handoffReason === 'out_of_scope_accepted') return 'other';
  if (tools.includes('create_handoff')) return 'person';
  if (tools.includes('open_ticket') || tools.includes('check_outage')) return 'outage';
  if (tools.includes('propose_plan_change') || tools.includes('confirm_plan_change')) return 'plan';
  if (lookups.includes('ok')) return 'account';
  if (lookups.length > 0) return 'lookup';
  return 'other';
}

const pct = (a: number, b: number) => (b > 0 ? a / b : null);

async function loadOverview(source: Source): Promise<Overview> {
  const sql = getSql();
  const channels = source === 'all' ? ['voice', 'simulated'] : [source];

  const [callRows, latRows, reqRows, reqCount, hoRows, tkRows, areaTk, firstRow] =
    await Promise.all([
      sql`SELECT c.id, c.channel, c.outcome, c.est_cost_usd, c.minutes, c.started_at, c.rating,
          coalesce((SELECT array_agg(name ORDER BY id) FROM tool_calls WHERE call_id = c.id), '{}') AS tools,
          coalesce((SELECT array_agg(status ORDER BY id) FROM tool_calls WHERE call_id = c.id AND name = 'lookup_account'), '{}') AS lookups,
          (SELECT reason FROM handoffs WHERE call_id = c.id LIMIT 1) AS handoff_reason
        FROM calls c
        WHERE NOT c.is_sample AND c.outcome IS NOT NULL AND c.channel = ANY(${['voice', 'simulated']}::text[])
        ORDER BY c.started_at DESC LIMIT 2000`,
      sql`SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY t.e2e_latency) AS med, count(t.e2e_latency) AS n
        FROM turns t JOIN calls c ON c.id = t.call_id
        WHERE NOT c.is_sample AND c.channel = 'voice'`,
      sql`SELECT r.id, r.from_plan, r.to_plan, r.account_number, r.call_id, c.caller_name, c.channel
        FROM plan_change_requests r JOIN calls c ON c.id = r.call_id
        WHERE r.status = 'pending' AND NOT r.is_sample AND c.channel = ANY(${channels}::text[])
        ORDER BY r.created_at DESC LIMIT 12`,
      sql`SELECT count(*) AS n FROM plan_change_requests r JOIN calls c ON c.id = r.call_id
        WHERE r.status = 'pending' AND NOT r.is_sample AND c.channel = ANY(${channels}::text[])`,
      sql`SELECT h.id, h.call_id, h.reason, h.summary, h.created_at, c.channel
        FROM handoffs h JOIN calls c ON c.id = h.call_id
        WHERE NOT h.is_sample AND c.channel = ANY(${channels}::text[])
        ORDER BY h.created_at DESC LIMIT 8`,
      sql`SELECT t.id, t.area, t.call_id, c.channel FROM tickets t JOIN calls c ON c.id = t.call_id
        WHERE t.status = 'open' AND NOT t.is_sample AND c.channel = ANY(${channels}::text[])
        ORDER BY t.created_at DESC`,
      sql`SELECT t.area, count(*) AS n FROM tickets t JOIN calls c ON c.id = t.call_id
        WHERE t.status = 'open' AND NOT t.is_sample AND c.channel = ANY(${channels}::text[]) GROUP BY t.area`,
      sql`SELECT min(started_at) AS first FROM calls WHERE NOT is_sample AND channel = ANY(${['voice', 'simulated']}::text[])`,
    ]);

  const rows = (callRows as Row[]).map((r) => ({
    id: Number(r.id),
    channel: String(r.channel) as 'voice' | 'simulated',
    outcome: String(r.outcome) as 'resolved' | 'handoff' | 'abandoned',
    cost: num(r.est_cost_usd),
    minutes: num(r.minutes),
    rating: num(r.rating),
    at: new Date(String(r.started_at)),
    intent: intentOf(
      r.tools as string[],
      r.lookups as string[],
      (r.handoff_reason as string | null) ?? null
    ),
  }));
  const mine = rows.filter((r) => channels.includes(r.channel));

  const containmentFor = (list: typeof rows) =>
    pct(list.filter((r) => r.outcome === 'resolved').length, list.length);
  const voiceRows = rows.filter((r) => r.channel === 'voice');
  const simRows = rows.filter((r) => r.channel === 'simulated');

  const intents: IntentRow[] = (Object.keys(INTENTS) as IntentId[])
    .map((id) => {
      const list = mine.filter((r) => r.intent === id);
      return {
        id,
        ...INTENTS[id],
        calls: list.length,
        resolved: list.filter((r) => r.outcome === 'resolved').length,
      };
    })
    .sort((a, b) => b.calls - a.calls);

  // Calls per day in India time, last 14 days that have any calls (a gap is a gap, not a zero fill).
  const byDay = new Map<string, DayBar>();
  for (const r of mine) {
    const k = dayKey(r.at);
    const label = r.at.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: IST,
    });
    const bar = byDay.get(k) ?? { day: k, label, resolved: 0, handoff: 0, other: 0 };
    if (r.outcome === 'resolved') bar.resolved++;
    else if (r.outcome === 'handoff') bar.handoff++;
    else bar.other++;
    byDay.set(k, bar);
  }
  const days = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);

  const costs = (list: typeof rows) =>
    list.map((r) => r.cost).filter((v): v is number => v !== null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const mins = voiceRows.map((r) => r.minutes).filter((v): v is number => v !== null && v > 0);

  const ticketsByArea = new Map<string, number>();
  for (const r of areaTk as Row[]) ticketsByArea.set(String(r.area), Number(r.n));
  const areas: AreaRow[] = Object.entries(
    outages.areas as Record<string, { area_status: string; message: string; eta: string | null }>
  ).map(([name, a]) => ({
    name,
    status: a.area_status as AreaRow['status'],
    message: a.message,
    eta: a.eta,
    tickets: ticketsByArea.get(name) ?? 0,
  }));

  const lat = (latRows[0] ?? {}) as Row;
  const first = ((firstRow[0] ?? {}) as Row).first;

  return {
    generatedAt: new Date().toISOString(),
    source,
    counts: { all: rows.length, voice: voiceRows.length, simulated: simRows.length },
    calls: mine.length,
    resolved: mine.filter((r) => r.outcome === 'resolved').length,
    handoffs: mine.filter((r) => r.outcome === 'handoff').length,
    abandoned: mine.filter((r) => r.outcome === 'abandoned').length,
    intents,
    days,
    voice: {
      calls: voiceRows.length,
      avgCostUsd: avg(costs(voiceRows)),
      avgMinutes: avg(mins),
      e2eMedian: num(lat.med),
      e2eTarget: TARGETS.e2e,
      turns: Number(lat.n ?? 0),
    },
    simulatedAvgCostUsd: avg(costs(simRows)),
    rating: {
      avg: avg(voiceRows.flatMap((r) => (r.rating === null ? [] : [r.rating]))),
      count: voiceRows.filter((r) => r.rating !== null).length,
      voiceCalls: voiceRows.length,
    },
    containment: {
      all: containmentFor(rows),
      voice: containmentFor(voiceRows),
      simulated: containmentFor(simRows),
    },
    requestsPending: Number(((reqCount[0] ?? {}) as Row).n ?? 0),
    requests: (reqRows as Row[]).map((r) => ({
      id: Number(r.id),
      who: r.caller_name ? String(r.caller_name) : `Account ${r.account_number}`,
      from: String(r.from_plan),
      to: String(r.to_plan),
      callId: Number(r.call_id),
      simulated: r.channel === 'simulated',
    })),
    handoffList: (hoRows as Row[]).map((r) => ({
      id: Number(r.id),
      callId: Number(r.call_id),
      reason: String(r.reason),
      summary: String(r.summary),
      at: new Date(String(r.created_at)).toISOString(),
      simulated: r.channel === 'simulated',
    })),
    tickets: (tkRows as Row[]).map((r) => ({
      id: Number(r.id),
      area: String(r.area),
      callId: Number(r.call_id),
      simulated: r.channel === 'simulated',
    })),
    areas,
    firstCallAt: first ? new Date(String(first)).toISOString() : null,
  };
}

// Public page on a free database: one set of queries per 30 s however many people look.
export const getOverview = unstable_cache(loadOverview, ['overview-data'], {
  revalidate: 30,
  tags: ['dashboard-data'],
});
