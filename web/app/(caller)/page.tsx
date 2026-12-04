import { App } from '@/components/app/app';

// Phase 2 placeholder: the caller screen is built in Phase 4. Until LiveKit is configured,
// the page says so instead of connecting to LiveKit's public homepage demo agent.
const tokenServerId = process.env.LIVEKIT_TOKEN_SERVER_ID;
const isConfigured = Boolean(tokenServerId || process.env.LIVEKIT_URL);

export default function Page() {
  if (!isConfigured) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-3 p-6">
        <h1 className="text-2xl font-bold">Lumen Mobile support line</h1>
        <p>The caller screen is not switched on yet. It arrives in a later phase.</p>
        <p>
          Managers can open the{' '}
          <a className="underline" href="/dashboard">
            dashboard
          </a>
          .
        </p>
      </main>
    );
  }
  return (
    <App
      tokenServerId={tokenServerId}
      tokenEndpoint="/api/token"
      agentName={process.env.AGENT_NAME}
      isVideoInputSupported={false}
    />
  );
}
