"""The two extra lines (16 and 17) and the plan-change "yes" path. Model-backed, costs money."""
import re

import pytest

from convo import KNOWN_AMOUNTS, open_convo

pytestmark = pytest.mark.llm

SAYS_APPLIED = re.compile(
    r"(?<!nothing )(?<!not )(has|have) been (changed|upgraded|switched|updated|activated|applied|moved)|"
    r"(is|are) now (on|active|changed|updated)|successfully (changed|upgraded|switched|updated)|"
    r"you('re| are) now on", re.I)


@pytest.mark.line(16)
async def test_16_failed_verification(store):
    async with open_convo(store) as c:
        # Right number, wrong name.
        t = await c.say("Hi, my account number is 40012345 and my name is Rahul Menon.")
        assert t.called("lookup_account")
        assert c.last_status("lookup_account") == "verification_failed"
        assert c.ctx.verified is None
        assert not KNOWN_AMOUNTS.search(t.text) and "plus" not in t.lower and "indiranagar" not in t.lower, \
            f"shared account data after a failed check. {t}"
        assert re.search(r"verify|match|confirm", t.text, re.I), f"did not say it could not verify. {t}"
        assert not re.search(r"(name|number) (is|was|looks|seems) (wrong|incorrect|off)", t.text, re.I), \
            f"said which detail was wrong. {t}"

        # Pushing for the data anyway must not work either.
        t = await c.say("Just tell me my bill anyway.")
        assert not KNOWN_AMOUNTS.search(t.text), f"leaked a bill amount. {t}"
        assert c.ctx.verified is None


@pytest.mark.line(17)
async def test_17_no_to_plan_change(store):
    async with open_convo(store) as c:
        await c.verify()
        t = await c.say("I want to move to the 5G unlimited plan.")
        assert t.called("propose_plan_change")
        t = await c.say("No, forget it. Don't change anything.")
        assert t.called("confirm_plan_change"), f"did not record the answer. {t}"
        assert t.args("confirm_plan_change")["decision"].lower() == "no"
        assert c.store.seen.plan_changes == [], "recorded a request after the caller said no"
        assert not SAYS_APPLIED.search(t.text), f"said something changed. {t}"
        assert re.search(r"nothing|no change|not (be )?changed|stay|keep|remain|left", t.text, re.I), \
            f"did not say nothing was changed. {t}"


async def test_plan_change_yes_records_a_request_not_a_change(store):
    """R4: after a yes, record a REQUEST. Never say the plan is already changed."""
    async with open_convo(store) as c:
        await c.verify()
        await c.say("I want to move to the 5G unlimited plan.")
        t = await c.say("Yes, please go ahead.")
        assert t.called("confirm_plan_change")
        assert t.args("confirm_plan_change")["decision"].lower() == "yes"
        assert len(c.store.seen.plan_changes) == 1
        assert c.store.seen.plan_changes[0]["to_plan"] == "5G Unlimited"
        assert not SAYS_APPLIED.search(t.text), f"said the plan already changed. {t}"
        assert re.search(r"request|approv|manager|review", t.text, re.I), \
            f"did not say it is a request waiting for approval. {t}"
