'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/call/icons';
import type { ReplayPlan, Stage } from '@/lib/replay';

const STAGES: { id: Stage; label: string; icon: IconName }[] = [
  { id: 'you', label: 'Caller', icon: 'user' },
  { id: 'stt', label: 'Speech to text', icon: 'mic' },
  { id: 'model', label: 'Model', icon: 'dots' },
  { id: 'tools', label: 'Tools', icon: 'bolt' },
  { id: 'data', label: 'Data', icon: 'db' },
  { id: 'voice', label: 'Voice', icon: 'wave' },
];
const SPEEDS = [1, 2, 4] as const;

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Plays a logged call back in order: the caller's words, the model thinking, each tool step, the
// voice. The strip shows which stage is working, as it did on the live call screen. The scrubber
// and the speed buttons are the viewer's; nothing plays until they press the button.
export function Replay({ plan }: { plan: ReplayPlan }) {
  const { segments, total } = plan;
  const starts = useMemo(() => {
    let a = 0;
    return segments.map((s) => {
      const at = a;
      a += s.ms;
      return at;
    });
  }, [segments]);

  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const tRef = useRef(0);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      tRef.current = Math.min(total, tRef.current + (now - last) * speed);
      last = now;
      setT(tRef.current);
      if (tRef.current >= total) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, total]);

  let current = -1;
  // Before play is pressed (t is 0) nothing has happened yet, even though step 1 starts at 0.
  if (t > 0) for (let i = 0; i < segments.length; i += 1) if (starts[i] <= t) current = i;
  const finished = t >= total && total > 0;
  const seg = current >= 0 && !finished ? segments[current] : null;
  const lit = new Set<Stage>(seg?.stages ?? []);

  const lines: { who: 'Caller' | 'Agent'; text: string }[] = [];
  segments.forEach((s, i) => {
    if (!s.text || i > current) return;
    if (s.kind === 'user') lines.push({ who: 'Caller', text: s.text });
    if (s.kind === 'say') {
      const done = i < current || finished;
      const p = Math.min(1, (t - starts[i]) / (s.ms * 0.85));
      lines.push({
        who: 'Agent',
        text: done ? s.text : s.text.slice(0, Math.max(1, Math.ceil(s.text.length * p))),
      });
    }
  });
  const steps = segments.filter((s, i) => s.kind === 'tool' && i <= current);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length, current]);

  if (segments.length === 0) return <p className="m-empty">Nothing was logged to replay.</p>;

  const press = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (tRef.current >= total) {
      tRef.current = 0;
      setT(0);
    }
    setPlaying(true);
  };

  let caption = 'Press play to watch this call run step by step.';
  if (seg) caption = seg.caption;
  if (finished) caption = 'The call is over.';
  if (!seg && !finished && t > 0) caption = 'Paused.';

  return (
    <div className="m-rp">
      <ol className="m-rp-strip">
        {STAGES.map((s, i) => (
          <li key={s.id} className={`m-rp-node ${lit.has(s.id) ? 'on' : ''}`}>
            <span className="m-rp-dot">
              <Icon name={s.icon} />
            </span>
            <span className="m-rp-label">{s.label}</span>
            {i < STAGES.length - 1 && <span className="m-rp-link" aria-hidden="true" />}
          </li>
        ))}
      </ol>
      <p className="m-rp-cap" role="status">
        {caption}
      </p>

      <div className="m-rp-controls">
        <button type="button" className="m-btn m-btn-yes m-rp-play" onClick={press}>
          {playing ? 'Pause' : finished ? 'Replay again' : t > 0 ? 'Resume' : 'Play replay'}
        </button>
        <div className="m-rp-speeds" role="group" aria-label="Playback speed">
          {SPEEDS.map((v) => (
            <button
              key={v}
              type="button"
              className="m-btn"
              aria-pressed={speed === v}
              onClick={() => setSpeed(v)}
            >
              {v}×
            </button>
          ))}
        </div>
        <label className="m-rp-scrub">
          <span className="m-sr">Position in the replay</span>
          <input
            type="range"
            min={0}
            max={total}
            step={50}
            value={t}
            onChange={(e) => {
              tRef.current = Number(e.target.value);
              setT(tRef.current);
              setPlaying(false);
            }}
          />
          <span className="m-rp-time">
            {clock(t)} / {clock(total)}
          </span>
        </label>
      </div>

      <div className="m-rp-body">
        <ol className="m-rp-lines" ref={listRef} aria-label="What was said so far">
          {lines.length === 0 ? <li className="m-rp-empty">Nothing said yet.</li> : null}
          {lines.map((l, i) => (
            <li key={i} className={l.who === 'Caller' ? 'you' : 'agent'}>
              <b>{l.who}</b>
              <p>{l.text}</p>
            </li>
          ))}
        </ol>
        <ul className="m-rp-steps" aria-label="Tool steps so far">
          {steps.length === 0 ? <li className="m-rp-empty">No tool steps yet.</li> : null}
          {steps.map((s, i) => (
            <li key={i}>{s.caption}</li>
          ))}
        </ul>
      </div>

      <p className="m-rp-note">
        {plan.placed
          ? 'Tool steps appear where they happened.'
          : 'This call was logged before turns had timestamps, so its tool steps are listed at the end.'}{' '}
        On voice calls the model and voice times are the measured ones. Tool steps took
        milliseconds, so they are stretched to be visible. Speaking and typing times are estimated
        from the length of the text.
      </p>
    </div>
  );
}
