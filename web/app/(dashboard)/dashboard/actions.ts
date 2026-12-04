'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { endSession, isLoggedIn, passwordMatches, startSession } from '@/lib/auth';
import { getSql } from '@/lib/db';

export type LoginState = { error?: string };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const password = String(formData.get('password') ?? '');
  if (!process.env.DASHBOARD_PASSWORD || !process.env.SESSION_SECRET) {
    return {
      error: 'The dashboard is not configured yet. Set DASHBOARD_PASSWORD and SESSION_SECRET.',
    };
  }
  if (!passwordMatches(password)) {
    await new Promise((r) => setTimeout(r, 700)); // slows down guessing
    return { error: 'That password is not right. Try again.' };
  }
  await startSession();
  redirect('/dashboard');
}

export async function logout() {
  await endSession();
  redirect('/dashboard');
}

// The human step: the agent only records plan-change requests, a manager decides here.
export async function decideRequest(id: number, decision: 'approved' | 'rejected') {
  if (!(await isLoggedIn())) throw new Error('Not signed in');
  if (!Number.isInteger(id) || (decision !== 'approved' && decision !== 'rejected')) {
    throw new Error('Bad request');
  }
  const sql = getSql();
  await sql`UPDATE plan_change_requests
            SET status = ${decision}, decided_at = now()
            WHERE id = ${id} AND status = 'pending'`;
  revalidatePath('/dashboard');
}
