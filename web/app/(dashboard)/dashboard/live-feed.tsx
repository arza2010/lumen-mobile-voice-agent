'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { FeedItem } from '@/lib/feed-data';

const POLL_MS = 10_000;
const FRESH_MS = 3_000;

const OUTCOME = {
  resolved: { label: 'Resolved', cls: 'ok' },
  handoff: { label: 'Passed on', cls: 'hand' },
  abandoned: { label: 'Dropped', cls: 'drop' },
} as const;

const DID: Record<string, string> = {
  lookup_account: 'looked up the account',
  propose_plan_change: 'proposed a plan change',
  confirm_plan_change: 'recorded a plan-change request',
  check_outage: 'checked for an outage',
  open_ticket: 'opened an outage ticket',
  create_handoff: 'wrote a handoff summary',
};

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });

const LOOKUP_FAIL: Record<string, string> = {
  verification_failed: 'could not verify the caller',
  timeout: 'the account lookup timed out',
  not_found: 'the account was not found',
  empty: 'the account lookup returned nothing',
  invalid_number: 'the account number was not valid',
};

// What the agent did, in words. A lookup that failed is said as a failure, not as a lookup.
function did(tools: string[], lookups: string[]) {
  const worked = lookups.includes('ok');
  const steps = [
    ...new Set(
      tools
        .filter((t) => t !== 'lookup_account' || worked)
        .map((t) => DID[t])
        .filter(Boolean)
    ),
  ];
  if (!worked && lookups.length > 0) {
    steps.unshift(LOOKUP_FAIL[lookups[lookups.length - 1]] ?? 'the account lookup failed');
  }
  return steps.length === 0 ? 'no tools used' : steps.join(', ');
}

// The latest calls. It looks again every 10 seconds while this tab is showing, and a call that
// was not there before slides in at the top. It stops when the tab is hidden, so an idle tab
// costs the database nothing.
export function LiveFeed({ initial }: { initial: FeedItem[] }) {
  const [items, setItems] = useState(initial);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState<string | null>(null);
  const known = useRef(new Set(initial.map((i) => i.id)));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const look = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/feed', { cache: 'no-store' });
        if (!res.ok) throw new Error('bad status');
        const body: { items: FeedItem[] } = await res.json();
        if (stopped) return;
        const added = body.items.filter((i) => !known.current.has(i.id)).map((i) => i.id);
        body.items.forEach((i) => known.current.add(i.id));
        setItems(body.items);
        setFailed(false);
        setChecked(new Date().toISOString());
        if (added.length) {
          setFresh(new Set(added));
          setTimeout(() => setFresh(new Set()), FRESH_MS);
        }
      } catch {
        if (!stopped) setFailed(true);
      }
    };

    const loop = () => {
      void look().finally(() => {
        if (!stopped) timer = setTimeout(loop, POLL_MS);
      });
    };
    timer = setTimeout(loop, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        loop();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return (
    <div className="m-feed">
      <p className="m-feed-status" role="status">
        <span className={`m-live-dot ${failed ? 'off' : ''}`} aria-hidden="true" />
        <span>
          {failed
            ? 'Cannot reach the database right now. Showing the last calls it saw.'
            : `Live. Looks for new calls every ${POLL_MS / 1000} seconds while this tab is open.`}
          {checked ? <span className="m-feed-time"> Last checked {clock(checked)}.</span> : null}
        </span>
      </p>
      {items.length === 0 ? (
        <p className="m-empty">No calls yet. Make one on the caller screen.</p>
      ) : (
        <ul className="m-feed-list">
          {items.map((i) => {
            const o = i.outcome ? OUTCOME[i.outcome] : null;
            return (
              <li key={i.id} className={fresh.has(i.id) ? 'fresh' : ''}>
                <time>{clock(i.at)}</time>
                <span className={`m-pill ${i.channel === 'voice' ? 'dark' : ''}`}>
                  {i.channel === 'voice' ? 'live voice' : 'simulated'}
                </span>
                <span className="m-feed-main">
                  <b>{i.who ?? 'Caller not verified'}</b>: {did(i.tools, i.lookups)}
                </span>
                <span className={`m-out ${o?.cls ?? 'live'}`}>{o?.label ?? 'In progress'}</span>
                <Link href={`/dashboard/calls/${i.id}`} prefetch={false}>
                  Open call {i.id}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
