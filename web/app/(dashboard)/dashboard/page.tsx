import Link from 'next/link';
import { ASSUMPTIONS } from '@/lib/assumptions';
import { getFeed } from '@/lib/feed-data';
import { SOURCES, type Source, getOverview } from '@/lib/overview-data';
import { getQuality } from '@/lib/quality-data';
import { BusinessCase } from './business-case';
import { LiveFeed } from './live-feed';
import { CountUp } from './motion';
import { RequestRow } from './queue';

export const dynamic = 'force-dynamic';

const REASONS: Record<string, string> = {
  caller_requested: 'Asked for a person',
  caller_angry: 'Caller upset',
  tool_failure_accepted: 'Lookup failed',
  out_of_scope_accepted: 'Outside its topics',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string }>;
}) {
  const { source: raw } = await searchParams;
  const source: Source = raw === 'voice' || raw === 'simulated' ? raw : 'all';
  let o, q, feed;
  try {
    [o, q, feed] = await Promise.all([getOverview(source), getQuality(), getFeed()]);
  } catch {
    return (
      <main className="m-wrap">
        <h1 className="m-h1">The overview could not load its data.</h1>
        <p className="m-lead">
          The database did not answer. Check that DATABASE_URL is set and the Neon project is
          running, then reload.
        </p>
      </main>
    );
  }

  const containment = o.calls ? o.resolved / o.calls : null;
  const maxDay = Math.max(1, ...o.days.map((d) => d.resolved + d.handoff + d.other));
  const maxIntent = Math.max(1, ...o.intents.map((i) => i.calls));
  const queueCount = o.requestsPending;
  const e2e = o.voice.e2eMedian;
  const speedOk = e2e !== null && e2e <= o.voice.e2eTarget;
  const agentUsd = o.voice.calls >= 3 ? o.voice.avgCostUsd : null;

  return (
    <main className="m-wrap">
      <section className="m-hero">
        {o.calls === 0 ? (
          <>
            <h1 className="m-h1">No calls to show for this view yet.</h1>
            <p className="m-lead">
              Make a call on the <Link href="/">caller screen</Link>, then come back. It appears
              here within half a minute.
            </p>
          </>
        ) : (
          <>
            <h1 className="m-h1">
              The agent took <span className="m-hl">{o.calls} calls</span>
              {containment !== null ? (
                <> and resolved {Math.round(containment * 100)}% without a person.</>
              ) : (
                '.'
              )}
            </h1>
            <p className="m-lead">
              {o.handoffs} went to a person with a summary on screen.{' '}
              {queueCount > 0
                ? `${queueCount} plan-change ${queueCount === 1 ? 'request needs' : 'requests need'} your approval below.`
                : 'No plan changes are waiting for approval.'}
            </p>
          </>
        )}
        <div className="m-source" role="group" aria-label="Which calls to count">
          {SOURCES.map((s) => (
            <Link
              key={s.id}
              href={s.id === 'all' ? '/dashboard' : `/dashboard?source=${s.id}`}
              prefetch={false}
              aria-current={source === s.id ? 'true' : undefined}
              className="m-chip"
            >
              {s.label} <b>{o.counts[s.id]}</b>
            </Link>
          ))}
        </div>
        <p className="m-note">
          {SOURCES.find((s) => s.id === source)?.note} Test-suite calls and sample rows are never
          counted.
        </p>
      </section>

      <section className="m-kpis" aria-label="Key numbers">
        <div className="m-kpi">
          <h2>Calls handled</h2>
          <p className="m-num">
            <CountUp to={o.calls} />
          </p>
          <p className="m-sub">
            {o.counts.voice} live voice, {o.counts.simulated} simulated in total
          </p>
        </div>
        <div className="m-kpi">
          <h2>Resolved without a person</h2>
          <p className="m-num">
            {o.calls ? (
              <CountUp to={Math.round((o.resolved / o.calls) * 100)} suffix="%" />
            ) : (
              'no data'
            )}
          </p>
          <p className="m-sub">
            {o.resolved} of {o.calls} calls. A plan-change request counts as resolved: a manager
            approves it later.
          </p>
        </div>
        <div className="m-kpi">
          <h2>Passed to a person</h2>
          <p className="m-num">
            {o.calls ? (
              <CountUp to={Math.round((o.handoffs / o.calls) * 100)} suffix="%" />
            ) : (
              'no data'
            )}
          </p>
          <p className="m-sub">
            {o.handoffs} calls. The caller gets a summary on screen; no one joins live.
          </p>
        </div>
        <div className="m-kpi">
          <h2>Cost of one voice call</h2>
          <p className="m-num">
            {agentUsd === null ? (
              'no data'
            ) : (
              <CountUp to={agentUsd * ASSUMPTIONS.inrPerUsd} prefix="₹" decimals={2} />
            )}
          </p>
          <p className="m-sub">
            {agentUsd === null
              ? 'Needs at least 3 live voice calls.'
              : `$${agentUsd.toFixed(4)} average over ${o.voice.calls} live calls, estimated. At ₹${ASSUMPTIONS.inrPerUsd} per dollar (assumption).`}
          </p>
        </div>
        <div className="m-kpi">
          <h2>Caller rating</h2>
          <p className="m-num">
            {o.rating.avg === null ? (
              'no ratings'
            ) : (
              <CountUp to={o.rating.avg} decimals={1} suffix=" / 5" />
            )}
          </p>
          <p className="m-sub">
            {o.rating.avg === null
              ? 'Callers rate the call on the screen after it ends.'
              : `${o.rating.count} of ${o.rating.voiceCalls} live calls were rated. Testers of this demo, not real customers.`}
          </p>
        </div>
        <div className={`m-kpi ${e2e === null ? '' : speedOk ? 'good' : 'bad'}`}>
          <h2>Time to first word</h2>
          <p className="m-num">
            {e2e === null ? 'no data' : <CountUp to={e2e} decimals={1} suffix=" s" />}
          </p>
          <p className="m-sub">
            {e2e === null
              ? 'Measured on live voice calls only.'
              : `${speedOk ? 'Meets' : 'Misses'} the ${o.voice.e2eTarget.toFixed(1)} s target. Median over ${o.voice.turns} replies on live calls.`}{' '}
            <Link href="/dashboard/engineering" prefetch={false}>
              See which step is slow
            </Link>
          </p>
        </div>
      </section>

      <section aria-labelledby="h-feed">
        <h2 id="h-feed" className="m-h2">
          Latest calls
        </h2>
        <p className="m-lead-s">
          Every call lands here as it is logged. Make one on the{' '}
          <Link href="/" prefetch={false}>
            caller screen
          </Link>{' '}
          and watch it appear.
        </p>
        <LiveFeed initial={feed} />
      </section>

      <div className="m-two">
        <section aria-labelledby="h-intent">
          <h2 id="h-intent" className="m-h2">
            What callers ask for
          </h2>
          <p className="m-lead-s">
            Worked out from what the agent did on each call. Dark part: resolved without a person.
          </p>
          <ul className="m-bars">
            {o.intents.map((i, n) => (
              <li key={i.id} style={{ ['--i' as string]: n }}>
                <div className="m-bar-head">
                  <span>{i.label}</span>
                  <b>{i.calls}</b>
                </div>
                <div
                  className="m-bar"
                  style={{ width: `${Math.max(2, (i.calls / maxIntent) * 100)}%` }}
                  role="img"
                  aria-label={`${i.calls} calls, ${i.resolved} resolved without a person`}
                >
                  <i style={{ width: i.calls ? `${(i.resolved / i.calls) * 100}%` : 0 }} />
                </div>
                <small>
                  {i.hint} {i.calls ? `${i.resolved} of ${i.calls} resolved alone.` : ''}
                </small>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="h-queue">
          <h2 id="h-queue" className="m-h2">
            Waiting on a person {queueCount ? <span className="m-count">{queueCount}</span> : null}
          </h2>
          <p className="m-lead-s">
            This is the human step. The agent records requests and summaries; it never changes an
            account.
          </p>
          <h3 className="m-h3">Plan-change requests to approve</h3>
          {o.requests.length === 0 ? (
            <p className="m-empty">None waiting.</p>
          ) : (
            <ul className="m-q">
              {o.requests.slice(0, 3).map((r) => (
                <RequestRow
                  key={r.id}
                  id={r.id}
                  who={r.who}
                  from={r.from}
                  to={r.to}
                  simulated={r.simulated}
                />
              ))}
              {o.requests.length > 3 ? (
                <li className="m-more">
                  <details>
                    <summary>
                      Show {o.requests.length - 3} more
                      {o.requestsPending > o.requests.length
                        ? ` (${o.requestsPending - o.requests.length} older ones are not listed)`
                        : ''}
                    </summary>
                    <ul className="m-q">
                      {o.requests.slice(3).map((r) => (
                        <RequestRow
                          key={r.id}
                          id={r.id}
                          who={r.who}
                          from={r.from}
                          to={r.to}
                          simulated={r.simulated}
                        />
                      ))}
                    </ul>
                  </details>
                </li>
              ) : null}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="h-handoff">
        <h2 id="h-handoff" className="m-h2">
          Calls passed to a person
        </h2>
        <p className="m-lead-s">
          The caller gets this summary on screen. No one joins the call live.
        </p>
        {o.handoffList.length === 0 ? (
          <p className="m-empty">None yet.</p>
        ) : (
          <ul className="m-q m-ho-grid">
            {o.handoffList.slice(0, 6).map((h) => (
              <li key={h.id} className="m-q-item stack">
                <div className="m-q-meta">
                  <span className="m-pill dark">{REASONS[h.reason] ?? 'Handoff'}</span>
                  {h.simulated ? <span className="m-pill">simulated</span> : null}
                  <time>{when(h.at)}</time>
                  <Link href={`/dashboard/calls/${h.callId}`} prefetch={false}>
                    Open call {h.callId}
                  </Link>
                </div>
                <p className="m-summary">{h.summary}</p>
              </li>
            ))}
          </ul>
        )}
        {o.tickets.length ? (
          <p className="m-tickets">
            <b>
              {o.tickets.length} open outage {o.tickets.length === 1 ? 'ticket' : 'tickets'}:
            </b>{' '}
            {Object.entries(
              o.tickets.reduce<Record<string, number>>(
                (m, t) => ({ ...m, [t.area]: (m[t.area] ?? 0) + 1 }),
                {}
              )
            )
              .map(([a, n]) => `${a} ${n}`)
              .join(', ')}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="h-case">
        <h2 id="h-case" className="m-h2">
          What it would save
        </h2>
        <p className="m-lead-s">
          Move the three assumptions to see how the answer changes. Measured figures are labelled,
          and what is left out is listed.
        </p>
        <BusinessCase
          voiceCalls={o.voice.calls}
          voiceAvgCostUsd={o.voice.avgCostUsd}
          voiceAvgMinutes={o.voice.avgMinutes}
          simulatedAvgCostUsd={o.simulatedAvgCostUsd}
          containment={{ voice: o.containment.voice, simulated: o.containment.simulated }}
        />
      </section>

      <div className="m-two">
        <section aria-labelledby="h-days">
          <h2 id="h-days" className="m-h2">
            Calls by day
          </h2>
          <p className="m-lead-s">India time. Only days with calls are shown.</p>
          {o.days.length === 0 ? (
            <p className="m-empty">No calls yet.</p>
          ) : (
            <div className="m-days">
              {o.days.map((d, n) => {
                const total = d.resolved + d.handoff + d.other;
                return (
                  <div
                    key={d.day}
                    className="m-day"
                    style={{ ['--i' as string]: n }}
                    title={`${d.label}: ${d.resolved} resolved, ${d.handoff} passed on, ${d.other} dropped`}
                  >
                    <b>{total}</b>
                    <div className="m-col" style={{ height: `${(total / maxDay) * 150}px` }}>
                      <i className="o" style={{ flex: d.other }} />
                      <i className="h" style={{ flex: d.handoff }} />
                      <i className="r" style={{ flex: d.resolved }} />
                    </div>
                    <span>{d.label}</span>
                  </div>
                );
              })}
            </div>
          )}
          <p className="m-legend">
            <i className="r" /> resolved <i className="h" /> passed to a person <i className="o" />{' '}
            dropped
          </p>
        </section>

        <section aria-labelledby="h-areas">
          <h2 id="h-areas" className="m-h2">
            Network by area
          </h2>
          <p className="m-lead-s">The status the agent reads out to callers. Mock data.</p>
          <ul className="m-areas">
            {o.areas.map((a) => (
              <li key={a.name} className={a.status}>
                <b>{a.name}</b>
                <span className="m-status">
                  {a.status === 'outage' ? 'Outage' : a.status === 'degraded' ? 'Slow' : 'Normal'}
                </span>
                <small>
                  {a.message}
                  {a.eta ? ` Back ${a.eta}.` : ''}
                  {a.tickets ? ` ${a.tickets} open ${a.tickets === 1 ? 'ticket' : 'tickets'}.` : ''}
                </small>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="h-quality">
        <h2 id="h-quality" className="m-h2">
          Is it safe to put in front of callers?
        </h2>
        <p className="m-lead-s">
          {q.total
            ? `${q.passed} of ${q.total} automated checks pass. Each check is a scripted call with exact pass or fail rules, grouped by the rule it tests.`
            : 'No check results yet.'}{' '}
          <Link href="/dashboard/quality" prefetch={false}>
            Open every check
          </Link>
        </p>
        <ul className="m-rules">
          {q.rules.map((r) => (
            <li
              key={r.rule}
              className={r.total === 0 ? 'none' : r.passed === r.total ? 'ok' : 'warn'}
            >
              <b>{r.name}</b>
              <span>{r.total ? `${r.passed} of ${r.total} pass` : 'not tested'}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="m-foot">
        Updated {when(o.generatedAt)} India time
        {o.firstCallAt ? `. First logged call: ${when(o.firstCallAt)}` : ''}. Lumen Mobile is a
        made-up company with made-up customers. Costs are estimates from token and audio counts, not
        a bill.
      </p>
    </main>
  );
}
