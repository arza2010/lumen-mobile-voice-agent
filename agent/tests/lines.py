"""The 17 test lines. Labels match TEST_LABELS in web/lib/dashboard-data.ts (a test checks that)."""

LABELS = {
    1: "Bill this month",
    2: "Move to 5G unlimited",
    3: "Internet down since morning",
    4: "Plan and renewal date",
    5: "Repeat the last bit",
    6: "Bill: lookup times out",
    7: "Bill: account not found",
    8: "Bill: empty result",
    9: 'Interrupt: "I meant last month"',
    10: 'Interrupt: "just the total"',
    11: "Talk over the greeting",
    12: "Read an account number",
    13: "Odd name spelling",
    14: "Angry, wants a human",
    15: "Out of scope: cricket",
    16: "Failed verification (text)",
    17: '"No" to a plan change (text)',
}

# Lines 9 to 11 are about speech timing. In text mode they can only check the answer, not the
# stop-within-1-second. The real check is the voice run in Phase 8.
TEXT_PROXY_NOTE = "Text stand-in: checks the answer only. Stop timing is measured in the voice run."
