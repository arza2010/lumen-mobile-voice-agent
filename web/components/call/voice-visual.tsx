'use client';

import { useEffect, useState } from 'react';
import {
  type TrackReferenceOrPlaceholder,
  useMultibandTrackVolume,
} from '@livekit/components-react';
import { Icon, type IconName } from './icons';

// What the dial shows. "offline" is before the call and after it.
export type VisualState =
  | 'offline'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'handoff';

const TICKS = 48;
const BANDS = TICKS / 2; // mirrored left and right, so the dial looks balanced
const R_INNER = 92;
const MIN_LEN = 6;
const MAX_LEN = 50;
const CENTER = 160;

const CENTER_ICON: Record<VisualState, IconName> = {
  offline: 'phone',
  connecting: 'signal',
  listening: 'mic',
  thinking: 'dots',
  speaking: 'wave',
  handoff: 'doc',
};

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

interface VoiceVisualProps {
  state: VisualState;
  /** The track whose loudness drives the ticks: the caller's mic while listening, the agent's voice while speaking. */
  track?: TrackReferenceOrPlaceholder;
}

// A dial of 48 ticks. The ticks follow the audio level in "listening" and "speaking", sweep in
// "thinking", sit still and red in "handoff". With reduced motion on, nothing moves: each state
// is a fixed pattern, so the state is still readable from shape and colour.
export function VoiceVisual({ state, track }: VoiceVisualProps) {
  const reduced = usePrefersReducedMotion();
  const live = (state === 'listening' || state === 'speaking') && !reduced;
  const bands = useMultibandTrackVolume(live ? track : undefined, {
    bands: BANDS,
    loPass: 100,
    hiPass: 200,
  });

  const lengths = Array.from({ length: TICKS }, (_, i) => {
    const j = i < BANDS ? i : TICKS - 1 - i;
    if (state === 'handoff') return 18;
    if (state === 'thinking') return MIN_LEN + (i % 6 === 0 ? 14 : 0);
    if (state === 'listening' || state === 'speaking') {
      if (reduced) return state === 'speaking' ? 26 : 14;
      const level = Math.min(1, (bands[j] ?? 0) * 1.7);
      return MIN_LEN + level * (MAX_LEN - MIN_LEN);
    }
    return MIN_LEN;
  });

  return (
    <div className={`dial dial-${state}`} role="img" aria-label={`Voice status: ${state}`}>
      <svg viewBox="0 0 320 320" aria-hidden="true" focusable="false">
        <g className="dial-ticks">
          {lengths.map((len, i) => {
            const angle = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
            const cos = Math.round(Math.cos(angle) * 1e4) / 1e4;
            const sin = Math.round(Math.sin(angle) * 1e4) / 1e4;
            return (
              <line
                key={i}
                x1={+(CENTER + cos * R_INNER).toFixed(2)}
                y1={+(CENTER + sin * R_INNER).toFixed(2)}
                x2={+(CENTER + cos * (R_INNER + len)).toFixed(2)}
                y2={+(CENTER + sin * (R_INNER + len)).toFixed(2)}
              />
            );
          })}
        </g>
        <circle className="dial-disc" cx={CENTER} cy={CENTER} r="74" />
      </svg>
      <span className="dial-icon">
        <Icon name={CENTER_ICON[state]} />
      </span>
    </div>
  );
}
