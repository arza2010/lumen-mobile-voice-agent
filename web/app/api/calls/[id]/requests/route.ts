import { NextResponse } from 'next/server';
import { getSql } from '@/lib/db';

// The plan-change requests made on one call and what a manager has decided, so the caller's
// screen can show the request moving from "waiting" to "approved". Mock data only.
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ error: 'bad id' }, { status: 400 });
  }
  try {
    const rows = await getSql()`
      SELECT id, to_plan, status FROM plan_change_requests
      WHERE call_id = ${id} ORDER BY id`;
    return NextResponse.json(
      {
        requests: rows.map((r) => ({
          id: Number(r.id),
          to: String(r.to_plan),
          status: String(r.status),
        })),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
