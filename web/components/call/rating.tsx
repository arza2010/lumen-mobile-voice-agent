'use client';

import { useState } from 'react';

const WORDS = ['Poor', 'Not great', 'Okay', 'Good', 'Great'];

// "How was this call?" Shown on the after-call screen. One tap saves a 1 to 5 score on the call,
// which the manager sees on the overview and on the call page. The caller can change it.
export function Rating({ callId }: { callId: number }) {
  const [value, setValue] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rate = async (n: number) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/calls/${callId}/rating`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rating: n }),
      });
      if (!res.ok) throw new Error();
      setValue(n);
    } catch {
      setError('Your rating could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rate">
      <h2 id="rate-h">How was this call?</h2>
      <div className="rate-row" role="group" aria-labelledby="rate-h">
        {WORDS.map((word, i) => (
          <button
            key={word}
            type="button"
            className="rate-btn"
            aria-pressed={value === i + 1}
            disabled={busy}
            onClick={() => rate(i + 1)}
          >
            <b>{i + 1}</b>
            <span>{word}</span>
          </button>
        ))}
      </div>
      <p className="fine" role="status">
        {error ??
          (value === null
            ? 'Optional. Your rating goes to the manager dashboard. This is a demo, so it is only for testing.'
            : `Thanks. You gave it ${value} out of 5. Tap another number to change it.`)}
      </p>
    </div>
  );
}
