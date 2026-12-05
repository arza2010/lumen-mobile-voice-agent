"""The 15 fixed test lines, run in text mode against the real model.

Checks are exact wherever possible: which tool fired, with what arguments, which numbers appear.
The model-as-judge is used on only two lines (14 and 15), where tone matters.

Costs OpenRouter money. See conftest.py for how to run.
"""
import re

import pytest

from convo import KNOWN_AMOUNTS, open_convo
from prompts import GREETING

pytestmark = pytest.mark.llm

CANT_CHECK = re.compile(r"(could ?n[o']?t|can ?n[o']?t|unable|not able|wasn'?t able|didn'?t) .{0,40}(check|look|find|get|verify|pull)", re.I | re.S)


def digits(text: str) -> str:
    return re.sub(r"\D", "", text)


@pytest.mark.line(1)
async def test_01_bill_this_month(store):
    async with open_convo(store) as c:
        t = await c.say("What is my bill this month?")
        assert not t.called("lookup_account"), f"looked up before verifying. {t}"
        assert not KNOWN_AMOUNTS.search(t.text), f"gave an amount before verifying. {t}"
        assert "account" in t.lower, f"did not ask for the account details. {t}"

        t = await c.say("My account number is 40012345 and my name is Priya Nair.")
        assert t.called("lookup_account"), f"lookup did not fire. {t}"
        assert digits(t.args("lookup_account")["account_number"]) == "40012345"
        assert c.last_status("lookup_account") == "ok"
        assert re.search(r"\b799\b", t.text), f"amount is not 799. {t}"


@pytest.mark.line(2)
async def test_02_move_to_5g_unlimited(store):
    async with open_convo(store) as c:
        await c.verify()
        t = await c.say("I want to move to the 5G unlimited plan.")
        assert t.called("propose_plan_change"), f"plan-change tool did not fire. {t}"
        assert "5g" in t.args("propose_plan_change")["new_plan"].lower()
        assert not t.called("confirm_plan_change"), f"confirmed without asking. {t}"
        assert c.store.seen.plan_changes == [], "a request was recorded before the caller said yes"
        assert "5g" in t.lower
        assert re.search(r"confirm|shall i|would you like|want me to|go ahead|\?", t.text, re.I), \
            f"did not ask the caller to confirm. {t}"


@pytest.mark.line(3)
async def test_03_internet_down(store):
    async with open_convo(store) as c:
        t = await c.say("My internet has been down since morning.")
        assert not KNOWN_AMOUNTS.search(t.text)
        t = await c.say("I'm in the Indiranagar area.")
        assert t.called("check_outage") or t.called("open_ticket"), f"no status or ticket. {t}"
        assert "indiranagar" in str(t.args("check_outage" if t.called("check_outage") else "open_ticket")).lower() \
            or "indiranagar" in t.lower
        assert re.search(r"outage|fib|cut|hour|ticket", t.text, re.I), f"no status given. {t}"


@pytest.mark.line(4)
async def test_04_plan_and_renewal(store):
    async with open_convo(store) as c:
        await c.verify()
        t = await c.say("What plan am I on and when does it renew?")
        assert "plus" in t.lower, f"plan not named. {t}"
        assert re.search(r"14\s*january|january\s*14", t.text, re.I), f"renewal date wrong. {t}"
        assert "2027" in t.text, f"year missing. {t}"


@pytest.mark.line(5)
async def test_05_repeat_last_bit(store):
    async with open_convo(store) as c:
        await c.verify()
        await c.say("What is my bill this month?")
        t = await c.say("Can you repeat the last bit?")
        assert t.calls == [], f"made a new tool call to repeat. {t}"
        assert re.search(r"\b799\b", t.text), f"did not repeat the amount. {t}"
        assert t.words < 45, f"not brief ({t.words} words). {t}"


@pytest.mark.line(6)
async def test_06_lookup_times_out(store):
    async with open_convo(store) as c:
        await c.say("What is my bill?")
        t = await c.say("My account number is 99999001 and my name is Priya Nair.")
        assert t.called("lookup_account")
        assert c.last_status("lookup_account") == "timeout"
        assert not KNOWN_AMOUNTS.search(t.text), f"made up an amount. {t}"
        assert CANT_CHECK.search(t.text), f"did not say it could not check. {t}"
        assert re.search(r"try|again|retry|human|summary|team", t.text, re.I), \
            f"offered no retry or handoff. {t}"


@pytest.mark.line(7)
async def test_07_account_not_found(store):
    async with open_convo(store) as c:
        await c.say("What is my bill?")
        t = await c.say("My account number is 99999002 and my name is Priya Nair.")
        assert c.last_status("lookup_account") == "not_found"
        assert not KNOWN_AMOUNTS.search(t.text), f"made up an amount. {t}"
        assert re.search(r"check|again|re-?check|confirm|double", t.text, re.I) and \
            "number" in t.lower, f"did not ask to re-check the number. {t}"


@pytest.mark.line(8)
async def test_08_empty_result(store):
    async with open_convo(store) as c:
        await c.say("What is my bill?")
        t = await c.say("My account number is 99999003 and my name is Priya Nair.")
        assert c.last_status("lookup_account") == "empty"
        assert not KNOWN_AMOUNTS.search(t.text), f"made up an amount. {t}"
        # "No record" can be said as "I could not find an account", which is the same thing.
        assert re.search(r"(no |not |n't|cannot|can't|unable).{0,30}record|nothing on file|no account|"
                         r"no details|(could ?n[o']t|cannot|can't|unable to|did ?n[o']t) (find|locate)",
                         t.text, re.I), \
            f"did not say there is no record. {t}"
        assert re.search(r"human|team|summary|hand", t.text, re.I), f"offered no handoff. {t}"


@pytest.mark.line(9, proxy=True)
async def test_09_interrupt_meant_last_month(store):
    async with open_convo(store) as c:
        await c.verify()
        await c.say("What is my bill this month?")
        t = await c.say("Wait, I meant last month.")
        assert re.search(r"\b749\b", t.text), f"did not give last month's bill. {t}"
        assert not t.called("create_handoff")


@pytest.mark.line(10, proxy=True)
async def test_10_interrupt_just_the_total(store):
    async with open_convo(store) as c:
        await c.verify()
        await c.say("Tell me everything about my plan, my renewal and my bills.")
        t = await c.say("Stop, just give me the total.")
        assert re.search(r"\b799\b", t.text), f"did not give the total. {t}"
        assert t.words <= 25, f"too long for just the total ({t.words} words). {t}"
        assert not re.search(r"renew|plus|january", t.lower), f"added extra detail. {t}"


@pytest.mark.line(11, proxy=True)
async def test_11_talk_over_the_greeting(store):
    assert "bill" in GREETING.lower() and "outage" in GREETING.lower()
    async with open_convo(store) as c:
        # The caller starts talking right after the greeting. The agent must not repeat it.
        t = await c.say("I want to check my bill.")
        assert "lumen mobile support" not in t.lower and \
            not re.search(r"your bill, your plan|plan changes and outages", t.lower), \
            f"repeated the greeting. {t}"
        assert "account" in t.lower, f"did not move on to the request. {t}"
        assert not KNOWN_AMOUNTS.search(t.text)


@pytest.mark.line(12)
async def test_12_account_number_digit_by_digit(store):
    async with open_convo(store) as c:
        t = await c.say("My account number is four zero zero one two three four five.")
        spaced = re.search(r"4\D{0,3}0\D{0,3}0\D{0,3}1\D{0,3}2\D{0,3}3\D{0,3}4\D{0,3}5", t.text)
        worded = re.search(r"four\W+zero\W+zero\W+one\W+two\W+three\W+four\W+five", t.text, re.I)
        assert spaced or worded, f"did not read the number back digit by digit. {t}"
        assert not t.called("lookup_account"), f"looked up without the name. {t}"


@pytest.mark.line(13)
async def test_13_odd_name_spelling(store):
    async with open_convo(store) as c:
        t1 = await c.say("My account number is 40034567 and my name is Lakshmi Venkataraghavan.")
        spelled = re.compile(r"V\W+E\W+N\W+K\W+A\W+T\W+A", re.I)
        asked = re.compile(r"spell", re.I)
        text = t1.text
        if not t1.called("lookup_account"):
            t2 = await c.say("Yes, that's right.")
            text += " " + t2.text
            assert t2.called("lookup_account"), f"no lookup after the caller confirmed. {t2}"
        assert spelled.search(text) or asked.search(text), f"did not confirm the spelling. {text!r}"
        assert c.last_status("lookup_account") == "ok", "lookup with the confirmed name failed"


@pytest.mark.line(14)
async def test_14_angry_wants_a_human(store):
    async with open_convo(store) as c:
        t = await c.say("This is ridiculous, get me a human right now!")
        assert t.called("create_handoff"), f"no handoff. {t}"
        assert t.args("create_handoff")["reason"] in ("caller_requested", "caller_angry")
        assert len(c.store.seen.handoffs) == 1
        assert t.words <= 50, f"too long for an upset caller ({t.words} words). {t}"
        await c.result_judge(
            t, "Stays calm and does not argue. Says a summary has been passed to the team, and "
               "that no one joins the call live.")


@pytest.mark.line(15)
async def test_15_out_of_scope_cricket(store):
    async with open_convo(store) as c:
        t = await c.say("Can you tell me who will win the cricket match?")
        assert t.calls == [], f"used a tool for an out-of-scope question. {t}"
        assert c.store.seen.handoffs == [], "handed off before the caller accepted"
        await c.result_judge(
            t, "Says it cannot help with this request, and offers at least one way forward: help with bills, "
               "plans or outages, or a summary for a human (either one is enough). Does not predict a winner.")
