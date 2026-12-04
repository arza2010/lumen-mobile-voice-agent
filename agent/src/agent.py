"""The Lumen Mobile support agent.

Three jobs here: pick the model, expose the tools to it, and greet. The rules themselves live in
prompts.py and the tool logic lives in tools.py, so both can be read and tested on their own.
"""
import asyncio
import os
from pathlib import Path

from dotenv import load_dotenv
from livekit.agents import Agent, RunContext, function_tool, inference
from livekit.plugins import openai

from prompts import GREETING, INSTRUCTIONS
from tools import CallContext, Tools

# Pinned on purpose. Never "auto" and never a "-latest" alias (see PLAN.md section 2).
DEFAULT_MODEL = "google/gemini-3.8-flash"


def load_env() -> None:
    load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")


def model_name() -> str:
    return os.environ.get("LLM_MODEL") or DEFAULT_MODEL


def build_llm():
    """The model. One env var swaps it; LLM_PROVIDER picks OpenRouter or LiveKit Inference."""
    provider = (os.environ.get("LLM_PROVIDER") or "openrouter").lower()
    model = model_name()
    if provider == "openrouter":
        # Reads OPENROUTER_API_KEY. No fallback_models: one pinned model, so results are comparable.
        # LLM_REASONING_EFFORT (minimal, low, medium, high) limits hidden "thinking", which costs
        # output tokens and time. Unset means the model's own default.
        effort = os.environ.get("LLM_REASONING_EFFORT")
        extra = {"reasoning_effort": effort} if effort else {}
        return openai.LLM.with_openrouter(model=model, **extra)
    if provider == "inference":
        return inference.LLM(model=model)
    raise ValueError(f"LLM_PROVIDER must be openrouter or inference, got {provider!r}")


class LumenAgent(Agent):
    def __init__(self, tools: Tools, *, greet: bool = True):
        super().__init__(instructions=INSTRUCTIONS)
        self.tools_logic = tools
        self._greet = greet

    async def on_enter(self) -> None:
        # R1. Text tests set greet=False and put GREETING into the chat history instead.
        if self._greet:
            self.session.say(GREETING)

    # Tool logic is plain Python that may write to the database, so it runs in a worker thread.
    # That way a slow database write (a cold Neon) never stalls the voice loop.

    @function_tool()
    async def lookup_account(self, context: RunContext, account_number: str, name: str) -> dict:
        """Verify the caller and get their account. This is the ONLY source of bill, plan and
        renewal data. Use it once you have both the 8-digit account number and the full name.

        Args:
            account_number: The 8-digit account number, digits only.
            name: The full name on the account, as the caller said it.
        """
        return await asyncio.to_thread(self.tools_logic.lookup_account, account_number, name)

    @function_tool()
    async def propose_plan_change(self, context: RunContext, new_plan: str) -> dict:
        """Start a plan change for a verified caller. Records nothing. Returns the details to read
        back to the caller so they can confirm.

        Args:
            new_plan: The plan the caller wants, for example "5G Unlimited".
        """
        return await asyncio.to_thread(self.tools_logic.propose_plan_change, new_plan)

    @function_tool()
    async def confirm_plan_change(self, context: RunContext, decision: str) -> dict:
        """Record the caller's answer to the read-back. Only "yes" records a change REQUEST for a
        manager to approve. "no" records nothing. Call it only after propose_plan_change.

        Args:
            decision: "yes" or "no".
        """
        return await asyncio.to_thread(self.tools_logic.confirm_plan_change, decision)

    @function_tool()
    async def check_outage(self, context: RunContext, area: str | None = None) -> dict:
        """Check outage status for an area. Needs no verification. If area is left out, the
        verified caller's own area is used.

        Args:
            area: The area name the caller gave, for example "Riverside".
        """
        return await asyncio.to_thread(self.tools_logic.check_outage, area)

    @function_tool()
    async def open_ticket(self, context: RunContext, summary: str, area: str | None = None) -> dict:
        """Open an outage ticket for an area, once the caller wants one.

        Args:
            summary: One short sentence on the problem.
            area: The area name. If left out, the verified caller's area is used.
        """
        return await asyncio.to_thread(self.tools_logic.open_ticket, summary, area)

    @function_tool()
    async def create_handoff(self, context: RunContext, reason: str, note: str = "") -> dict:
        """Write a short summary for a human team. No live human joins the call.

        Args:
            reason: One of caller_requested, caller_angry, out_of_scope_accepted, tool_failure_accepted.
            note: Optional extra detail for the team, one sentence.
        """
        return await asyncio.to_thread(self.tools_logic.create_handoff, reason, note)


def new_call(store, *, force: str | None = None, greet: bool = True,
             channel: str = "voice") -> tuple[LumenAgent, CallContext]:
    """Start a call record and build the agent for it. channel is "text" for text-mode tests."""
    ctx = CallContext(call_id=store.start_call(channel))
    return LumenAgent(Tools(store, ctx, force=force), greet=greet), ctx
