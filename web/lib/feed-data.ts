import 'server-only';
import { getSql } from '@/lib/db';

// The latest calls, newest first, for the live feed on the manager overview.
// Same rules as the overview numbers: sample rows and automated test calls are left out.

export type FeedItem = {
  id: number;
  at: string;
  channel: 'voice' | 'simulated';
  who: string | null;
  outcome: 'resolved' | 'handoff' | 'abandoned' | null;
  tools: string[];
  /** Result of each account lookup, in order: 'ok' or why it failed. */
  lookups: string[];
};

export async function getFeed(limit = 8): Promise<FeedItem[]> {
  const sql = getSql();
  const rows = await sql`
    SELECT c.id, c.started_at, c.channel, c.caller_name, c.outcome,
           coalesce((SELECT array_agg(name ORDER BY id) FROM tool_calls WHERE call_id = c.id), '{}') AS tools,
           coalesce((SELECT array_agg(status ORDER BY id) FROM tool_calls WHERE call_id = c.id AND name = 'lookup_account'), '{}') AS lookups
    FROM calls c
    WHERE NOT c.is_sample AND c.channel IN ('voice', 'simulated')
    ORDER BY c.id DESC
    LIMIT ${limit}`;
  return rows.map((r) => ({
    id: Number(r.id),
    at: new Date(r.started_at as string).toISOString(),
    channel: r.channel === 'voice' ? 'voice' : 'simulated',
    who: r.caller_name ? String(r.caller_name) : null,
    outcome:
      r.outcome === 'resolved' || r.outcome === 'handoff' || r.outcome === 'abandoned'
        ? r.outcome
        : null,
    tools: (r.tools as string[]) ?? [],
    lookups: (r.lookups as string[]) ?? [],
  }));
}
