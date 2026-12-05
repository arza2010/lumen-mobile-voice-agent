import type { CallDetail } from './call-data';

// Turns a logged call into a list of steps a replay can play. Pure: no database, no browser.
// What is real and what is not:
//   - The order of the caller's and the agent's lines, the tool results and their results are logged.
//   - On voice calls the model and voice times are the measured ones.
//   - Tool steps take milliseconds, so they are stretched to at least 0.7 s to be visible.
//   - Older calls were logged before turns had timestamps. Their tool steps are shown at the end,
//     and the replay says so, instead of guessing where they fell.

export type Stage = 'you' | 'stt' | 'model' | 'tools' | 'data' | 'voice';

export type Segment = {
  kind: 'user' | 'think' | 'tool' | 'say' | 'note';
  stages: Stage[];
  ms: number;
  caption: string;
  text?: string;
};

export type ReplayPlan = {
  segments: Segment[];
  total: number;
  placed: boolean; // true when tool steps are shown where they happened
};

export const TOOL_WORDS: Record<string, string> = {
  lookup_account: 'Looked up the account',
  propose_plan_change: 'Proposed a plan change',
  confirm_plan_change: 'Recorded the answer on a plan change',
  check_outage: 'Checked for an outage',
  open_ticket: 'Opened an outage ticket',
  create_handoff: 'Wrote a handoff summary',
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ms = (s: number | null) => (s === null ? null : Math.round(s * 1000));

export function buildReplay(c: CallDetail): ReplayPlan {
  const voiceCall = c.channel === 'voice';
  const timed = c.transcript.length > 0 && c.transcript.every((t) => t.at !== null);
  const byReply = new Map(c.exchanges.map((e) => [e.reply, e]));
  const segments: Segment[] = [];

  const toolSeg = (t: CallDetail['tools'][number], note?: string): Segment => ({
    kind: 'tool',
    stages: ['tools', 'data'],
    ms: clamp(t.ms, 700, 1500),
    caption: `${TOOL_WORDS[t.name] ?? t.name}: ${t.ok ? 'worked' : `failed (${t.status.replace(/_/g, ' ')})`}, took ${t.ms < 1 ? 'under 1 ms' : t.ms < 1000 ? `${Math.round(t.ms)} ms` : `${(t.ms / 1000).toFixed(1)} s`}${note ?? ''}`,
  });

  const placedAt = new Set<number>();
  c.transcript.forEach((turn, i) => {
    if (turn.role === 'user') {
      const spoken = voiceCall && turn.sttDelay !== null;
      segments.push({
        kind: 'user',
        stages: spoken ? ['you', 'stt'] : ['you'],
        ms: clamp(turn.text.length * 45, 900, 4500),
        caption: spoken ? 'The caller speaks. Speech becomes text.' : 'The caller types a message.',
        text: turn.text,
      });
      return;
    }
    const hadCaller = i > 0;
    const ex = byReply.get(turn.text);
    if (hadCaller) {
      const model = ex ? ms(ex.model) : null;
      segments.push({
        kind: 'think',
        stages: ['model'],
        ms: clamp(model ?? 800, 500, 6000),
        caption:
          model !== null
            ? `The model works out what to do. Measured: ${(model / 1000).toFixed(1)} s to its first word.`
            : 'The model works out what to do.',
      });
    }
    if (timed) {
      const lo = i > 0 ? Date.parse(c.transcript[i - 1].at as string) : -Infinity;
      const hi = Date.parse(turn.at as string);
      c.tools.forEach((t, k) => {
        const when = t.at ? Date.parse(t.at) : NaN;
        if (when > lo && when <= hi) {
          segments.push(toolSeg(t));
          placedAt.add(k);
        }
      });
    }
    const talk = voiceCall;
    segments.push({
      kind: 'say',
      stages: talk ? ['voice'] : [],
      ms: clamp(turn.text.length * 55 + (ex ? (ms(ex.voice) ?? 0) : 0), 900, 9000),
      caption: talk
        ? 'The voice speaks the reply.'
        : 'The agent replies in text. This call had no speech step.',
      text: turn.text,
    });
  });

  const placed = timed || c.tools.length === 0;
  if (!timed && c.tools.length > 0) {
    segments.push({
      kind: 'note',
      stages: [],
      ms: 1500,
      caption:
        'This call was logged before turns had timestamps, so where each step fell is not known. Its steps are listed here, in order.',
    });
    for (const t of c.tools) segments.push(toolSeg(t));
  } else if (timed) {
    // A tool whose time fell outside every reply (for example the call ended first): show it last.
    c.tools.forEach((t, k) => {
      if (!placedAt.has(k)) segments.push(toolSeg(t));
    });
  }

  return { segments, total: segments.reduce((a, s) => a + s.ms, 0), placed };
}
