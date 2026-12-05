// Public mock callers, shown on the caller screen so a visitor knows what to say.
// Mock data only. These mirror agent/data/accounts.json; a free test in
// agent/tests/test_agent_wiring.py fails if the two drift apart.
export const DEMO_CALLERS = [
  { number: '40012345', name: 'Priya Nair', note: 'Lumen Plus 50GB, Indiranagar' },
  { number: '40023456', name: 'Rahul Menon', note: 'Lumen Basic 10GB, Whitefield' },
  {
    number: '40034567',
    name: 'Lakshmi Venkataraghavan',
    note: 'Family Share, an unusual name to spell',
  },
  { number: '40045678', name: 'Tenzin Wangchuk', note: 'Lumen Basic 10GB, Koramangala' },
  { number: '40056789', name: 'Meera Iyer', note: 'Lumen Plus 50GB, HSR Layout' },
] as const;

// Any name works with these numbers. They make the lookup fail on purpose.
export const FAILURE_NUMBERS = [
  { number: '99999001', effect: 'the lookup times out' },
  { number: '99999002', effect: 'account not found' },
  { number: '99999003', effect: 'the lookup returns no record' },
] as const;

export const THINGS_TO_SAY = [
  'What is my bill this month?',
  'I want to move to the 5G Unlimited plan.',
  'My internet is down in Indiranagar.',
  'Get me a human.',
  'Who will win the cricket match?',
] as const;

// The situations on the caller screen. Each one says who you are and what to say, so a first-time
// visitor never has to guess an account number. who is null when no account is needed.
export type Scenario = {
  id: string;
  title: string;
  blurb: string;
  who: { number: string; name: string } | null;
  say: string[];
  result: string;
  /** The steps the call should take, in order. Shown on the intro screen as a short path. */
  path: string[];
};

export const SCENARIOS: Scenario[] = [
  {
    id: 'bill',
    title: 'Check my bill',
    blurb: 'Asks for your bill and renewal date.',
    who: { number: '40012345', name: 'Priya Nair' },
    say: ['What is my bill this month?', 'And when does my plan renew?'],
    result: 'It verifies you first, then reads the amount from the account.',
    path: ['Verify you', 'Look up the account', 'Read the amount', 'Log the call'],
  },
  {
    id: 'outage',
    title: 'My internet is down',
    blurb: 'Reports a network problem in an area.',
    who: null,
    say: ['My internet is down in Indiranagar.', 'Yes, please open a ticket.'],
    result: 'It checks the area, gives the status and opens a ticket. No login needed.',
    path: ['Ask the area', 'Check the outage list', 'Open a ticket', 'Log the call'],
  },
  {
    id: 'plan',
    title: 'Change my plan',
    blurb: 'Asks to move to a faster plan.',
    who: { number: '40056789', name: 'Meera Iyer' },
    say: ['I want to move to the 5G Unlimited plan.', 'Yes, go ahead.'],
    result: 'It records a request for a manager to approve. It never says the plan changed.',
    path: [
      'Verify you',
      'Read the plan back',
      'You confirm',
      'Record a request',
      'A manager decides',
    ],
  },
  {
    id: 'person',
    title: 'I want a person',
    blurb: 'Gets upset and asks for a human.',
    who: { number: '40023456', name: 'Rahul Menon' },
    say: ['This is ridiculous. Get me a human right now.'],
    result: 'It puts a summary on screen for the team. No one joins the call live.',
    path: ['Hear that you are upset', 'Write a summary', 'Team reads it on screen'],
  },
  {
    id: 'name',
    title: 'A long name',
    blurb: 'Tests how it handles a hard-to-spell surname.',
    who: { number: '40034567', name: 'Lakshmi Venkataraghavan' },
    say: ['What was my bill last month?'],
    result: 'It spells the surname back before it looks anything up.',
    path: ['Ask name and number', 'Spell the surname back', 'Verify you', 'Read the amount'],
  },
  {
    id: 'fail',
    title: 'The lookup breaks',
    blurb: 'The system it relies on stops answering.',
    who: { number: '99999001', name: 'Priya Nair' },
    say: ['What is my bill this month?'],
    result: 'It says it could not check right now. It never makes up an amount.',
    path: ['Verify you', 'The lookup fails', 'Say it could not check', 'Invent nothing'],
  },
  {
    id: 'off',
    title: 'Ask something else',
    blurb: 'Asks a question outside its job.',
    who: null,
    say: ['Who will win the cricket match tonight?'],
    result: 'It says it cannot help with that, and offers what it can do.',
    path: ['Hear the question', 'Say it is outside its job', 'Offer topics or a person'],
  },
];
