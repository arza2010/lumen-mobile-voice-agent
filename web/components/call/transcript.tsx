'use client';

import { useEffect, useRef } from 'react';
import type { ReceivedMessage } from '@livekit/components-react';

// Live transcript. Spoken words and typed messages arrive in the same list.
export function Transcript({ messages }: { messages: ReceivedMessage[] }) {
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  return (
    <div
      className="transcript"
      role="log"
      aria-live="polite"
      aria-label="Call transcript"
      tabIndex={0}
    >
      {messages.length === 0 && (
        <p className="empty">The conversation shows up here, line by line.</p>
      )}
      {messages.map((m) => {
        const mine = Boolean(m.from?.isLocal);
        return (
          <div key={m.id} className={`line ${mine ? 'line-you' : 'line-agent'}`}>
            <span className="who">{mine ? 'You' : 'Lumen'}</span>
            <p>{m.message}</p>
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}
