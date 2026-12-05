'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { decideRequest } from './actions';

const SHOW_DECISION_MS = 1400;
const COLLAPSE_MS = 450;

// One pending plan-change request with the human step: approve or reject.
// The agent never applies a change; this button is where a person does.
// After a decision the row says what happened, then folds away and the page counts are refreshed.
export function RequestRow({
  id,
  who,
  from,
  to,
  simulated,
}: {
  id: number;
  who: string;
  from: string;
  to: string;
  simulated: boolean;
}) {
  const router = useRouter();
  const ref = useRef<HTMLLIElement>(null);
  const [pending, start] = useTransition();
  const [done, setDone] = useState<null | 'approved' | 'rejected'>(null);
  const [leaving, setLeaving] = useState(false);
  const decide = (d: 'approved' | 'rejected') =>
    start(async () => {
      await decideRequest(id, d);
      setDone(d);
    });

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setLeaving(true), SHOW_DECISION_MS);
    return () => clearTimeout(t);
  }, [done]);

  useEffect(() => {
    if (!leaving) return;
    const el = ref.current;
    if (el) {
      el.style.height = `${el.offsetHeight}px`;
      requestAnimationFrame(() => {
        el.style.height = '0px';
        el.classList.add('leaving');
      });
    }
    const t = setTimeout(() => router.refresh(), COLLAPSE_MS + 50);
    return () => clearTimeout(t);
  }, [leaving, router]);

  return (
    <li ref={ref} className={`m-q-item ${done ? `decided ${done}` : ''}`}>
      <div className="m-q-main">
        <b>{who}</b> wants to move from {from} to <b>{to}</b>
        {simulated ? <span className="m-pill">simulated</span> : null}
        <small>
          Request PC-{String(id).padStart(5, '0')}. The agent only recorded it; nothing has changed
          on the account.
        </small>
      </div>
      {done ? (
        <span className="m-done" role="status">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="m-tick">
            <path d={done === 'approved' ? 'M4 12l5 5L20 6' : 'M5 5l14 14 M19 5L5 19'} />
          </svg>
          {done === 'approved' ? 'Approved' : 'Rejected'}
        </span>
      ) : (
        <span className="m-q-actions">
          <button
            type="button"
            className="m-btn m-btn-yes"
            disabled={pending}
            onClick={() => decide('approved')}
          >
            Approve
          </button>
          <button
            type="button"
            className="m-btn"
            disabled={pending}
            onClick={() => decide('rejected')}
          >
            Reject
          </button>
        </span>
      )}
    </li>
  );
}
