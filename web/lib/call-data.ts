import 'server-only';
import { getSql } from '@/lib/db';
import { TARGETS } from '@/lib/limits';

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type Exchange = {
  n: number;
  said: string | null; // what the caller said (the user turn before this reply)
  reply: string;
  wait: number | null; // caller goes quiet until the agent is sure they have finished
  stt: number | null; // speech to text, final words ready
  model: number | null; // until the model's first word
  voice: number | null; // until the first sound
  total: number | null; // end to end, as measured
  other: number | null; // total minus the parts above: tools and a second model step
};

export type CallDetail = {
  id: number;
  channel: 'voice' | 'text' | 'simulated';
  scenario: string | null;
  sample: boolean;
  outcome: string | null;
  startedAt: string;
  minutes: number | null;
  who: string | null;
  verified: boolean;
  rating: number | null; // the caller's own 1 to 5, null if they did not rate
  costUsd: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  ttsChars: number | null;
  sttSeconds: number | null;
  model: string | null;
  transcript: {
    role: 'user' | 'assistant';
    text: string;
    at: string | null;
    sttDelay: number | null;
  }[];
  exchanges: Exchange[];
  tools: { name: string; status: string; ok: boolean; ms: number; at: string | null }[];
  handoff: { reason: string; summary: string } | null;
  requests: { id: number; to: string; status: string }[];
  tickets: { id: number; area: string }[];
  targets: typeof TARGETS;
};

export async function getCallDetail(id: number): Promise<CallDetail | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  const sql = getSql();
  const [calls, turns, tools, handoffs, reqs, tks] = await Promise.all([
    sql`SELECT * FROM calls WHERE id = ${id}`,
    sql`SELECT idx, role, text, created_at, transcription_delay, end_of_turn_delay, llm_node_ttft, tts_node_ttfb, e2e_latency
        FROM turns WHERE call_id = ${id} ORDER BY idx`,
    sql`SELECT name, status, ok, duration_ms, created_at FROM tool_calls WHERE call_id = ${id} ORDER BY id`,
    sql`SELECT reason, summary FROM handoffs WHERE call_id = ${id} LIMIT 1`,
    sql`SELECT id, to_plan, status FROM plan_change_requests WHERE call_id = ${id}`,
    sql`SELECT id, area FROM tickets WHERE call_id = ${id}`,
  ]);
  const c = (calls as Row[])[0];
  if (!c) return null;

  const t = turns as Row[];
  const exchanges: Exchange[] = [];
  t.forEach((row, i) => {
    if (row.role !== 'assistant' || num(row.e2e_latency) === null) return;
    const prev = i > 0 && t[i - 1].role === 'user' ? t[i - 1] : null;
    const wait = num(prev?.end_of_turn_delay);
    const model = num(row.llm_node_ttft);
    const voice = num(row.tts_node_ttfb);
    const total = num(row.e2e_latency);
    const parts = (wait ?? 0) + (model ?? 0) + (voice ?? 0);
    exchanges.push({
      n: exchanges.length + 1,
      said: prev ? String(prev.text) : null,
      reply: String(row.text),
      wait,
      stt: num(prev?.transcription_delay),
      model,
      voice,
      total,
      other: total !== null && total - parts > 0.05 ? total - parts : null,
    });
  });

  return {
    id,
    channel: String(c.channel) as CallDetail['channel'],
    scenario: c.scenario ? String(c.scenario) : null,
    sample: Boolean(c.is_sample),
    outcome: c.outcome ? String(c.outcome) : null,
    startedAt: new Date(String(c.started_at)).toISOString(),
    minutes: num(c.minutes),
    who: c.caller_name ? String(c.caller_name) : null,
    verified: Boolean(c.verified),
    rating: num(c.rating),
    costUsd: num(c.est_cost_usd),
    tokensIn: num(c.llm_in_tokens),
    tokensOut: num(c.llm_out_tokens),
    ttsChars: num(c.tts_chars),
    sttSeconds: num(c.stt_audio_seconds),
    model: c.llm_model ? String(c.llm_model) : null,
    transcript: t.map((r) => ({
      role: r.role as 'user' | 'assistant',
      text: String(r.text),
      at: r.created_at ? new Date(String(r.created_at)).toISOString() : null,
      sttDelay: num(r.transcription_delay),
    })),
    exchanges,
    tools: (tools as Row[]).map((r) => ({
      name: String(r.name),
      status: String(r.status),
      ok: Boolean(r.ok),
      ms: Number(r.duration_ms),
      at: r.created_at ? new Date(String(r.created_at)).toISOString() : null,
    })),
    handoff: (handoffs as Row[])[0]
      ? {
          reason: String((handoffs as Row[])[0].reason),
          summary: String((handoffs as Row[])[0].summary),
        }
      : null,
    requests: (reqs as Row[]).map((r) => ({
      id: Number(r.id),
      to: String(r.to_plan),
      status: String(r.status),
    })),
    tickets: (tks as Row[]).map((r) => ({ id: Number(r.id), area: String(r.area) })),
    targets: TARGETS,
  };
}
