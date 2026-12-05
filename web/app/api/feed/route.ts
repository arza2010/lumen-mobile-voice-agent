import { NextResponse } from 'next/server';
import { getFeed } from '@/lib/feed-data';

// The latest calls, for the live feed. Mock data only, like the rest of the dashboard.
// Never cached, so the feed shows a call within seconds of it being logged.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const items = await getFeed();
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'feed unavailable' }, { status: 503 });
  }
}
