import { NextResponse } from 'next/server';
import {
  AccessToken,
  RoomAgentDispatch,
  RoomConfiguration,
  type VideoGrant,
} from 'livekit-server-sdk';
import { randomUUID } from 'node:crypto';
import { checkCallCaps } from '@/lib/call-limits';

// Hands the browser a short-lived LiveKit token. The API secret never leaves the server.
// Guarded: the daily call cap and monthly voice-minute cap are checked before any token is issued.
export const dynamic = 'force-dynamic';

const AGENT_NAME = process.env.AGENT_NAME || 'lumen-support';

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) {
    return json({ error: 'The call line is not set up yet.' }, 503);
  }

  const caps = await checkCallCaps();
  if (!caps.ok) return json({ error: caps.message }, caps.status);

  const id = randomUUID().slice(0, 8);
  const roomName = `lumen_call_${id}`;
  const at = new AccessToken(key, secret, {
    identity: `caller_${id}`,
    name: 'Caller',
    ttl: '5m', // only needs to last until the call connects
  });
  const grant: VideoGrant = {
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
  };
  at.addGrant(grant);
  // The agent to dispatch is set here, on the server, never taken from the browser's request.
  at.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
  });

  return json({
    serverUrl: url,
    roomName,
    participantName: 'Caller',
    participantToken: await at.toJwt(),
  });
}
