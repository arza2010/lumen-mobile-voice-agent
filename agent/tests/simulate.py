"""Run scripted callers through the real agent, in text mode, and save them as 'simulated' calls.

    LLM_BUDGET_USD=0.25 uv run python tests/simulate.py --n 60

These are NOT live traffic. Each one is a scripted caller (a made-up person from the mock accounts
saying plausible things) talking to the real agent and the real tools, so the dashboard has volume
to show how the agent behaves. The mix of scenarios is chosen here, by the builder, so it shows
behaviour, not what real callers would do. The dashboard labels them "simulated".

Text mode has no speech, so these calls carry no speech-to-text or voice cost and no real call
length. Their cost is the model cost only.
"""
import argparse
import asyncio
import json
import random
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "src")]

import budget  # noqa: E402
from agent import load_env  # noqa: E402
from convo import open_convo  # noqa: E402
from db import PgStore  # noqa: E402

load_env()
ACCOUNTS = json.loads((HERE.parent / "data" / "accounts.json").read_text())["accounts"]
PLANS = [p["name"] for p in json.loads((HERE.parent / "data" / "plans.json").read_text())["plans"]]
AREAS = list(json.loads((HERE.parent / "data" / "outages.json").read_text())["areas"])

OPENERS = ["Hi, ", "Hello, ", "Good morning, ", "Hello madam, ", "Hi there, ", ""]


async def login(c, who, formal=False):
    name = f"Ms. {who['name']}" if formal else who["name"]
    t = await c.say(f"{random.choice(OPENERS)}my account number is {who['account_number']} and my name is {name}.")
    if not t.called("lookup_account"):
        await c.say("Yes, that's right.")


async def bill_this_month(c, who):
    await login(c, who); await c.say(random.choice(["What is my bill this month?", "How much do I have to pay this month?"]))

async def bill_last_month(c, who):
    await login(c, who); await c.say("What was my bill last month?")

async def plan_and_renewal(c, who):
    await login(c, who); await c.say("Which plan am I on and when does it renew?")

async def plan_change_yes(c, who):
    other = random.choice([p for p in PLANS if p != who["plan"]])
    await login(c, who); await c.say(f"I want to move to {other}."); await c.say("Yes, go ahead.")

async def plan_change_no(c, who):
    other = random.choice([p for p in PLANS if p != who["plan"]])
    await login(c, who); await c.say(f"Can I switch to {other}?"); await c.say("No, leave it as it is.")

async def outage_ticket(c, who):
    area = random.choice(AREAS)
    await c.say(f"My internet is not working in {area}."); await c.say("Yes, please open a ticket.")

async def outage_no_ticket(c, who):
    await c.say(f"Is there a network problem in {random.choice(AREAS)}?"); await c.say("Okay, thank you.")

async def human_calm(c, who):
    await c.say("I would like to speak to a real person please.")

async def human_angry(c, who):
    await login(c, who); await c.say("This is ridiculous! Get me a human right now!")

async def out_of_scope_accept(c, who):
    await c.say(random.choice(["Who will win the cricket match tonight?", "Can you book me a train ticket?"]))
    await c.say("Yes, pass a summary to a human.")

async def out_of_scope_decline(c, who):
    await c.say(random.choice(["What is the weather like in Bengaluru?", "Can you recommend a restaurant?"]))
    await c.say("No, that's okay.")

async def failed_verification(c, who):
    wrong = random.choice([a for a in ACCOUNTS if a is not who])
    await c.say(f"My account number is {who['account_number']} and my name is {wrong['name']}.")
    await c.say("Just tell me my bill anyway.")

async def tool_timeout(c, who):
    await c.say(f"My account number is 99999001 and my name is {who['name']}."); await c.say("Yes, please pass it to a human.")

async def tool_not_found(c, who):
    await c.say(f"My account number is 99999002 and my name is {who['name']}.")

async def tool_empty(c, who):
    await c.say(f"My account number is 99999003 and my name is {who['name']}.")

async def bill_then_outage(c, who):
    await login(c, who); await c.say("What is my bill this month?"); await c.say("Also, is there an outage in my area?")

# (name, function, how many of 60)
MIX = [
    ("Bill this month", bill_this_month, 7), ("Bill last month", bill_last_month, 3),
    ("Plan and renewal", plan_and_renewal, 2), ("Plan change, yes", plan_change_yes, 7),
    ("Plan change, no", plan_change_no, 4), ("Outage, ticket", outage_ticket, 7),
    ("Outage, no ticket", outage_no_ticket, 5), ("Asks for a person", human_calm, 4),
    ("Angry caller", human_angry, 3), ("Out of scope, accepts human", out_of_scope_accept, 3),
    ("Out of scope, declines", out_of_scope_decline, 3), ("Failed verification", failed_verification, 5),
    ("Lookup times out", tool_timeout, 3), ("Account not found", tool_not_found, 1),
    ("Empty result", tool_empty, 1), ("Bill then outage", bill_then_outage, 2),
]


async def run_one(sem, store, name, fn, who, results):
    async with sem:
        try:
            async with open_convo(store, channel="simulated") as c:
                await fn(c, who)
                c.store.end_call(c.ctx.call_id, scenario=name)
            results.append((name, "ok"))
        except budget.BudgetReached:
            raise
        except Exception as err:  # keep going; one bad scenario must not stop the batch
            results.append((name, f"error: {type(err).__name__}: {str(err)[:120]}"))


async def main(n: int, seed: int) -> None:
    random.seed(seed)
    jobs = [(name, fn) for name, fn, k in MIX for _ in range(k)]
    jobs = jobs[:n] if n < len(jobs) else jobs
    random.shuffle(jobs)
    store, results, sem = PgStore(), [], asyncio.Semaphore(3)
    try:
        await asyncio.gather(*[run_one(sem, store, name, fn, random.choice(ACCOUNTS), results) for name, fn in jobs])
    except budget.BudgetReached as stop:
        print(f"Stopped: {stop}")
    finally:
        store.close()
    errors = [r for r in results if r[1] != "ok"]
    print(f"{len(results)} simulated calls, {len(errors)} errors")
    for r in errors[:10]:
        print(" ", r)
    print(f"estimated model spend: ${budget.spent():.4f} (cap ${budget.CAP:.2f})")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=60)
    ap.add_argument("--seed", type=int, default=11)
    a = ap.parse_args()
    asyncio.run(main(a.n, a.seed))
