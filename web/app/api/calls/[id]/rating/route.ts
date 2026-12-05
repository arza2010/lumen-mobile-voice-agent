import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { getSql } from '@/lib/db';

// The caller's 1 to 5 rating of a call, sent from the after-call screen. Mock data only.
// Guards: a whole number from 1 to 5, a real voice call (not a sample row), and only for 30 minutes
// after the call started, so old calls cannot be rated by guessing ids. A caller may change their
// mind inside that window, so this overwrites.
export const dynamic = 'force-dynamic';

const WINDOW_MINUTES = 30;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ error: 'bad id' }, { status: 400 });
  }
  const body = await req.json().catch(() => null);
  const rating = Number(body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json(
      { error: 'rating must be a whole number from 1 to 5' },
      { status: 400 }
    );
  }
  try {
    const rows = await getSql()`
      UPDATE calls SET rating = ${rating}, rated_at = now()
      WHERE id = ${id} AND NOT is_sample AND channel = 'voice'
        AND started_at > now() - make_interval(mins => ${WINDOW_MINUTES})
      RETURNING id`;
    if (rows.length === 0) {
      return NextResponse.json({ error: 'this call can no longer be rated' }, { status: 404 });
    }
    revalidateTag('dashboard-data');
    return NextResponse.json({ ok: true, rating }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
