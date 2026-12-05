'use client';

import { useMemo, useState } from 'react';
import { ASSUMPTIONS } from '@/lib/assumptions';

const inr = (v: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(v);
const inr1 = (v: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);

const lakh = (v: number) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)} lakh` : inr(v));

const W = 440;
const H = 270;
const PAD = { l: 66, r: 16, t: 30, b: 42 };

// Monthly cost against how many calls the agent resolves alone. The flat line is "everyone talks
// to a person". The sloping line is "agent answers first". Where they cross, the agent pays for
// itself. The marker follows the slider, so you can see the saving change as you move it.
function BreakEvenChart({
  calls,
  human,
  agent,
  c,
}: {
  calls: number;
  human: number;
  agent: number;
  c: number;
}) {
  const without = calls * human;
  const withAt = (x: number) => calls * agent + calls * (1 - x) * human;
  const yMax = Math.max(without, withAt(0)) * 1.08;
  const pw = W - PAD.l - PAD.r;
  const ph = H - PAD.t - PAD.b;
  const X = (x: number) => PAD.l + x * pw;
  const Y = (v: number) => PAD.t + ph - (v / yMax) * ph;
  const xb = human > 0 ? agent / human : 1;
  const hasCross = xb > 0 && xb < 1;
  const saving = without - withAt(c);
  const nearRight = c > 0.62;

  const wedge = hasCross
    ? `${X(xb)},${Y(without)} ${X(1)},${Y(without)} ${X(1)},${Y(withAt(1))}`
    : '';

  return (
    <figure className="m-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Monthly cost against the share of calls the agent resolves alone. With people only it costs ${lakh(without)}. With the agent first it costs ${lakh(withAt(c))} at ${Math.round(c * 100)} percent resolved. It pays for itself above ${(xb * 100).toFixed(1)} percent.`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line className="m-grid" x1={X(t)} x2={X(t)} y1={PAD.t} y2={PAD.t + ph} />
            <text className="m-axtick" x={X(t)} y={H - 18} textAnchor="middle">
              {Math.round(t * 100)}%
            </text>
          </g>
        ))}
        <text className="m-axis" x={PAD.l + pw / 2} y={H - 2} textAnchor="middle">
          Share of calls the agent resolves alone
        </text>
        <text className="m-axtick" x={PAD.l - 8} y={Y(0) + 4} textAnchor="end">
          ₹0
        </text>
        <text className="m-axtick" x={PAD.l - 8} y={Y(without) + 4} textAnchor="end">
          {lakh(without)}
        </text>
        {wedge ? <polygon className="m-wedge" points={wedge} /> : null}
        <line className="m-line-person" x1={X(0)} x2={X(1)} y1={Y(without)} y2={Y(without)} />
        <line className="m-line-agent" x1={X(0)} y1={Y(withAt(0))} x2={X(1)} y2={Y(withAt(1))} />
        {hasCross ? <circle className="m-dot-be" cx={X(xb)} cy={Y(without)} r="6" /> : null}
        <g className="m-here" style={{ transform: `translate(${X(c)}px, 0px)` }}>
          <line x1="0" x2="0" y1={PAD.t} y2={PAD.t + ph} />
          <g style={{ transform: `translate(0px, ${Y(withAt(c))}px)` }} className="m-here-dot">
            <circle r="8" />
          </g>
          <text
            className="m-here-lab"
            x={nearRight ? -10 : 10}
            y={PAD.t + 14}
            textAnchor={nearRight ? 'end' : 'start'}
          >
            {Math.round(c * 100)}% resolved: {saving >= 0 ? 'saves' : 'costs'}{' '}
            {lakh(Math.abs(saving))}
          </text>
        </g>
      </svg>
      <figcaption className="m-key">
        <span>
          <i className="k-person" /> Everyone talks to a person
        </span>
        <span>
          <i className="k-agent" /> Agent answers first
        </span>
        {hasCross ? (
          <span>
            <i className="k-be" /> Pays for itself above {(xb * 100).toFixed(1)}%
          </span>
        ) : null}
        <span>
          <i className="k-save" /> What it saves
        </span>
      </figcaption>
    </figure>
  );
}

type Props = {
  voiceCalls: number;
  voiceAvgCostUsd: number | null;
  voiceAvgMinutes: number | null;
  simulatedAvgCostUsd: number | null;
  containment: { voice: number | null; simulated: number | null };
};

// The business case. Two things are measured from logged calls (what the agent costs per call, and
// how many calls it resolves without a person). Three are assumptions, marked as such and editable.
export function BusinessCase({
  voiceCalls,
  voiceAvgCostUsd,
  voiceAvgMinutes,
  simulatedAvgCostUsd,
  containment,
}: Props) {
  const [calls, setCalls] = useState<number>(ASSUMPTIONS.monthlyCalls);
  const [human, setHuman] = useState<number>(ASSUMPTIONS.humanCostInrPerCall);
  const [fx, setFx] = useState<number>(ASSUMPTIONS.inrPerUsd);
  const [source, setSource] = useState<'simulated' | 'voice' | 'custom'>(
    containment.simulated !== null ? 'simulated' : containment.voice !== null ? 'voice' : 'custom'
  );
  const [custom, setCustom] = useState(70);

  const enoughVoice = voiceCalls >= 3 && voiceAvgCostUsd !== null;
  const agentUsd = enoughVoice ? voiceAvgCostUsd : simulatedAvgCostUsd;
  const c =
    source === 'custom'
      ? custom / 100
      : ((source === 'voice' ? containment.voice : containment.simulated) ?? custom / 100);

  const r = useMemo(() => {
    if (agentUsd === null) return null;
    const agent = agentUsd * fx;
    const without = calls * human;
    const withAgent = calls * agent + calls * (1 - c) * human;
    return { agent, without, withAgent, saving: without - withAgent, breakEven: agent / human };
  }, [agentUsd, fx, calls, human, c]);

  return (
    <div className="m-case">
      <div className="m-case-inputs">
        <fieldset>
          <legend>Assumptions you can change</legend>
          <label>
            <span>
              Calls the support line gets each month <em className="m-assume">assumption</em>
            </span>
            <input
              type="number"
              min={100}
              max={1000000}
              step={500}
              value={calls}
              onChange={(e) => setCalls(Math.max(0, Number(e.target.value)))}
            />
          </label>
          <label>
            <span>
              Cost of one call handled by a person (₹) <em className="m-assume">assumption</em>
            </span>
            <input
              type="number"
              min={1}
              max={1000}
              step={5}
              value={human}
              onChange={(e) => setHuman(Math.max(1, Number(e.target.value)))}
            />
          </label>
          <label>
            <span>
              Rupees per US dollar <em className="m-assume">assumption</em>
            </span>
            <input
              type="number"
              min={50}
              max={150}
              step={1}
              value={fx}
              onChange={(e) => setFx(Math.max(1, Number(e.target.value)))}
            />
          </label>
        </fieldset>
        <fieldset>
          <legend>Share of calls the agent resolves alone</legend>
          <div className="m-radio">
            {(
              [
                ['simulated', 'Simulated calls', containment.simulated],
                ['voice', 'Live voice calls', containment.voice],
              ] as const
            ).map(([id, label, v]) => (
              <label key={id} className={source === id ? 'on' : ''}>
                <input
                  type="radio"
                  name="src"
                  checked={source === id}
                  disabled={v === null}
                  onChange={() => setSource(id)}
                />
                <span>{label}</span>
                <b>{v === null ? 'no data' : `${Math.round(v * 100)}%`}</b>
                <em className="m-measured">measured</em>
              </label>
            ))}
            <label className={source === 'custom' ? 'on' : ''}>
              <input
                type="radio"
                name="src"
                checked={source === 'custom'}
                onChange={() => setSource('custom')}
              />
              <span>My own figure</span>
              <b>{custom}%</b>
              <em className="m-assume">assumption</em>
            </label>
          </div>
        </fieldset>
      </div>

      <div className="m-case-out" aria-live="polite">
        {r === null ? (
          <p>No call costs are logged yet. Make a voice call first.</p>
        ) : (
          <>
            <p className="m-case-head">
              At {calls.toLocaleString('en-IN')} calls a month, with {Math.round(c * 100)}% resolved
              by the agent alone:
            </p>
            <p className={`m-case-big ${r.saving >= 0 ? '' : 'neg'}`}>
              {r.saving >= 0 ? inr(r.saving) : `−${inr(-r.saving)}`}
              <span> {r.saving >= 0 ? 'cheaper each month' : 'more expensive each month'}</span>
            </p>
            <label className="m-slider">
              <span>
                Drag to try a different share <b>{Math.round(c * 100)}%</b>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(c * 100)}
                onChange={(e) => {
                  setSource('custom');
                  setCustom(Number(e.target.value));
                }}
              />
            </label>
            <BreakEvenChart calls={calls} human={human} agent={r.agent} c={c} />
            <table className="m-math">
              <tbody>
                <tr>
                  <th>Everyone talks to a person</th>
                  <td>
                    {calls.toLocaleString('en-IN')} × {inr(human)}
                  </td>
                  <td>{inr(r.without)}</td>
                </tr>
                <tr>
                  <th>Agent answers first, a person takes the rest</th>
                  <td>
                    {calls.toLocaleString('en-IN')} × {inr1(r.agent)} +{' '}
                    {Math.round((1 - c) * calls).toLocaleString('en-IN')} × {inr(human)}
                  </td>
                  <td>{inr(r.withAgent)}</td>
                </tr>
              </tbody>
            </table>
            <p className="m-case-note">
              The agent pays for itself if it resolves more than{' '}
              <b>{(r.breakEven * 100).toFixed(1)}%</b> of calls without a person.
            </p>
          </>
        )}
        <ul className="m-case-src">
          <li>
            <em className="m-measured">measured</em> Agent cost per call:{' '}
            {agentUsd === null
              ? 'not logged yet'
              : `$${agentUsd.toFixed(4)} (${inr1(agentUsd * fx)})`}
            {enoughVoice
              ? `, average of ${voiceCalls} live voice calls of about ${voiceAvgMinutes?.toFixed(1) ?? '?'} minutes. Speech, voice and model; an estimate from token and audio counts.`
              : ', model cost only from simulated calls, because fewer than 3 live voice calls are logged. This understates the real cost.'}
          </li>
          <li>
            <em className="m-measured">measured</em> Resolved alone: counted from logged calls. The
            simulated mix was chosen by the builder, so that figure shows how the agent behaves, not
            what real callers would ask.
          </li>
          <li>
            <em className="m-assume">left out</em> Hosting, supervising staff, quality checks and
            phone lines. Web calls need no phone line; a real phone number would add cost.
          </li>
        </ul>
      </div>
    </div>
  );
}
