"""Per-call recording: transcript, per-turn latency, token and cost use, and a report file.

Attach one CallRecorder to a session. It listens to LiveKit's own events and writes through the
store (Neon in real runs). Writes go through one queue and a worker thread, so a slow database
never stalls the call and turns land in order.
"""
import asyncio
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path

from livekit.agents.llm import ChatMessage
from livekit.agents.metrics import LLMModelUsage, STTModelUsage, TTSModelUsage

from pricing import estimate_cost

REPORTS_DIR = Path(__file__).resolve().parent.parent / "reports"
TURN_METRICS = ("transcription_delay", "end_of_turn_delay", "llm_node_ttft",
                "tts_node_ttfb", "e2e_latency")


# A caller who answers "anything else?" with a goodbye has finished; hanging up then is not leaving
# mid-request. A line counts as closing only if every word is a polite or negative filler word, so
# "no, I want a person" or "no wait, what about my plan" never match.
_CLOSING_WORDS = set(
    "no nope nah nothing not really thats that's that is all it its it's else anything thanks thank "
    "you so much very for your help bye goodbye ok okay alright great good fine im i'm i done set "
    "cheers nice have a day take care sir madam please yes yeah yep sure well then".split()
)
_CLOSING_SIGNALS = set(
    "no nope nah nothing not thanks thank bye goodbye done set cheers all".split()
)


def is_closing(text: str) -> bool:
    """True for a short sign-off such as 'Not really.' or 'Alright, that's it. Thank you.'"""
    if "?" in text:
        return False
    words = re.sub(r"[^a-z' ]", " ", text.lower().replace("\u2019", "'")).split()
    if not words or len(words) > 10:
        return False
    return all(w in _CLOSING_WORDS for w in words) and any(w in _CLOSING_SIGNALS for w in words)


class CallRecorder:
    def __init__(self, session, store, ctx, model: str, reports_dir: Path = REPORTS_DIR):
        self.session = session
        self.store = store
        self.ctx = ctx
        self.model = model
        self.reports_dir = reports_dir
        self.turns: list[dict] = []
        self._queue: asyncio.Queue = asyncio.Queue()
        self._worker: asyncio.Task | None = None
        self._started = time.monotonic()
        self._started_at = datetime.now(timezone.utc)
        self._last_role: str | None = None
        session.on("conversation_item_added", self._on_item)

    def start(self) -> None:
        self._worker = asyncio.create_task(self._drain())

    async def _drain(self) -> None:
        while True:
            fn = await self._queue.get()
            try:
                await asyncio.to_thread(fn)
            except Exception as err:  # a database hiccup must not end the call
                print(f"[recorder] write failed: {type(err).__name__}")
            finally:
                self._queue.task_done()

    def _on_item(self, ev) -> None:
        item = ev.item
        if not isinstance(item, ChatMessage) or item.role not in ("user", "assistant"):
            return
        raw = item.metrics or {}
        self.record_text(item.role, item.text_content or "",
                         {k: raw.get(k) for k in TURN_METRICS if raw.get(k) is not None})

    def record_text(self, role: str, text: str, metrics: dict | None = None) -> None:
        """Add one turn. Also used for the greeting in text tests, which has no session event."""
        text = text.strip()
        if not text:
            return
        metrics = metrics or {}
        idx = len(self.turns)
        self.turns.append({"idx": idx, "role": role, "text": text, **metrics})
        self._last_role = role
        self._queue.put_nowait(
            lambda: self.store.add_turn(self.ctx.call_id, idx, role, text, metrics)
        )

    def _usage(self) -> dict:
        in_tok = out_tok = chars = 0
        stt_seconds = 0.0
        for u in self.session.usage.model_usage:
            if isinstance(u, LLMModelUsage):
                in_tok += u.input_tokens
                out_tok += u.output_tokens
            elif isinstance(u, STTModelUsage):
                stt_seconds += u.audio_duration
            elif isinstance(u, TTSModelUsage):
                chars += u.characters_count
        return {"llm_in_tokens": in_tok, "llm_out_tokens": out_tok,
                "stt_audio_seconds": round(stt_seconds, 2), "tts_chars": chars}

    def outcome(self) -> str:
        if self.ctx.handoff_made:
            return "handoff"
        if self._last_role == "user":
            # The caller spoke last and the call ended before the agent answered. If that last line
            # was a sign-off after the agent had replied at least once (greeting plus a reply), the
            # caller was done and hung up. Otherwise they left mid-request.
            replies = sum(1 for t in self.turns if t["role"] == "assistant")
            if replies >= 2 and is_closing(self.turns[-1]["text"]):
                return "resolved"
            return "abandoned"
        return "resolved"

    async def finish(self) -> dict:
        """Flush writes, store the call totals, write the report file. Returns the report."""
        await self._queue.join()
        if self._worker:
            self._worker.cancel()
        usage = self._usage()
        minutes = round((time.monotonic() - self._started) / 60, 2)
        cost = estimate_cost(self.model, usage["llm_in_tokens"], usage["llm_out_tokens"],
                             usage["stt_audio_seconds"], usage["tts_chars"])
        verified = self.ctx.verified
        fields = dict(
            ended_at=datetime.now(timezone.utc), minutes=minutes, outcome=self.outcome(),
            verified=verified is not None, llm_model=self.model, est_cost_usd=cost, **usage,
        )
        if verified:
            fields["account_number"] = verified["account_number"]
            fields["caller_name"] = verified["name"]
        await asyncio.to_thread(self.store.end_call, self.ctx.call_id, **fields)

        report = {
            "call_id": self.ctx.call_id,
            "started_at": self._started_at.isoformat(),
            **{k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in fields.items()},
            "cost_is_estimate": True,
            "events": list(self.ctx.events),
            "turns": self.turns,
        }
        self.reports_dir.mkdir(parents=True, exist_ok=True)
        path = self.reports_dir / f"call-{self.ctx.call_id}.json"
        path.write_text(json.dumps(report, indent=2, default=str))
        report["report_file"] = str(path)
        return report
