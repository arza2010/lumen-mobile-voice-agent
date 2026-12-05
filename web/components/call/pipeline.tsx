'use client';

import { useEffect, useRef, useState } from 'react';
import type { Card } from './cards';
import { Icon, type IconName } from './icons';
import type { VisualState } from './voice-visual';

type StageId = 'you' | 'stt' | 'model' | 'tools' | 'data' | 'voice';

const STAGES: { id: StageId; label: string; icon: IconName; what: string }[] = [
  { id: 'you', label: 'You', icon: 'user', what: 'You speak or type.' },
  { id: 'stt', label: 'Speech to text', icon: 'mic', what: 'Turns your voice into words.' },
  { id: 'model', label: 'Model', icon: 'dots', what: 'Decides what to do and say.' },
  {
    id: 'tools',
    label: 'Tools',
    icon: 'bolt',
    what: 'Lookup, plan change, outage, ticket, handoff.',
  },
  {
    id: 'data',
    label: 'Data',
    icon: 'db',
    what: 'Mock accounts and outages, and the logged requests, tickets and handoffs.',
  },
  { id: 'voice', label: 'Voice', icon: 'wave', what: 'Turns the reply into speech.' },
];

// What the strip says about a tool result. These are the cards the agent sends after each tool.
const TOOL_TEXT: Record<string, string> = {
  account: 'Looked up the account in the mock data.',
  notice: 'The lookup did not work. The agent says so and invents nothing.',
  plan_change: 'Recorded a plan-change request for a manager. Nothing is applied.',
  outage: 'Checked the outage list for the area.',
  ticket: 'Opened an outage ticket in the database.',
  handoff: 'Wrote a handoff summary for the team.',
};

const FLASH_MS = 1800;

interface PipelineProps {
  state: VisualState;
  cards: Card[];
  /** False when the caller is typing, so there is no speech to turn into text. */
  micOn: boolean;
}

// The path one reply takes, lit as it happens. Nothing here is a guess: the stage that is lit
// follows the agent's own state (listening, thinking, speaking), and Tools and Data light up when
// a tool result arrives on the screen. A stage fades out slowly so you can see where it just was.
export function Pipeline({ state, cards, micOn }: PipelineProps) {
  const [flash, setFlash] = useState<string | null>(null);
  const seen = useRef<number | null>(cards[0]?.id ?? null);
  const topId = cards[0]?.id ?? null;
  const topKind = cards[0]?.kind ?? null;

  useEffect(() => {
    if (topId === null || topId === seen.current) return;
    seen.current = topId;
    setFlash(topKind);
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [topId, topKind]);

  const on = new Set<StageId>();
  if (state === 'listening') {
    on.add('you');
    if (micOn) on.add('stt');
  }
  if (state === 'thinking') on.add('model');
  if (state === 'speaking') on.add('voice');
  if (flash) {
    on.add('tools');
    on.add('data');
  }

  let caption = 'Waiting for the call to connect.';
  if (state === 'listening')
    caption = micOn ? 'Listening. Your words become text.' : 'Waiting for your typed message.';
  if (state === 'thinking') caption = 'The model is working out what to do.';
  if (state === 'speaking') caption = 'The voice is speaking the reply.';
  if (state === 'handoff') caption = 'A summary went to the team. Nobody joins live.';
  if (flash) caption = TOOL_TEXT[flash] ?? 'A tool ran.';

  return (
    <section className="panel pipe-panel" aria-labelledby="pipe-h">
      <h2 id="pipe-h">Where your call is right now</h2>
      <ol className="pipe">
        {STAGES.map((s, i) => {
          const lit = on.has(s.id);
          const label = s.id === 'stt' && !micOn ? 'Typed text' : s.label;
          return (
            <li
              key={s.id}
              className={`pipe-node ${lit ? 'on' : ''}`}
              style={{ ['--i' as string]: i }}
              title={s.what}
              aria-current={lit ? 'step' : undefined}
            >
              <span className="pipe-dot">
                <Icon name={s.id === 'stt' && !micOn ? 'keys' : s.icon} />
              </span>
              <span className="pipe-label">{label}</span>
              {i < STAGES.length - 1 && <span className="pipe-link" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      <p className="pipe-cap">{caption}</p>
    </section>
  );
}
