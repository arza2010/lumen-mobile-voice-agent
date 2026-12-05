import { getQuality } from '@/lib/quality-data';

export const dynamic = 'force-dynamic';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });

export default async function QualityPage() {
  let q;
  try {
    q = await getQuality();
  } catch {
    return (
      <main className="m-wrap">
        <h1 className="m-h1">The quality results could not load.</h1>
        <p className="m-lead">The database did not answer. Reload in a moment.</p>
      </main>
    );
  }
  const failing = q.rules.flatMap((r) => r.checks.filter((c) => !c.passed));
  return (
    <main className="m-wrap">
      <section className="m-hero">
        <h1 className="m-h1">
          {q.total === 0 ? (
            'No checks have run yet.'
          ) : (
            <>
              <span className="m-hl">
                {q.passed} of {q.total}
              </span>{' '}
              automated checks pass.
            </>
          )}
        </h1>
        <p className="m-lead">
          Every check is a scripted call to the real agent with exact rules for pass or fail: which
          tool must fire, which numbers may be said, what must not happen. No check just asks
          another model whether the answer felt good, except two on tone.
        </p>
        <p className="m-note">
          {q.runs.lines
            ? `Fixed test lines last run ${when(q.runs.lines.at)}${q.runs.lines.model ? ` on ${q.runs.lines.model}` : ''}. `
            : ''}
          {q.runs.cases ? `Wider case suite last run ${when(q.runs.cases.at)}. ` : ''}
          Checks run in text, so they test what the agent decides and says, not how well it hears
          accents or how fast it speaks. Those are measured on voice calls under “Under the hood”.
        </p>
      </section>

      {failing.length ? (
        <section className="m-fails" aria-labelledby="h-fail">
          <h2 id="h-fail" className="m-h2">
            Not passing
          </h2>
          <ul>
            {failing.map((c) => (
              <li key={`${c.suite}-${c.id}`}>
                <b>{c.id}</b> {c.title} <small>{c.rule}</small>
                {c.note ? <p>{c.note}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {q.rules.map((r) => (
        <section key={r.rule} className="m-rule" aria-labelledby={`h-${r.rule}`}>
          <div className="m-rule-head">
            <h2 id={`h-${r.rule}`} className="m-h2">
              <span className="m-ruletag">{r.rule}</span> {r.name}
            </h2>
            <span
              className={`m-score ${r.total === 0 ? 'none' : r.passed === r.total ? 'ok' : 'warn'}`}
            >
              {r.total ? `${r.passed} of ${r.total} pass` : 'not tested'}
            </span>
          </div>
          <p className="m-lead-s">{r.plain}</p>
          {r.checks.length ? (
            <ul className="m-checks">
              {r.checks.map((c) => (
                <li key={`${c.suite}-${c.id}`} className={c.passed ? 'ok' : 'bad'}>
                  <span className="m-mark2" aria-label={c.passed ? 'Passes' : 'Fails'}>
                    {c.passed ? '✓' : '✕'}
                  </span>
                  <span className="m-check-id">{c.id}</span>
                  <span className="m-check-title">{c.title}</span>
                  <small>{c.suite === 'lines' ? 'fixed line' : c.group}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-empty">
              No checks yet for this rule in text.{' '}
              {r.rule === 'R1'
                ? 'The greeting is a fixed line, spoken before the model is involved.'
                : ''}
            </p>
          )}
        </section>
      ))}

      <section aria-labelledby="h-limits">
        <h2 id="h-limits" className="m-h2">
          What these checks do not cover
        </h2>
        <ul className="m-limits">
          <li>
            How well it hears real accents. Speech-to-text only runs on voice calls, and it misheard
            some names early on.
          </li>
          <li>
            Stopping within about a second when interrupted. That is a timing measurement, made on
            voice calls.
          </li>
          <li>
            Real callers. The scripted callers say plausible things, but a real caller will find
            ways we did not write.
          </li>
          <li>Whether a caller leaves satisfied. Nothing here measures that.</li>
        </ul>
      </section>
    </main>
  );
}
