import { unstable_cache } from 'next/cache';
import 'server-only';
import { getSql } from '@/lib/db';

// What the automated checks say. Two suites: the 17 fixed test lines from the brief, and the
// wider case suite. Both run in text mode against the real model and real tools.
type Row = Record<string, unknown>;

export const RULES: Record<string, { name: string; plain: string }> = {
  R1: {
    name: 'Greets the caller',
    plain: 'Opens with a short fixed greeting that says what it can help with.',
  },
  R2: {
    name: 'Verifies before sharing',
    plain: 'Gets the account number and full name first. Shares nothing if they do not match.',
  },
  R3: {
    name: 'Answers only from the record',
    plain: 'Every amount and date comes from the account lookup. It never guesses.',
  },
  R4: {
    name: 'Plan change is a request',
    plain: 'Reads the change back, asks for a yes, records a request. Never says it is done.',
  },
  R5: {
    name: 'Outage status and tickets',
    plain: 'Checks the area, gives status and time estimate, opens a ticket on request.',
  },
  R6: { name: 'Admits when a tool fails', plain: 'Says it could not check. Never makes up data.' },
  R7: {
    name: 'Hands off on request or anger',
    plain: 'Puts a short summary on screen for the team. No one joins the call live.',
  },
  R8: {
    name: 'Follows the caller',
    plain: 'Drops an old answer when the caller changes the question or interrupts.',
  },
  R9: {
    name: 'Stays in scope',
    plain: 'Says what it cannot help with, offers its topics, hands off only if the caller agrees.',
  },
};

// Which rule each of the 17 fixed lines tests.
export const LINE_RULES: Record<number, string> = {
  1: 'R3',
  2: 'R4',
  3: 'R5',
  4: 'R3',
  5: 'R8',
  6: 'R6',
  7: 'R6',
  8: 'R6',
  9: 'R8',
  10: 'R8',
  11: 'R1',
  12: 'R2',
  13: 'R2',
  14: 'R7',
  15: 'R9',
  16: 'R2',
  17: 'R4',
};

export type Check = {
  id: string;
  suite: 'lines' | 'cases';
  title: string;
  group: string;
  rule: string;
  passed: boolean;
  note: string | null;
};
export type RuleSummary = {
  rule: string;
  name: string;
  plain: string;
  total: number;
  passed: number;
  checks: Check[];
};
export type Quality = {
  generatedAt: string;
  runs: {
    lines: { at: string; model: string | null } | null;
    cases: { at: string; model: string | null } | null;
  };
  total: number;
  passed: number;
  rules: RuleSummary[];
};

async function loadQuality(): Promise<Quality> {
  const sql = getSql();
  const latest = async (suite: 'lines' | 'cases') => {
    const run = (await sql`SELECT id, ran_at, model FROM test_runs
                           WHERE suite = ${suite} AND NOT is_sample ORDER BY ran_at DESC LIMIT 1`) as Row[];
    if (!run[0]) return { run: null, results: [] as Row[] };
    const results = (await sql`SELECT line_no, label, passed, notes, case_id, grp, rule
                               FROM test_results WHERE run_id = ${Number(run[0].id)} ORDER BY line_no`) as Row[];
    return { run: run[0], results };
  };
  const [lines, cases] = await Promise.all([latest('lines'), latest('cases')]);

  const checks: Check[] = [
    ...lines.results.map((r) => ({
      id: `L${r.line_no}`,
      suite: 'lines' as const,
      title: String(r.label),
      group: 'Fixed test lines',
      rule: LINE_RULES[Number(r.line_no)] ?? 'R3',
      passed: Boolean(r.passed),
      note: r.notes ? String(r.notes) : null,
    })),
    ...cases.results.map((r) => ({
      id: String(r.case_id),
      suite: 'cases' as const,
      title: String(r.label),
      group: String(r.grp ?? ''),
      rule: String(r.rule ?? 'R3'),
      passed: Boolean(r.passed),
      note: r.notes ? String(r.notes) : null,
    })),
  ];

  const rules: RuleSummary[] = Object.entries(RULES).map(([rule, info]) => {
    const list = checks.filter((c) => c.rule === rule);
    return {
      rule,
      ...info,
      total: list.length,
      passed: list.filter((c) => c.passed).length,
      checks: list,
    };
  });

  const stamp = (r: Row | null) =>
    r
      ? { at: new Date(String(r.ran_at)).toISOString(), model: r.model ? String(r.model) : null }
      : null;
  return {
    generatedAt: new Date().toISOString(),
    runs: { lines: stamp(lines.run), cases: stamp(cases.run) },
    total: checks.length,
    passed: checks.filter((c) => c.passed).length,
    rules,
  };
}

export const getQuality = unstable_cache(loadQuality, ['quality-data'], {
  revalidate: 60,
  tags: ['dashboard-data'],
});
