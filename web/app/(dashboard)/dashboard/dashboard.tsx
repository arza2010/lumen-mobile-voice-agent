'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  AreaItem,
  CallItem,
  CreditRow,
  DashboardData,
  PlanRequest,
  Stage,
} from '@/lib/dashboard-data';
import { decideRequest } from './actions';

/* ---------- icons: custom line icons, no emoji ---------- */
type IconName =
  | 'phone'
  | 'wave'
  | 'chip'
  | 'wrench'
  | 'speaker'
  | 'check'
  | 'x'
  | 'pin'
  | 'headset'
  | 'clock'
  | 'globe'
  | 'route'
  | 'touch'
  | 'hangup';

function IconSprite() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <symbol id="i-phone" viewBox="0 0 24 24">
        <path d="M5 3h4l2 5-3 2a11 11 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z" />
      </symbol>
      <symbol id="i-wave" viewBox="0 0 24 24">
        <path d="M3 12h1M7 8v8M11 4v16M15 8v8M19 10v4M22 12h-1" />
      </symbol>
      <symbol id="i-chip" viewBox="0 0 24 24">
        <rect x="6" y="6" width="12" height="12" />
        <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4M10 10h4v4h-4z" />
      </symbol>
      <symbol id="i-wrench" viewBox="0 0 24 24">
        <path d="M15 3a5 5 0 0 0-4.5 7L3 17.5 6.5 21 14 13.5A5 5 0 0 0 21 9l-3 3-3-1-1-3z" />
      </symbol>
      <symbol id="i-speaker" viewBox="0 0 24 24">
        <path d="M3 9v6h4l6 5V4L7 9z" />
        <path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" />
      </symbol>
      <symbol id="i-check" viewBox="0 0 24 24">
        <path d="M4 12l5 5L20 6" />
      </symbol>
      <symbol id="i-x" viewBox="0 0 24 24">
        <path d="M5 5l14 14M19 5L5 19" />
      </symbol>
      <symbol id="i-pin" viewBox="0 0 24 24">
        <path d="M12 22s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" />
        <circle cx="12" cy="10" r="2.5" />
      </symbol>
      <symbol id="i-headset" viewBox="0 0 24 24">
        <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
        <path d="M3 14h4v6H3zM17 14h4v6h-4z" />
        <path d="M19 20v1a2 2 0 0 1-2 2h-4" />
      </symbol>
      <symbol id="i-clock" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </symbol>
      <symbol id="i-globe" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </symbol>
      <symbol id="i-route" viewBox="0 0 24 24">
        <circle cx="5" cy="5" r="2" />
        <circle cx="19" cy="19" r="2" />
        <path d="M7 5h6a3 3 0 0 1 0 6h-2a3 3 0 0 0 0 6h6" />
      </symbol>
      <symbol id="i-touch" viewBox="0 0 24 24">
        <path d="M9 11V5a2 2 0 0 1 4 0v6l5 1v6l-3 3H9l-5-6 2-2 3 2z" />
      </symbol>
      <symbol id="i-hangup" viewBox="0 0 24 24">
        <path d="M5 3h4l2 5-3 2a11 11 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z" />
        <path d="M16 3l5 5M21 3l-5 5" />
      </symbol>
    </svg>
  );
}
const Ic = ({ n }: { n: IconName }) => (
  <svg className="ic" aria-hidden="true">
    <use href={`#i-${n}`} />
  </svg>
);

/* ---------- helpers ---------- */
const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
const fmtSec = (v: number | null) =>
  v === null ? 'no data' : v < 0.1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`;
const fmtDur = (m: number | null) => {
  if (m === null) return 'length not recorded';
  const s = Math.round(m * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const usd = (v: number | null, digits = 3) => (v === null ? 'no data' : `$${v.toFixed(digits)}`);
const pad = (id: number, p: string) => `${p}-${String(id).padStart(5, '0')}`;

const STAGE_ICON: Record<Stage['id'], IconName> = {
  caller: 'phone',
  stt: 'wave',
  llm: 'chip',
  tool: 'wrench',
  tts: 'speaker',
};

/* ---------- main ---------- */
export function Dashboard({ data }: { data: DashboardData }) {
  const router = useRouter();

  // Keep the live feed fresh while the tab is visible, for at most 10 minutes per page load.
  // The server caches the database read for 30 s, so many open tabs cost one query per 30 s.
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => {
      if (Date.now() - started > 10 * 60 * 1000) return clearInterval(id);
      if (document.visibilityState === 'visible') router.refresh();
    }, 30000);
    return () => clearInterval(id);
  }, [router]);

  const sampleTotal =
    data.sampleCounts.calls +
    data.sampleCounts.requests +
    data.sampleCounts.tickets +
    (data.sampleCounts.tests ? 1 : 0);

  return (
    <main className="dash-wrap">
      <IconSprite />
      <div className="top">
        <b>Under the hood: every call, speed per step, credits and tests</b>
        <span className="hint">
          <Ic n="touch" />
          Every icon with a thick outline can be pressed.
        </span>
        <span className="top-right">
          <span>Updated {fmtTime(data.generatedAt)} India time</span>
        </span>
      </div>

      {sampleTotal > 0 ? (
        <div className="banner">
          <span>
            {data.hideSample
              ? 'Sample rows are hidden.'
              : `This view includes sample rows (${data.sampleCounts.calls} ${data.sampleCounts.calls === 1 ? 'call' : 'calls'}, ${data.sampleCounts.requests} plan ${data.sampleCounts.requests === 1 ? 'request' : 'requests'}, ${data.sampleCounts.tickets} ${data.sampleCounts.tickets === 1 ? 'ticket' : 'tickets'}${data.sampleCounts.tests ? ', a test run' : ''}). They are marked S or "sample".`}
          </span>
          <Link
            href={
              data.hideSample ? '/dashboard/engineering' : '/dashboard/engineering?samples=hide'
            }
            prefetch={false}
          >
            {data.hideSample ? 'Show sample rows' : 'Hide sample rows'}
          </Link>
        </div>
      ) : null}

      <CallsPanel data={data} />
      <PipelinePanel data={data} />

      <div className="cols">
        <RequestsPanel data={data} />
        <AreasPanel areas={data.areas} />
        <CreditsPanel credits={data.credits} />
      </div>

      <TestsPanel data={data} />
    </main>
  );
}

/* ---------- calls ---------- */
function CallsPanel({ data }: { data: DashboardData }) {
  const [sel, setSel] = useState<number | 'live' | null>(null);
  const { totals } = data;
  const finished = data.calls.filter((c) => !c.live);

  const picked: CallItem | null =
    sel === 'live'
      ? data.liveCall
      : sel === null
        ? null
        : (data.calls.find((c) => c.id === sel) ?? null);

  const headline =
    totals.finished === 0
      ? 'No calls yet.'
      : `${totals.resolved} of ${totals.finished} calls resolved without a human.`;

  return (
    <section>
      <div className="hero">
        <div>
          <h1>{headline}</h1>
          <p className="sub" style={{ marginTop: 14 }}>
            {totals.finished === 0
              ? 'Calls appear here as soon as the agent takes one. Each call becomes a tile you can press.'
              : `${totals.handoffs} handed off to a human${totals.abandoned ? `, ${totals.abandoned} hung up early` : ''}. Counts cover every call so far.`}
          </p>
        </div>
        <div>
          <div className="unit" role="group" aria-label="Recent calls. Press one for details.">
            {finished.length === 0 && !data.liveCall
              ? Array.from({ length: 6 }, (_, i) => (
                  <span key={i} className="tile empty" aria-hidden="true" />
                ))
              : null}
            {finished.slice(0, 23).map((c) => (
              <button
                key={c.id}
                type="button"
                className={`hit tile ${c.outcome === 'resolved' ? 'res' : c.outcome === 'handoff' ? 'hand' : 'aband'}`}
                data-sample={c.sample}
                aria-pressed={sel === c.id}
                aria-label={`${fmtTime(c.startedAt)}, ${c.who}, ${c.topic}, ${c.outcome === 'resolved' ? 'resolved' : c.outcome === 'handoff' ? 'handed off' : 'hung up early'}${c.sample ? ', sample' : ''}`}
                onClick={() => setSel(c.id)}
              >
                <Ic
                  n={
                    c.outcome === 'resolved'
                      ? 'phone'
                      : c.outcome === 'handoff'
                        ? 'headset'
                        : 'hangup'
                  }
                />
              </button>
            ))}
            {data.liveCall ? (
              <button
                type="button"
                className="hit tile live"
                aria-pressed={sel === 'live'}
                data-sample={data.liveCall.sample}
                onClick={() => setSel('live')}
              >
                <i className="dotlive" />
                <Ic n="phone" />
                <span>Live now</span>
              </button>
            ) : null}
          </div>
          <div className="legend">
            <span>
              <i style={{ background: 'var(--ink)' }} />
              Resolved
            </span>
            <span>
              <i style={{ background: 'var(--white)' }} />
              Handed off to a human
            </span>
            <span>
              <i style={{ background: 'var(--ochre)', borderStyle: 'dashed' }} />
              Hung up early
            </span>
            <span>
              <i style={{ background: 'var(--soft)' }} />
              Live now
            </span>
            <span>
              <i style={{ background: 'var(--alarm)', border: 0 }} />S marks a sample row
            </span>
          </div>
        </div>
      </div>
      <div className="readout" aria-live="polite">
        {picked ? (
          <>
            <b>
              {picked.who}, {picked.topic}
            </b>
            {picked.sample ? <span className="tag">sample</span> : null}
            <br />
            {fmtTime(picked.startedAt)} India time
            {picked.live ? ', live now' : `, lasted ${fmtDur(picked.minutes)}`}. {picked.note}
            {picked.summary ? (
              <>
                <br />
                Handoff summary shown to the manager:<pre>{picked.summary}</pre>
              </>
            ) : null}
          </>
        ) : (
          <>
            <b>
              {totals.finished === 0 && !data.liveCall
                ? 'Nothing to show yet.'
                : 'Press a call above'}
            </b>{' '}
            {totals.finished === 0 && !data.liveCall
              ? 'Start a call to see it here.'
              : 'to see who called, what happened and, for a handoff, the summary.'}
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- pipeline ---------- */
function PipelinePanel({ data }: { data: DashboardData }) {
  const [sel, setSel] = useState<Stage['id'] | null>(null);
  const [seen, setSeen] = useState(false);
  const stage = data.stages.find((s) => s.id === sel) ?? null;
  const pct = (v: number) => `${Math.min(100, (v / 2) * 100)}%`;
  const e2e = data.e2e;

  return (
    <section>
      <h2>
        <Ic n="wave" />
        Where the time goes on a call
      </h2>
      <p className="sub">
        Median per stage. Press a stage for its slowest time and target. The stages overlap, so they
        do not add up to the total.
      </p>
      <div className="pipe" role="group" aria-label="Call pipeline stages">
        {data.stages.map((s, i) => {
          const over = s.target !== null && s.slowest !== null && s.slowest > s.target;
          return (
            <button
              key={s.id}
              type="button"
              className={`hit node ${i === 0 ? 'first' : ''} ${seen ? 'seen' : ''}`}
              aria-pressed={sel === s.id}
              onClick={() => {
                setSel(s.id);
                setSeen(true);
              }}
            >
              <span className="disc">
                <Ic n={STAGE_ICON[s.id]} />
              </span>
              <span className="nm">{s.name}</span>
              <span className="big">{s.median === null ? '--' : fmtSec(s.median)}</span>
              <span className="sm">
                {s.median === null
                  ? 'no data yet'
                  : s.id === 'caller'
                    ? 'wait after caller stops'
                    : over
                      ? 'slowest over target'
                      : 'slowest within target'}
              </span>
            </button>
          );
        })}
      </div>
      <div className="bracket">
        <span>
          {e2e.median === null ? (
            <>End to end: no data yet. Target under {e2e.target} s.</>
          ) : (
            <>
              End to end <b>{fmtSec(e2e.median)}</b> median, {fmtSec(e2e.slowest)} slowest. Target
              under {e2e.target} s.
            </>
          )}
        </span>
      </div>
      <div className="readout" aria-live="polite">
        {stage ? (
          <>
            <b>{stage.name}.</b> {stage.what}
            {stage.median !== null && stage.slowest !== null ? (
              <>
                <div className="bar" aria-hidden="true">
                  <i className="s" style={{ width: pct(stage.slowest) }} />
                  <i className="m" style={{ width: pct(stage.median) }} />
                  {stage.target !== null ? (
                    <i className="t" style={{ left: pct(stage.target) }} />
                  ) : null}
                </div>
                Median {fmtSec(stage.median)}, slowest {fmtSec(stage.slowest)} over {stage.count}{' '}
                measurements
                {stage.target !== null ? (
                  <>
                    , target under {fmtSec(stage.target)}.{' '}
                    {stage.slowest > stage.target ? (
                      <span className="over">The slowest one went over the target.</span>
                    ) : (
                      'Within target.'
                    )}
                  </>
                ) : (
                  '. No target set for this wait.'
                )}{' '}
                <small>
                  (Bar scale 0 to 2 s. Solid is the median, hatched the slowest, white line the
                  target.)
                </small>
              </>
            ) : (
              <> No measurements yet. Times appear after the first call.</>
            )}
          </>
        ) : (
          <>
            <b>Press a stage above</b> to see what it does and how fast it is.
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- plan requests ---------- */
function RequestsPanel({ data }: { data: DashboardData }) {
  return (
    <section>
      <h2>
        <Ic n="check" />
        Plan change requests
      </h2>
      <p className="sub">The agent only records these. You decide.</p>
      {data.requests.length === 0 ? (
        <div className="req">
          <b>No requests waiting.</b>
          <small>A request appears here when a caller confirms a plan change.</small>
        </div>
      ) : (
        data.requests.map((r) => <RequestCard key={r.id} r={r} />)
      )}
      <div className="costs">
        <div>
          <b>{usd(data.cost.perCall, 3)}</b>per call, estimate
        </div>
        <div>
          <b>{usd(data.cost.perMinute, 4)}</b>per minute, estimate
        </div>
        {data.cost.perCall === null && data.cost.perMinute === null ? (
          <small>Needs a voice call. Text tests use no speech, so they are left out.</small>
        ) : null}
      </div>
    </section>
  );
}

function RequestCard({ r }: { r: PlanRequest }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<'approved' | 'rejected' | null>(null);
  const decide = (d: 'approved' | 'rejected') =>
    start(async () => {
      await decideRequest(r.id, d);
      setDone(d);
    });
  return (
    <div className="req">
      <b>{r.who}</b>
      {r.sample ? <span className="tag">sample</span> : null}
      <small>
        {pad(r.id, 'PC')}: {r.from} to {r.to}
      </small>
      <div className="row">
        {done ? (
          <span className="state">
            <Ic n={done === 'approved' ? 'check' : 'x'} />
            {done === 'approved' ? 'Approved' : 'Rejected'}
          </span>
        ) : (
          <>
            <button
              type="button"
              className="ibtn yes"
              disabled={pending}
              onClick={() => decide('approved')}
            >
              <Ic n="check" />
              Approve
            </button>
            <button
              type="button"
              className="ibtn"
              disabled={pending}
              onClick={() => decide('rejected')}
            >
              <Ic n="x" />
              Reject
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- areas ---------- */
function AreasPanel({ areas }: { areas: AreaItem[] }) {
  const [sel, setSel] = useState<string>(
    areas.find((a) => a.status === 'outage')?.name ?? areas[0]?.name
  );
  const a = areas.find((x) => x.name === sel) ?? areas[0];
  const statusText =
    a.status === 'outage'
      ? 'has an outage'
      : a.status === 'degraded'
        ? 'is running slow'
        : 'has no known issues';
  return (
    <section>
      <h2>
        <Ic n="pin" />
        Network areas and tickets
      </h2>
      <p className="sub">Press an area for its status and open tickets.</p>
      <div className="areas" role="group" aria-label="Network areas">
        {areas.map((x) => (
          <button
            key={x.name}
            type="button"
            className={`hit area ${x.status === 'outage' ? 'out' : x.status === 'degraded' ? 'deg' : ''}`}
            aria-pressed={sel === x.name}
            aria-label={`${x.name}, ${x.status === 'normal' ? 'no known issues' : x.status}, ${x.openTickets.length} open tickets`}
            onClick={() => setSel(x.name)}
          >
            <Ic n="pin" />
            {x.name}
            {x.openTickets.length ? <span className="n">{x.openTickets.length}</span> : null}
          </button>
        ))}
      </div>
      <div className="readout" aria-live="polite" style={{ minHeight: 64 }}>
        <b>{a.name}</b> {statusText}. {a.message}
        {a.eta ? ` Expected fix: ${a.eta}.` : ''}
        {a.openTickets.length ? (
          <>
            {' '}
            Open tickets: {a.openTickets.map((t) => pad(t.id, 'T')).join(', ')}
            {a.openTickets.some((t) => t.sample) ? <span className="tag">sample</span> : null}.
          </>
        ) : (
          ' No open tickets.'
        )}
      </div>
    </section>
  );
}

/* ---------- credits ---------- */
function CreditsPanel({ credits }: { credits: CreditRow[] }) {
  return (
    <section>
      <h2>
        <Ic n="clock" />
        Credits used this month
      </h2>
      <p className="sub">
        Each block is 5%. Hatched red is past the 70% warning. Estimates are marked.
      </p>
      {credits.map((c) => {
        const pct = c.used === null ? 0 : Math.min(100, c.used * 100);
        return (
          <div className="cr" key={c.id}>
            <Ic n={c.icon} />
            <div className="t">
              <span>
                {c.used === null && !c.detail.includes('$') ? c.name : `${c.name}, ${c.detail}`}
              </span>
              <span className={c.warn ? 'over' : undefined}>
                {c.used === null ? 'n/a' : `${Math.round(pct)}%`}
              </span>
            </div>
            <div
              className={`blocks ${c.used === null ? 'na' : ''}`}
              role="img"
              aria-label={c.used === null ? 'Not measured' : `${Math.round(pct)} percent used`}
            >
              {Array.from({ length: 20 }, (_, i) => {
                const lo = i * 5;
                const filled = pct > lo;
                const cls = !filled ? '' : lo >= 70 ? 'w' : 'f';
                return (
                  <i
                    key={i}
                    className={cls}
                    style={filled && pct - lo < 5 ? { opacity: 0.55 } : undefined}
                  />
                );
              })}
            </div>
            <div className="meta">
              {c.warn ? <span className="over">Past the 70% warning. </span> : null}
              {c.used === null && !c.detail.includes('$') ? `${c.detail} ` : ''}
              {c.usedLabel}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/* ---------- tests ---------- */
function TestsPanel({ data }: { data: DashboardData }) {
  const [sel, setSel] = useState<number | null>(null);
  const t = data.tests.find((x) => x.line === sel) ?? null;
  const passed = data.tests.filter((x) => x.result === 'pass').length;
  const ran = data.tests.some((x) => x.result !== 'none');
  return (
    <section style={{ borderBottom: 0 }}>
      <h2>
        <Ic n="check" />
        {ran ? `Test lines: ${passed} of ${data.tests.length} pass` : 'Test lines: not run yet'}
        {data.testRunSample ? <span className="tag">sample</span> : null}
      </h2>
      <p className="sub">
        One square per test line.{' '}
        {data.testRunAt
          ? `Last run ${fmtTime(data.testRunAt)} India time on ${new Date(data.testRunAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}.`
          : 'Results appear after the first test run.'}{' '}
        Press a square for its name.
      </p>
      <div className="tests" role="group" aria-label="Test lines">
        {data.tests.map((x) => (
          <button
            key={x.line}
            type="button"
            className={`hit test ${x.result === 'fail' ? 'fail' : x.result === 'none' ? 'none' : ''}`}
            aria-label={`Test ${x.line}, ${x.label}, ${x.result === 'pass' ? 'passing' : x.result === 'fail' ? 'failing' : 'not run'}`}
            aria-pressed={sel === x.line}
            onClick={() => setSel(x.line)}
          >
            <Ic n={x.result === 'fail' ? 'x' : x.result === 'pass' ? 'check' : 'clock'} />
          </button>
        ))}
      </div>
      <div className="readout" aria-live="polite" style={{ minHeight: 48, maxWidth: 640 }}>
        {t ? (
          <>
            <b>
              Line {t.line}: {t.label}.
            </b>{' '}
            {t.result === 'pass' ? (
              'Passing.'
            ) : t.result === 'fail' ? (
              <span className="over">Failing.</span>
            ) : (
              'Not run yet.'
            )}
          </>
        ) : (
          'Press a square.'
        )}
      </div>
    </section>
  );
}
