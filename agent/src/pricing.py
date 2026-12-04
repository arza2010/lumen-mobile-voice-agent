"""Prices used for the per-call cost ESTIMATE. Checked 4 Dec 2026 (see PLAN.md for sources).

The dashboard marks cost as an estimate. Keep this in step with web/lib/limits.ts.
"""

# USD per 1M tokens: (input, output). OpenRouter model pages.
LLM_PRICES = {
    "google/gemini-3.8-flash": (0.825, 4.125),   # was 0.75 / 3.75 in Phase 0; rechecked 4 Dec
    "google/gemini-3.7-flash": (0.75, 3.75),
    "google/gemini-3.6-flash": (0.75, 3.75),
    "google/gemini-3.5-flash": (1.50, 9.00),
    "google/gemini-3.1-flash-lite": (0.25, 1.50),
    "google/gemini-3.5-flash-lite": (0.30, 2.50),
    "google/gemini-2.5-flash-lite": (0.10, 0.40),
}
STT_PER_MINUTE = 0.0048        # LiveKit Inference, Deepgram Nova-3
TTS_PER_MILLION_CHARS = 30.0   # LiveKit Inference, Deepgram Aura-2


def estimate_cost(model: str, in_tokens: int, out_tokens: int,
                  stt_seconds: float = 0.0, tts_chars: int = 0) -> float | None:
    """USD estimate for one call, or None when the model has no known price."""
    price = LLM_PRICES.get(model)
    if price is None:
        return None
    llm = in_tokens / 1e6 * price[0] + out_tokens / 1e6 * price[1]
    stt = stt_seconds / 60 * STT_PER_MINUTE
    tts = tts_chars / 1e6 * TTS_PER_MILLION_CHARS
    return round(llm + stt + tts, 5)
