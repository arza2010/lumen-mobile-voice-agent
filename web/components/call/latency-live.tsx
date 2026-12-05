import type { LatencyTurn } from './cards';

const sec = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)} s`);

// Live speed of each reply, drawn as it arrives. From the moment you stop talking to the first
// sound. The dashed line is the 1 second target.
export function LatencyLive({ turns }: { turns: LatencyTurn[] }) {
  if (turns.length === 0) {
    return (
      <p className="empty">
        On a voice call, a bar appears after each reply showing where the time went: waiting for you
        to finish, the model thinking, and the voice starting.
      </p>
    );
  }
  const shown = [...turns].sort((a, b) => b.n - a.n).slice(0, 6);
  const scale = Math.max(2, ...shown.map((t) => t.total ?? 0));
  return (
    <div className="lat">
      <ul className="lat-key">
        <li>
          <i className="k-wait" /> Waiting for you
        </li>
        <li>
          <i className="k-model" /> Model
        </li>
        <li>
          <i className="k-other" /> Tools
        </li>
        <li>
          <i className="k-voice" /> Voice
        </li>
      </ul>
      <ol className="lat-list">
        {shown.map((t) => (
          <li key={t.n}>
            <span className="lat-n">Reply {t.n}</span>
            <div className="lat-bar" role="img" aria-label={`Reply ${t.n}: ${sec(t.total)}`}>
              {(['wait', 'model', 'other', 'voice'] as const).map((k) =>
                t[k] ? (
                  <i key={k} className={`k-${k}`} style={{ width: `${(t[k]! / scale) * 100}%` }} />
                ) : null
              )}
              <span className="lat-goal" style={{ left: `${(1 / scale) * 100}%` }} />
            </div>
            <b className={t.total !== null && t.total <= 1 ? 'ok' : 'slow'}>{sec(t.total)}</b>
          </li>
        ))}
      </ol>
      <p className="lat-note">Target: under 1 s, the dashed line.</p>
    </div>
  );
}
