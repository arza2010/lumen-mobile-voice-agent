// Free-plan allowances, checked 4 Dec 2026. Recheck before relying on them.
// LiveKit: https://docs.livekit.io/deploy/admin/quotas-and-limits/  and https://livekit.com/pricing
// Neon:    https://neon.com/pricing
export const ALLOWANCES = {
  livekitInferenceUsd: 2.5,
  agentSessionMinutes: 1000,
  webrtcParticipantMinutes: 5000,
  observabilityEvents: 100_000,
  recordingMinutes: 1000,
  neonStorageBytes: 1024 ** 3,
  neonComputeHours: 100,
};

// Prices used for ESTIMATES only. Source: https://livekit.com/pricing/inference and
// https://openrouter.ai/google/gemini-3.8-flash . Change them if the model or voice changes.
export const PRICES = {
  sttPerMinuteUsd: 0.0048, // deepgram nova-3
  ttsPerMillionCharsUsd: 30, // deepgram aura-2
  llmInPerMillionUsd: 0.825, // google/gemini-3.8-flash on OpenRouter
  llmOutPerMillionUsd: 4.125,
};

// Latency targets from the brief, in seconds.
export const TARGETS = {
  stt: 0.5,
  llm: 0.5,
  tts: 0.3,
  tool: 0.3,
  e2e: 1.0,
};

export const WARN_AT = 0.7;
