"""The voice agent as a LiveKit worker. Run it locally with:

    uv run python src/worker.py dev

It connects to LiveKit Cloud with the keys in agent/.env.local and waits for a caller. Pipeline:
speech-to-text (LiveKit Inference) -> model (OpenRouter) -> text-to-speech (LiveKit Inference).
"""
import asyncio
import json
import os
from pathlib import Path

from livekit import agents
from livekit.agents import AgentServer, AgentSession, TurnHandlingOptions, inference
from livekit.agents.llm import ChatMessage

from agent import load_env, build_llm, model_name, new_call
from cards import CARD_TOPIC, call_card, latency_card
from db import PgStore
from metrics import CallRecorder

load_env()

AGENT_NAME = os.environ.get("AGENT_NAME") or "lumen-support"
# Demo guard: every call ends after this long, so a forgotten tab cannot burn the free credit.
MAX_CALL_SECONDS = int(os.environ.get("MAX_CALL_SECONDS") or 300)

# Model names checked against docs.livekit.io/agents/models on 4 Dec 2026.
STT_MODEL = "deepgram/nova-3"
TTS_MODEL = "deepgram/aura-2"
TTS_VOICE = "athena"

# Indian English. The gateway accepted "en-IN" and the keyterm list in a silent-audio probe;
# that proves it is not rejected, not that it hears better. The call log is the evidence.
STT_LANGUAGE = os.environ.get("STT_LANGUAGE") or "en-IN"


def stt_keyterms() -> list[str]:
    """Names the recogniser tends to mishear: areas, caller names, plan names. Read from the mock data."""
    data = Path(__file__).resolve().parent.parent / "data"
    accounts = json.loads((data / "accounts.json").read_text())["accounts"]
    areas = json.loads((data / "outages.json").read_text())["areas"]
    plans = json.loads((data / "plans.json").read_text())["plans"]
    terms = list(areas) + [p["name"] for p in plans]
    for a in accounts:
        terms += [a["name"], *a["name"].split()]
    return list(dict.fromkeys(terms))[:100]  # Deepgram takes up to 100 terms


server = AgentServer()


@server.rtc_session(agent_name=AGENT_NAME)
async def entrypoint(ctx: agents.JobContext):
    store = PgStore()

    async def emit(card: dict) -> None:
        await ctx.room.local_participant.send_text(json.dumps(card), topic=CARD_TOPIC)

    # The database call runs in a thread so it cannot stall the event loop.
    agent, call_ctx = await asyncio.to_thread(lambda: new_call(store, channel="voice", emit=emit))

    session = AgentSession(
        stt=inference.STT(model=STT_MODEL, language=STT_LANGUAGE, extra_kwargs={"keyterm": stt_keyterms()}),
        llm=build_llm(),
        tts=inference.TTS(model=TTS_MODEL, voice=TTS_VOICE, language="en"),
        turn_handling=TurnHandlingOptions(
            turn_detection=inference.TurnDetector(),
            # The SDK's streaming default waits up to 2.5 s before closing a turn it is unsure about
            # (seen on short replies like "Sure."). Cap the wait. ENDPOINT_MAX_DELAY overrides it.
            endpointing={"max_delay": float(os.environ.get("ENDPOINT_MAX_DELAY", "1.0"))},
        ),
    )
    recorder = CallRecorder(session, store, call_ctx, model_name())
    recorder.start()

    # Live timing for the caller's screen: one card per reply, once its numbers are known.
    last_wait: list[float | None] = [None]
    replies = [0]

    def on_item(ev) -> None:
        item = ev.item
        if not isinstance(item, ChatMessage):
            return
        metrics = item.metrics or {}
        if item.role == "user":
            last_wait[0] = metrics.get("end_of_turn_delay")
        elif item.role == "assistant":
            replies[0] += 1
            card = latency_card(replies[0], metrics, last_wait[0])
            if card:
                asyncio.create_task(emit(card))

    session.on("conversation_item_added", on_item)

    async def finish() -> None:
        report = await recorder.finish()
        print(f"[call {call_ctx.call_id}] {report['outcome']}, report: {report['report_file']}")
        store.close()

    ctx.add_shutdown_callback(finish)

    await session.start(room=ctx.room, agent=agent)
    await emit(call_card(call_ctx.call_id))

    async def time_limit() -> None:
        await asyncio.sleep(MAX_CALL_SECONDS)
        await session.say("That is the time limit for this demo call. Goodbye.")
        session.shutdown()

    limit_task = asyncio.create_task(time_limit())
    async def stop_timer() -> None:
        # LiveKit awaits every shutdown callback, so this must be a coroutine function.
        # (A lambda returning task.cancel() returns a bool and raised "can't be used in 'await'".)
        limit_task.cancel()

    ctx.add_shutdown_callback(stop_timer)


if __name__ == "__main__":
    agents.cli.run_app(server)
