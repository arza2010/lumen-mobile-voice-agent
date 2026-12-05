'use server';

import { revalidateTag } from 'next/cache';
import { getSql } from '@/lib/db';

// The human step: the agent only records plan-change requests, a person decides here.
// The dashboard is public and holds mock data only, so anyone can decide a pending request.
export async function decideRequest(id: number, decision: 'approved' | 'rejected') {
  if (!Number.isInteger(id) || (decision !== 'approved' && decision !== 'rejected')) {
    throw new Error('Bad request');
  }
  const sql = getSql();
  await sql`UPDATE plan_change_requests
            SET status = ${decision}, decided_at = now()
            WHERE id = ${id} AND status = 'pending'`;
  // Only the data cache is cleared here. The row that was decided folds away on its own, then
  // asks the page to refresh (see queue.tsx), so the confirmation is not cut short.
  revalidateTag('dashboard-data');
}
