'use client';

import { useCallback, useEffect, useReducer } from 'react';
import type { Room } from 'livekit-client';

// The agent sends one card per tool result on this text-stream topic (agent/src/cards.py).
// Two more kinds are bookkeeping, not cards: 'call' says which call this is, 'latency' carries one
// reply's timing for the live waterfall.
export const CARD_TOPIC = 'lumen.card';

export type CardData =
  | {
      kind: 'account';
      name: string;
      account: string;
      plan: string;
      renewal_date: string;
      bill_this_month: number;
      bill_last_month: number;
      currency: string;
    }
  | { kind: 'notice'; title: string; text: string }
  | {
      kind: 'plan_change';
      step: 'confirm' | 'requested' | 'cancelled';
      from_plan?: string;
      to_plan?: string;
      price?: number;
      currency?: string;
      request_id?: string | number;
    }
  | {
      kind: 'outage';
      area: string;
      area_status: 'normal' | 'degraded' | 'outage';
      message: string;
      eta: string | null;
    }
  | { kind: 'ticket'; ticket_id: string | number; area: string }
  | { kind: 'handoff'; handoff_id: string | number; summary: string };

export type Card = CardData & { id: number };

export type LatencyTurn = {
  n: number;
  wait: number | null;
  model: number | null;
  voice: number | null;
  other: number | null;
  total: number | null;
};

type Incoming = CardData | { kind: 'call'; call_id: number } | ({ kind: 'latency' } & LatencyTurn);

const KINDS = [
  'account',
  'notice',
  'plan_change',
  'outage',
  'ticket',
  'handoff',
  'call',
  'latency',
];

// The payload comes over the network, so check its shape before drawing it. React escapes text,
// so a card can never inject markup.
function parseCard(text: string): Incoming | null {
  try {
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== 'object') return null;
    const kind = (data as { kind?: unknown }).kind;
    if (typeof kind !== 'string' || !KINDS.includes(kind)) return null;
    if (kind === 'call' && !Number.isInteger((data as { call_id?: unknown }).call_id)) return null;
    return data as Incoming;
  } catch {
    return null;
  }
}

type State = { cards: Card[]; callId: number | null; turns: LatencyTurn[] };
type Action = { type: 'add'; card: Incoming } | { type: 'clear' };

let nextId = 1;
const EMPTY: State = { cards: [], callId: null, turns: [] };

// Newest card on top. Some kinds replace the earlier one so the screen shows the current state,
// not a history: one account, one plan change, one notice, one handoff, one outage per area.
function reducer(state: State, action: Action): State {
  if (action.type === 'clear') return EMPTY;
  const incoming = action.card;
  if (incoming.kind === 'call') return { ...state, callId: incoming.call_id };
  if (incoming.kind === 'latency') {
    const turn: LatencyTurn = {
      n: incoming.n,
      wait: incoming.wait,
      model: incoming.model,
      voice: incoming.voice,
      other: incoming.other,
      total: incoming.total,
    };
    return { ...state, turns: [...state.turns.filter((t) => t.n !== turn.n), turn] };
  }
  const cards = state.cards;
  let kept = cards;
  if (incoming.kind === 'account') {
    kept = cards.filter((c) => c.kind !== 'account' && c.kind !== 'notice');
  } else if (
    incoming.kind === 'plan_change' ||
    incoming.kind === 'notice' ||
    incoming.kind === 'handoff'
  ) {
    kept = cards.filter((c) => c.kind !== incoming.kind);
  } else if (incoming.kind === 'outage') {
    kept = cards.filter((c) => !(c.kind === 'outage' && c.area === incoming.area));
  }
  return { ...state, cards: [{ ...incoming, id: nextId++ }, ...kept] };
}

export function useCards(room: Room) {
  const [state, dispatch] = useReducer(reducer, EMPTY);

  useEffect(() => {
    room.registerTextStreamHandler(CARD_TOPIC, async (reader) => {
      const card = parseCard(await reader.readAll());
      if (card) dispatch({ type: 'add', card });
    });
    return () => room.unregisterTextStreamHandler(CARD_TOPIC);
  }, [room]);

  const clear = useCallback(() => dispatch({ type: 'clear' }), []);
  return { cards: state.cards, callId: state.callId, turns: state.turns, clear };
}
