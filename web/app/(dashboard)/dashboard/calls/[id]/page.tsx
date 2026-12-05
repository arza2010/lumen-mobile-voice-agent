import Link from 'next/link';
import { notFound } from 'next/navigation';
import { type Exchange, getCallDetail } from '@/lib/call-data';
import { buildReplay } from '@/lib/replay';
import { AutoRefresh } from './auto-refresh';
import { Replay } from './replay';

export const dynamic = 'force-dynamic';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
const sec = (v: number | null) =>
  v === null ? '—' : v < 0.1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`;
const CHANNEL = {
  voice: 'Live voice call',
  simulated: 'Simulated call (scripted caller, text)',
  text: 'Automated test (text)',
} as const;
const OUTCOME: Record<string, string> = {
  resolved: 'Resolved without a person',
  handoff: 'Passed to a person',
  abandoned: 'Caller left mid-request',
};
const TOOL: Record<string, string> = {
  lookup_account: 'Looked up the account',
  propose_plan_change: 'Proposed a plan change',
  confirm_plan_change: 'Recorded the answer on a plan change',
  check_outage: 'Checked for an outage',
  open_ticket: 'Opened an outage ticket',
  create_handoff: 'Passed to a person',
};

const STEPS: { key: 'wait' | 'model' | 'voice' | 'other'; label: string; hint: string }[] = [
  {
    key: 'wait',
    label: 'Waiting for the caller to finish',
    hint: 'The agent pauses to be sure the caller has stopped.',
  },
  { key: 'model', label: 'Model thinks', hint: 'Until the model’s first word.' },
  {
    key: 'other',
    label: 'Tools and second model step',
    hint: 'Looking up data, then deciding what to say.',
  },
  { key: 'voice', label: 'Voice starts', hint: 'Until the first sound.' },
];

function Waterfall({ x, scale }: { x: Exchange; scale: number }) {
  return (
    <div className="m-wf" role="img" aria-label={`Reply ${x.n}: ${sec(x.total)} in total`}>
      {STEPS.map((s) => {
        const v = x[s.key];
        return v ? (
          <i
            key={s.key}
            className={`s-${s.key}`}
            style={{ width: `${(v / scale) * 100}%` }}
            title={`${s.label}: ${sec(v)}`}
          />
        ) : null;
      })}
      <span
        className="m-wf-goal"
        style={{ left: `${(1 / scale) * 100}%` }}
        title="1 second target"
      />
    </div>
  );
}

export default async function CallPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let c;
  try {
    c = await getCallDetail(Number(id));
  } catch {
    return (
      <main className="m-wrap">
        <h1 className="m-h1">This call could not load.</h1>
        <p className="m-lead">The database did not answer. Reload in a moment.</p>
      </main>
    );
  }
  if (!c) notFound();
  const scale = Math.max(1.5, ...c.exchanges.map((x) => x.total ?? 0));
  const med = c.exchanges.length
    ? [...c.exchanges.map((x) => x.total ?? 0)].sort((a, b) => a - b)[
        Math.floor(c.exchanges.length / 2)
      ]
    : null;

  return (
    <main className="m-wrap">
      {c.outcome === null && Date.now() - new Date(c.startedAt).getTime() < 10 * 60_000 ? (
        <AutoRefresh />
      ) : null}
      <p className="m-back">
        <Link href="/dashboard" prefetch={false}>
          Back to overview
        </Link>
      </p>
      <section className="m-hero">
        <h1 className="m-h1">
          Call {c.id}: {c.who ?? 'caller not verified'}
        </h1>
        <p className="m-lead">
          {c.outcome ? OUTCOME[c.outcome] : 'In progress'}. {CHANNEL[c.channel]}
          {c.scenario ? `, scenario “${c.scenario}”` : ''}
          {c.sample ? ', sample row' : ''}. Started {when(c.startedAt)} India time.
        </p>
      </section>

      <section aria-labelledby="h-replay">
        <h2 id="h-replay" className="m-h2">
          Replay this call
        </h2>
        <Replay plan={buildReplay(c)} />
      </section>

      <div className="m-two">
        <section aria-labelledby="h-tr">
          <h2 id="h-tr" className="m-h2">
            What was said
          </h2>
          <ol className="m-tr">
            {c.transcript.map((t, i) => (
              <li key={i} className={t.role}>
                <b>{t.role === 'user' ? 'Caller' : 'Agent'}</b>
                <p>{t.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="h-did">
          <h2 id="h-did" className="m-h2">
            What the agent did
          </h2>
          {c.tools.length === 0 ? (
            <p className="m-empty">It used no tools on this call.</p>
          ) : (
            <ul className="m-did">
              {c.tools.map((t, i) => (
                <li key={i} className={t.ok ? '' : 'bad'}>
                  <b>{TOOL[t.name] ?? t.name}</b>{' '}
                  <span>{t.ok ? 'worked' : `failed: ${t.status.replace(/_/g, ' ')}`}</span>
                  <small>
                    {t.ms < 1000 ? `${Math.round(t.ms)} ms` : `${(t.ms / 1000).toFixed(1)} s`}
                  </small>
                </li>
              ))}
            </ul>
          )}
          {c.handoff ? (
            <>
              <h3 className="m-h3">Summary passed to a person</h3>
              <p className="m-summary">{c.handoff.summary}</p>
            </>
          ) : null}
          {c.requests.map((r) => (
            <p key={r.id} className="m-line">
              Plan-change request PC-{String(r.id).padStart(5, '0')} to {r.to}: {r.status}.
            </p>
          ))}
          {c.tickets.map((t) => (
            <p key={t.id} className="m-line">
              Outage ticket T-{String(t.id).padStart(5, '0')} for {t.area}.
            </p>
          ))}
          <h3 className="m-h3">Caller rating</h3>
          <p className="m-line">
            {c.rating === null
              ? c.channel === 'voice'
                ? 'The caller did not rate this call.'
                : 'Only live voice calls are rated.'
              : `The caller rated this call ${c.rating} out of 5.`}
          </p>
          <h3 className="m-h3">What it cost</h3>
          <p className="m-line">
            {c.costUsd === null ? 'Not logged yet.' : `About $${c.costUsd.toFixed(4)} (estimate).`}{' '}
            {c.tokensIn !== null
              ? `${c.tokensIn.toLocaleString('en-IN')} tokens in, ${c.tokensOut?.toLocaleString('en-IN')} out`
              : ''}
            {c.channel === 'voice' && c.ttsChars
              ? `, ${c.ttsChars} voice characters, ${c.sttSeconds?.toFixed(0)} s of speech`
              : ''}
            {c.channel !== 'voice'
              ? '. Text calls use no speech, so this is the model cost only.'
              : '.'}
          </p>
        </section>
      </div>

      <section aria-labelledby="h-wf">
        <h2 id="h-wf" className="m-h2">
          How long each reply took
        </h2>
        {c.exchanges.length === 0 ? (
          <p className="m-empty">
            Speed is measured only on live voice calls. This call has no timing.
          </p>
        ) : (
          <>
            <p className="m-lead-s">
              From the moment the caller stops talking to the first sound of the reply. Median{' '}
              {sec(med)}; the target is 1 second (the line).
            </p>
            <ul className="m-legend2">
              {STEPS.map((s) => (
                <li key={s.key}>
                  <i className={`s-${s.key}`} /> {s.label}
                </li>
              ))}
            </ul>
            <ol className="m-wf-list">
              {c.exchanges.map((x) => (
                <li key={x.n}>
                  <div className="m-wf-head">
                    <span>
                      Reply {x.n}
                      {x.said ? (
                        <>
                          : “{x.said.slice(0, 70)}
                          {x.said.length > 70 ? '…' : ''}”
                        </>
                      ) : null}
                    </span>
                    <b className={(x.total ?? 0) <= c.targets.e2e ? 'ok' : 'bad'}>{sec(x.total)}</b>
                  </div>
                  <Waterfall x={x} scale={scale} />
                  <small>
                    wait {sec(x.wait)} · model {sec(x.model)}
                    {x.other ? ` · tools and second step ${sec(x.other)}` : ''} · voice{' '}
                    {sec(x.voice)} · speech-to-text ready after {sec(x.stt)}
                  </small>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </main>
  );
}
