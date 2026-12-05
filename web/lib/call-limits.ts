import 'server-only';
import { getSql } from '@/lib/db';

// Spend guard for the public call button. The numbers are env vars so they can change without a
// code change. Defaults are well inside the LiveKit Build allowances (see lib/limits.ts):
// the $2.50 inference credit is about 135 call minutes, so 100 minutes a month leaves room.
function fromEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function callCaps() {
  return {
    callsPerDay: fromEnv('DAILY_CALL_CAP', 30),
    voiceMinutesPerMonth: fromEnv('MONTHLY_VOICE_MINUTE_CAP', 100),
  };
}

export type CapCheck = { ok: true } | { ok: false; status: 429 | 503; message: string };

// Counts voice calls the agent has logged in Neon (text-mode test calls and seeded sample rows are skipped).
// Day and month are in India time (IST), because that is who the demo is for. A call still in progress has no minutes yet, so it counts as one call
// but zero minutes until it ends. That is a small lag, and the agent itself stops every call at
// MAX_CALL_SECONDS.
export async function checkCallCaps(): Promise<CapCheck> {
  const caps = callCaps();
  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT
        count(*) FILTER (WHERE started_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int AS calls_today,
        coalesce(sum(minutes), 0)::float AS minutes_month
      FROM calls
      WHERE channel = 'voice' AND NOT is_sample
        AND started_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
    `) as { calls_today: number; minutes_month: number }[];
    const { calls_today, minutes_month } = rows[0] ?? { calls_today: 0, minutes_month: 0 };

    if (calls_today >= caps.callsPerDay) {
      return {
        ok: false,
        status: 429,
        message: `The demo has reached today's limit of ${caps.callsPerDay} calls. It resets at midnight IST. You can still read the dashboard.`,
      };
    }
    if (minutes_month >= caps.voiceMinutesPerMonth) {
      return {
        ok: false,
        status: 429,
        message: `The demo has used its ${caps.voiceMinutesPerMonth} call minutes for this month. It resets on the 1st. You can still read the dashboard.`,
      };
    }
    return { ok: true };
  } catch (err) {
    console.error('call cap check failed', err instanceof Error ? err.message : err);
    // Fail closed: if usage cannot be counted, do not open a call that could cost money.
    return {
      ok: false,
      status: 503,
      message: 'Call limits could not be checked right now, so the line is closed. Try again soon.',
    };
  }
}
