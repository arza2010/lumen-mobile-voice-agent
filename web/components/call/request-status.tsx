'use client';

import { useEffect, useState } from 'react';
import { Icon } from './icons';

type Req = { id: number; to: string; status: 'pending' | 'approved' | 'rejected' };

const POLL_MS = 4000;
const GIVE_UP_MS = 5 * 60_000;

// After a plan-change call: where the request is now. The agent only records it. A manager
// decides on the dashboard, and this card follows along, so the loop from caller to manager and
// back can be seen. Nothing here changes a real account; the data is made up.
export function RequestStatus({ callId }: { callId: number }) {
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const t0 = Date.now();
    const look = async () => {
      try {
        const res = await fetch(`/api/calls/${callId}/requests`, { cache: 'no-store' });
        if (!res.ok) throw new Error('bad status');
        const body: { requests: Req[] } = await res.json();
        if (stopped) return;
        setReqs(body.requests);
        setFailed(false);
        const open = body.requests.some((r) => r.status === 'pending');
        if (open && Date.now() - t0 < GIVE_UP_MS && !document.hidden) {
          timer = setTimeout(look, POLL_MS);
        } else if (open && Date.now() - t0 < GIVE_UP_MS) {
          timer = setTimeout(look, POLL_MS * 2);
        }
      } catch {
        if (!stopped) {
          setFailed(true);
          timer = setTimeout(look, POLL_MS * 3);
        }
      }
    };
    void look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [callId]);

  if (reqs === null) return failed ? <p className="fine">Could not check the request.</p> : null;
  if (reqs.length === 0) return null;
  const r = reqs[reqs.length - 1];
  const decided = r.status !== 'pending';

  return (
    <div className="rs" aria-live="polite">
      <p className="rs-h">
        Request PC-{String(r.id).padStart(5, '0')}: move to <b>{r.to}</b>
      </p>
      <ol className="rs-steps">
        <li className="done">
          <span className="rs-dot">
            <Icon name="check" />
          </span>
          <span>Recorded by the agent</span>
        </li>
        <li className={decided ? 'done' : 'now'}>
          <span className="rs-dot">{decided ? <Icon name="check" /> : null}</span>
          <span>{decided ? 'A manager looked at it' : 'Waiting for a manager'}</span>
        </li>
        <li className={decided ? `done ${r.status}` : ''}>
          <span className="rs-dot">
            {decided ? <Icon name={r.status === 'approved' ? 'check' : 'end'} /> : null}
          </span>
          <span>
            {r.status === 'approved'
              ? 'Approved'
              : r.status === 'rejected'
                ? 'Rejected'
                : 'Decision'}
          </span>
        </li>
      </ol>
      <p className="fine">
        {decided
          ? 'Decided on the manager screen just now. This is made-up data, so no real plan changed.'
          : 'Open the manager screen in another tab and approve or reject it. This card updates by itself.'}
      </p>
    </div>
  );
}
