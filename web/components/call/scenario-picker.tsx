import { SCENARIOS, type Scenario } from '@/lib/demo-callers';

// Optional: pick a situation to rehearse. Native radio buttons dressed as pills, so keyboard and
// screen readers work without extra code. The blurb is the tooltip and the screen-reader hint.
export function ScenarioPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="scn" disabled={disabled}>
      <legend className="sr-only">Pick a situation</legend>
      {SCENARIOS.map((s) => (
        <label key={s.id} className={`scn-card ${value === s.id ? 'on' : ''}`} title={s.blurb}>
          <input
            type="radio"
            name="scenario"
            value={s.id}
            checked={value === s.id}
            onChange={() => onChange(s.id)}
          />
          <span className="scn-title">{s.title}</span>
          <span className="sr-only">{s.blurb}</span>
        </label>
      ))}
    </fieldset>
  );
}

const spaced = (n: string) => n.split('').join(' ');

// Step 2: who you are and what to say. Stays on screen during the call as a reminder.
export function PersonaCard({ scenario, compact }: { scenario: Scenario; compact?: boolean }) {
  return (
    <div className={`persona ${compact ? 'persona-compact' : ''}`}>
      {scenario.who ? (
        <dl className="persona-id">
          <div>
            <dt>Your name</dt>
            <dd>{scenario.who.name}</dd>
          </div>
          <div>
            <dt>Account number</dt>
            <dd className="persona-num" aria-label={spaced(scenario.who.number)}>
              {scenario.who.number}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="persona-none">
          No account needed for this one. The agent will ask for an area.
        </p>
      )}
      <p className="persona-h">You could say</p>
      <ul className="persona-say">
        {scenario.say.map((line) => (
          <li key={line}>“{line}”</li>
        ))}
      </ul>
      {!compact && (
        <>
          <p className="persona-expect">
            <b>What should happen:</b> {scenario.result}
          </p>
          <ol
            className="persona-path"
            key={scenario.id}
            aria-label="The steps this call should take"
          >
            {scenario.path.map((step, i) => (
              <li key={step} style={{ ['--i' as string]: i }}>
                {step}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
