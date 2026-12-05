import { DEMO_CALLERS, FAILURE_NUMBERS, THINGS_TO_SAY } from '@/lib/demo-callers';

// Everything here is mock data, safe to show in public.
export function DemoPanel() {
  return (
    <div className="demo">
      <p className="demo-lead">
        The agent asks for an 8-digit account number and the full name before it shares anything.
        Use one of these made-up callers.
      </p>
      <table className="demo-table">
        <caption className="sr-only">Mock callers</caption>
        <thead>
          <tr>
            <th scope="col">Account number</th>
            <th scope="col">Name</th>
          </tr>
        </thead>
        <tbody>
          {DEMO_CALLERS.map((c) => (
            <tr key={c.number}>
              <td>{c.number}</td>
              <td>
                {c.name}
                <span className="demo-note">{c.note}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="demo-h">To see a failure</h3>
      <p className="demo-lead">Give any name with one of these numbers.</p>
      <ul className="demo-list">
        {FAILURE_NUMBERS.map((f) => (
          <li key={f.number}>
            <b>{f.number}</b> {f.effect}
          </li>
        ))}
      </ul>

      <h3 className="demo-h">Things to say</h3>
      <ul className="demo-list">
        {THINGS_TO_SAY.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
