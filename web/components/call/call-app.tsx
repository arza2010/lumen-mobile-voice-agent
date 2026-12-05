'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { RoomEvent, TokenSource } from 'livekit-client';
import {
  type ReceivedMessage,
  useAgent,
  useLocalParticipant,
  useSession,
  useSessionContext,
  useSessionMessages,
} from '@livekit/components-react';
import { AgentSessionProvider } from '@/components/agents-ui/agent-session-provider';
import { SCENARIOS } from '@/lib/demo-callers';
import { CardStack } from './call-cards';
import { useCards } from './cards';
import { DemoPanel } from './demo-panel';
import { Icon } from './icons';
import { LatencyLive } from './latency-live';
import { Pipeline } from './pipeline';
import { Rating } from './rating';
import { RequestStatus } from './request-status';
import { PersonaCard, ScenarioPicker } from './scenario-picker';
import { Transcript } from './transcript';
import { type VisualState, VoiceVisual } from './voice-visual';

// Keep in step with MAX_CALL_SECONDS in agent/src/worker.py (default 300).
const CALL_LIMIT_MINUTES = 5;

const LABELS: Record<VisualState, string> = {
  offline: 'Ready when you are',
  connecting: 'Connecting',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  handoff: 'Summary sent to the team',
};

// start() rejects with the browser's own wording when the microphone is blocked ("Permission
// denied"), which means nothing to a caller. Say what to do. Anything else, such as the cap
// message from the token route, is already written for the caller and is shown as it is.
function startErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : '';
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || /permission|denied|not allowed/i.test(message)) {
    return 'The browser blocked the microphone. Allow it in the address bar and press Start call again, or choose to type instead.';
  }
  if (name === 'NotFoundError' || /requested device not found/i.test(message)) {
    return 'No microphone was found. You can still talk to the agent by typing.';
  }
  return message || 'The call could not start. Try again.';
}

function useCallTimer(running: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function CallScreen({ arm }: { arm: (open: boolean) => void }) {
  const session = useSessionContext();
  const { isConnected, connectionState, start, end, room, local } = session;
  const connecting = connectionState === 'connecting';
  const agent = useAgent();
  const { messages, send, isSending } = useSessionMessages();
  const { cards, callId, turns, clear } = useCards(room);
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();

  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [ended, setEnded] = useState(false);
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  // False until the caller chooses a situation. Starting a call never needs a choice.
  const [picked, setPicked] = useState(false);
  const scenario = SCENARIOS.find((x) => x.id === scenarioId) ?? SCENARIOS[0];
  const [kept, setKept] = useState<ReceivedMessage[]>([]);
  const timer = useCallTimer(isConnected);

  // The session may clear its messages when the call ends. Keep the last list so the caller can
  // still read the transcript afterwards.
  useEffect(() => {
    if (isConnected) setKept(messages);
  }, [messages, isConnected]);
  const shown = isConnected ? messages : kept;

  useEffect(() => {
    const onDeviceError = () =>
      setError(
        'The browser blocked the microphone. Allow it in the address bar, or type your messages instead.'
      );
    room.on(RoomEvent.MediaDevicesError, onDeviceError);
    return () => {
      room.off(RoomEvent.MediaDevicesError, onDeviceError);
    };
  }, [room]);

  const agentFailed = isConnected && agent.state === 'failed';
  useEffect(() => {
    if (agentFailed) setError('The agent did not join the call. Try again in a moment.');
  }, [agentFailed]);

  const handoff = cards.some((c) => c.kind === 'handoff');

  let visual: VisualState = 'offline';
  if (connecting) visual = 'connecting';
  if (isConnected) {
    visual = 'connecting';
    if (agent.state === 'listening' || agent.state === 'idle') visual = 'listening';
    if (agent.state === 'thinking') visual = 'thinking';
    if (agent.state === 'speaking') visual = 'speaking';
    if (handoff && agent.state !== 'speaking') visual = 'handoff';
  }

  const track =
    visual === 'speaking' && agent.state === 'speaking'
      ? agent.microphoneTrack
      : visual === 'listening'
        ? local?.microphoneTrack
        : undefined;

  const onStart = async (withMic: boolean) => {
    setError(null);
    setEnded(false);
    setKept([]);
    clear();
    setTyping(!withMic);
    // The token route only answers while a call is being started (see CallApp).
    arm(true);
    try {
      await start({
        tracks: { microphone: { enabled: withMic, publishOptions: { preConnectBuffer: true } } },
      });
    } catch (err) {
      setError(startErrorMessage(err));
    } finally {
      arm(false);
    }
  };

  const onEnd = async () => {
    setTyping(false);
    setEnded(true);
    await end();
  };

  // The agent can also end the call itself (the demo time limit), so catch that too.
  useEffect(() => {
    const onDisconnected = () => setEnded(true);
    room.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      room.off(RoomEvent.Disconnected, onDisconnected);
    };
  }, [room]);

  const onToggleMic = async () => {
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch {
      setError(
        'The browser blocked the microphone. Allow it in the address bar, or type your messages instead.'
      );
    }
  };

  const onSend = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || isSending) return;
    setDraft('');
    try {
      await send(text);
    } catch {
      setError('That message could not be sent.');
    }
  };

  const stateLabel =
    visual === 'listening' && !isMicrophoneEnabled
      ? 'Your mic is off'
      : visual === 'offline' && ended
        ? 'Call ended'
        : LABELS[visual];

  const phase: 'intro' | 'live' | 'after' =
    isConnected || connecting ? 'live' : ended ? 'after' : 'intro';

  const startButtons = (
    <div className="controls">
      <button
        type="button"
        className="btn btn-go"
        onClick={() => onStart(true)}
        disabled={connecting}
      >
        <Icon name="phone" />
        {connecting ? 'Connecting' : ended ? 'Call again' : 'Start call'}
      </button>
      <button
        type="button"
        className="btn btn-quiet"
        onClick={() => onStart(false)}
        disabled={connecting}
      >
        <Icon name="chat" />
        No microphone? Type instead
      </button>
    </div>
  );

  const errorBox = error && (
    <p className="error" role="alert">
      <Icon name="alert" />
      {error}
    </p>
  );

  return (
    <div className="caller">
      <header className="top">
        <b>Lumen Mobile</b>
        <span className="top-sub">support line</span>
        <a className="top-link" href="/dashboard">
          Manager dashboard
        </a>
      </header>

      {phase === 'intro' && (
        <main className="dialer">
          <section className="dialer-hero" aria-labelledby="dial-h">
            <VoiceVisual state={connecting ? 'connecting' : 'offline'} />
            <h1 id="dial-h">Call Lumen Mobile support</h1>
            <p className="dialer-lead">
              Press the button and start talking. It is a made-up telecom, so nothing here is a real
              customer.
            </p>
            {errorBox}
            {startButtons}
            <p className="fine">
              Calls end by themselves after {CALL_LIMIT_MINUTES} minutes and are logged for the
              manager dashboard: the words, the timings and the cost.
            </p>
          </section>

          <section className="panel dialer-who" aria-labelledby="who-h">
            <h2 id="who-h">{picked ? 'For this call you are' : 'You are calling as'}</h2>
            <PersonaCard scenario={scenario} compact={!picked} />
            {!picked && (
              <p className="fine">
                The agent will ask for your name and account number first. Read them out.
              </p>
            )}
          </section>

          <section className="dialer-try" aria-labelledby="try-h">
            <h2 id="try-h">Want a specific call to try?</h2>
            <ScenarioPicker
              value={picked ? scenarioId : ''}
              onChange={(id) => {
                setScenarioId(id);
                setPicked(true);
              }}
            />
          </section>

          <details className="more">
            <summary>All made-up accounts and ways to make it fail</summary>
            <DemoPanel />
          </details>
        </main>
      )}

      {phase !== 'intro' && (
        <main className="grid">
          {phase === 'live' && (
            <Pipeline state={visual} cards={cards} micOn={isMicrophoneEnabled} />
          )}
          <div className="col">
            {phase === 'after' && (
              <section className="panel after" aria-labelledby="after-h">
                <h2 id="after-h">Call ended</h2>
                <p>
                  {cards.some((c) => c.kind === 'handoff')
                    ? 'The agent passed a summary to the team.'
                    : cards.some((c) => c.kind === 'plan_change' && c.step === 'requested')
                      ? 'Your plan change is a request. A manager has to approve it.'
                      : cards.some((c) => c.kind === 'ticket')
                        ? 'An outage ticket was opened.'
                        : 'Here is what was said and what the agent found.'}
                </p>
                <div className="after-actions">
                  {callId !== null && (
                    <a className="btn btn-go" href={`/dashboard/calls/${callId}`}>
                      <Icon name="doc" />
                      See this call as the manager sees it
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setEnded(false);
                      setKept([]);
                      clear();
                    }}
                  >
                    <Icon name="swap" />
                    Make another call
                  </button>
                </div>
                {callId !== null && <Rating key={callId} callId={callId} />}
                {callId !== null &&
                  cards.some((c) => c.kind === 'plan_change' && c.step === 'requested') && (
                    <RequestStatus callId={callId} />
                  )}
                {callId === null && (
                  <p className="fine">
                    The manager view of this call is not linked because the call ended before it was
                    logged.
                  </p>
                )}
              </section>
            )}

            {phase === 'live' && (
              <section className="panel call" aria-labelledby="call-h">
                <h1 id="call-h" className="sr-only">
                  Call in progress
                </h1>

                <VoiceVisual state={visual} track={track} />

                <p className="state" role="status" aria-live="polite">
                  <span className={`state-dot state-${visual}`} aria-hidden="true" />
                  {stateLabel}
                  {isConnected && (
                    <span className="timer">
                      {' '}
                      {timer} of {CALL_LIMIT_MINUTES}:00
                    </span>
                  )}
                </p>
                {connecting && (
                  <p className="hint">
                    Joining the call. If the agent has been idle it needs up to 30 seconds to wake
                    up, so stay on the page.
                  </p>
                )}
                {errorBox}

                <div className="controls">
                  <button
                    type="button"
                    className="btn"
                    onClick={onToggleMic}
                    aria-pressed={!isMicrophoneEnabled}
                    aria-label={isMicrophoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
                    disabled={!isConnected}
                  >
                    <Icon name={isMicrophoneEnabled ? 'mic' : 'micOff'} />
                    {isMicrophoneEnabled ? 'Mute' : 'Unmute'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setTyping((t) => !t)}
                    aria-expanded={typing}
                    aria-controls="type-form"
                    disabled={!isConnected}
                  >
                    <Icon name="chat" />
                    Type
                  </button>
                  <button type="button" className="btn btn-end" onClick={onEnd}>
                    <Icon name="end" />
                    End call
                  </button>
                </div>

                {isConnected && typing && (
                  <form id="type-form" className="type-form" onSubmit={onSend}>
                    <label htmlFor="type-input" className="sr-only">
                      Type a message to the agent
                    </label>
                    <input
                      id="type-input"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Type what you would say"
                      autoComplete="off"
                      autoFocus
                    />
                    <button type="submit" className="btn" disabled={!draft.trim() || isSending}>
                      <Icon name="send" />
                      Send
                    </button>
                  </form>
                )}
              </section>
            )}

            <section className="panel transcript-panel" aria-labelledby="tr-h">
              <h2 id="tr-h">What was said</h2>
              <Transcript messages={shown} />
            </section>
          </div>

          <div className="col">
            {phase === 'live' && (
              <section className="panel you-panel" aria-labelledby="you-h">
                <h2 id="you-h">You are playing</h2>
                <PersonaCard scenario={scenario} compact />
              </section>
            )}
            <section className="panel cards-panel" aria-labelledby="cards-h">
              <h2 id="cards-h">What the agent found</h2>
              <CardStack cards={cards} />
            </section>
            <section className="panel lat-panel" aria-labelledby="lat-h">
              <h2 id="lat-h">How fast it replied</h2>
              <LatencyLive turns={turns} />
            </section>
          </div>
        </main>
      )}
    </div>
  );
}

export function CallApp() {
  // The token comes from our own route, which enforces the daily and monthly caps. If it refuses,
  // its message (for example "limit reached") is shown to the caller as it is.
  //
  // useSession also fetches a token as soon as the page loads, to warm the connection. That would
  // count a call and wake the database for every page view, so the source refuses until the
  // caller presses Start. Its pre-fetches (on load, and after a call ends) simply never resolve.
  const open = useRef(false);
  const tokenSource = useMemo(
    () =>
      TokenSource.literal(async () => {
        if (!open.current) return new Promise<never>(() => {}); // never answers, so nothing is fetched or logged
        const res = await fetch('/api/token', { method: 'POST' });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.error || 'The call line is not available right now.');
        return {
          serverUrl: body.serverUrl,
          roomName: body.roomName,
          participantName: body.participantName ?? 'Caller',
          participantToken: body.participantToken,
        };
      }),
    []
  );
  // On LiveKit's free plan the agent sleeps when idle and the first caller after a quiet spell waits
  // 10 to 20 seconds for it to wake. Give it 45 s before the page calls that a failure.
  const session = useSession(tokenSource, { agentConnectTimeoutMilliseconds: 45_000 });

  return (
    <AgentSessionProvider session={session}>
      <CallScreen arm={(isOpen) => (open.current = isOpen)} />
    </AgentSessionProvider>
  );
}
