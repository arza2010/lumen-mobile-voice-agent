"""Helpers for the model-backed tests: open a call, say things, read what happened."""
import json
import re
from contextlib import asynccontextmanager
from unittest.mock import MagicMock, patch

from livekit.agents import AgentSession
from livekit.agents.llm import ChatMessage, FunctionCall

import bench
import budget
from agent import build_llm, model_name, new_call
from metrics import CallRecorder
from prompts import GREETING
from store import MemoryStore

KNOWN_AMOUNTS = re.compile(r"\b(799|749|399|1499|1649|428|899)\b")


async def _done():
    return None


class SpyStore:
    """Passes everything to the real store and keeps a plain copy so tests can assert on it."""

    _MIRROR = ("log_tool_call", "add_plan_change", "add_ticket", "add_handoff")

    def __init__(self, inner):
        self._inner = inner
        self.seen = MemoryStore()

    def __getattr__(self, name):
        fn = getattr(self._inner, name)
        if name not in self._MIRROR:
            return fn

        def wrapper(*args, **kwargs):
            result = fn(*args, **kwargs)
            getattr(self.seen, name)(*args, **kwargs)
            return result

        return wrapper


class Turn:
    """What happened after one thing the caller said."""

    def __init__(self, result):
        self.result = result
        self.messages = [e.item for e in result.events
                         if isinstance(e.item, ChatMessage) and e.item.role == "assistant"]
        self.calls = [e.item for e in result.events if isinstance(e.item, FunctionCall)]
        self.text = " ".join((m.text_content or "") for m in self.messages).strip()

    @property
    def lower(self) -> str:
        return self.text.lower()

    @property
    def words(self) -> int:
        return len(self.text.split())

    def called(self, name: str) -> bool:
        return any(c.name == name for c in self.calls)

    def args(self, name: str) -> dict:
        for c in self.calls:
            if c.name == name:
                return json.loads(c.arguments or "{}")
        raise AssertionError(f"{name} was not called. Calls: {[c.name for c in self.calls]}")

    def __repr__(self):
        return f"Turn(calls={[c.name for c in self.calls]}, text={self.text!r})"


class Convo:
    def __init__(self, session, agent, ctx, recorder, store, llm):
        self.session, self.agent, self.ctx = session, agent, ctx
        self.recorder, self.store, self.llm = recorder, store, llm
        self.report = None

    async def greet(self) -> None:
        chat = self.agent.chat_ctx.copy()
        chat.add_message(role="assistant", content=GREETING)
        await self.agent.update_chat_ctx(chat)
        self.recorder.record_text("assistant", GREETING)

    async def say(self, text: str) -> Turn:
        u = self.recorder._usage()
        budget.check(model_name(), u["llm_in_tokens"], u["llm_out_tokens"])
        tools_before = len(self.tool_log)
        turn = Turn(await self.session.run(user_input=text))
        self._turns_said = getattr(self, "_turns_said", 0) + 1
        ttfts = [m.metrics["llm_node_ttft"] for m in turn.messages
                 if m.metrics and m.metrics.get("llm_node_ttft") is not None]
        bench.add_reply(self._turns_said, ttfts, self.tool_log[tools_before:])
        return turn

    async def verify(self, number="40012345", name="Priya Nair") -> Turn:
        """The usual opening: the caller gives the account number and name."""
        turn = await self.say(f"Hi, my account number is {number} and my name is {name}.")
        assert turn.called("lookup_account"), f"verification did not call the lookup. {turn}"
        return turn

    async def result_judge(self, turn: Turn, intent: str) -> None:
        """Ask the model to grade the agent's last message. Used on only two lines (tone)."""
        await turn.result.expect[-1].is_message(role="assistant").judge(self.llm, intent=intent)

    @property
    def tool_log(self) -> list[dict]:
        return self.store.seen.tool_calls

    def last_status(self, tool: str) -> str | None:
        rows = [t for t in self.tool_log if t["name"] == tool]
        return rows[-1]["status"] if rows else None


@asynccontextmanager
async def open_convo(store, *, greet: bool = True, channel: str = "text"):
    spy = SpyStore(store)
    llm = build_llm()
    agent, ctx = new_call(spy, greet=False, channel=channel)
    session = AgentSession(llm=llm)
    recorder = CallRecorder(session, spy, ctx, model_name())
    recorder.start()
    convo = Convo(session, agent, ctx, recorder, spy, llm)
    # end_call shuts down the job, which a text test does not have. Give it a stand-in job.
    fake_job = MagicMock()
    fake_job.delete_room = MagicMock(side_effect=lambda: _done())
    try:
        with patch("livekit.agents.beta.tools.end_call.get_job_context", return_value=fake_job):
            async with session:
                await session.start(agent)
                if greet:
                    await convo.greet()
                yield convo
    finally:
        convo.report = await recorder.finish()
        budget.add_finished(model_name(), convo.report["llm_in_tokens"], convo.report["llm_out_tokens"])
        close = getattr(llm, "aclose", None)
        if close:
            await close()
