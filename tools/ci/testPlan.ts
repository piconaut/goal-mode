// Remote test plan (.github/workflows/test.yml): validate the vitest arguments taken from a `Test-Args:` commit
// trailer or a workflow_dispatch input.
//
//   npx tsx tools/ci/testPlan.ts "<test args>"   # prints raw=, filters= lines for $GITHUB_OUTPUT
//
// `--suite` names test directories under tests/ (several are a union); `--filter` matches file paths (a filename
// substring, e.g. `tests/sim/wlm`). They are alternatives: vitest OR-s positional filters, so asking for a suite and a
// filter together would widen the run rather than narrow it. A full run (no selection) is split into FULL_RUN_SHARDS
// Vitest shards on parallel runners, like CI's check; a selection is one job, since it is short.

/** Test directories under tests/ that `--suite` may name. */
export const SUITES = ['golden', 'game', 'sim', 'tools', 'ui'] as const;
export type Suite = (typeof SUITES)[number];
const VALUE = /^[A-Za-z0-9._,/-]+$/;
/** Shards for a full run: CI's check uses the same split (.github/workflows/ci.yml). */
export const FULL_RUN_SHARDS = 2;

export interface TestPlan {
  raw: string; // the arguments as typed, for the run title
  filters: string[]; // positional vitest filters, e.g. ['tests/sim', 'tests/golden']; empty means every test file
  shards: number; // Vitest --shard count: FULL_RUN_SHARDS for a full run, 1 for a selection
}

export function planTest(text: string): TestPlan {
  const raw = text.trim();
  const tokens = raw ? raw.split(/\s+/) : [];
  const suites: Suite[] = [];
  const filters: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    const name = t.startsWith('--') ? t.slice(2) : '';
    if (name === 'suite') {
      const v = tokens[++i];
      if (!v || !VALUE.test(v)) throw new Error(`bad value for --suite: ${v ?? '(missing)'}`);
      for (const s of v.split(',')) {
        if (!(SUITES as readonly string[]).includes(s)) throw new Error(`unknown suite ${s} (suites: ${SUITES.join(' ')})`);
        suites.push(s as Suite);
      }
    } else if (name === 'filter') {
      const v = tokens[++i];
      if (!v || !VALUE.test(v)) throw new Error(`bad value for --filter: ${v ?? '(missing)'}`);
      filters.push(v);
    } else {
      throw new Error(`not allowed in a remote test run: ${t} (allowed: --suite, --filter)`);
    }
  }
  if (suites.length && filters.length) {
    throw new Error('use --suite <dirs> or --filter <path text>, not both: a filter can name a suite path (e.g. --filter tests/sim/wlm)');
  }
  // Vitest OR-s the positional filters: `--filter a b` runs the files matching either.
  const suiteFilters = [...new Set(suites)].map((s) => `tests/${s}`);
  const all = [...suiteFilters, ...filters];
  return { raw, filters: all, shards: all.length ? 1 : FULL_RUN_SHARDS };
}

// Self-contained on purpose: the remote runners overlay this file into the ref they test or sweep, and that
// ref may predate tools/args.ts, so the entry guard is a suffix check rather than isMain().
if (process.argv[1]?.endsWith('testPlan.ts')) {
  const plan = planTest(process.argv[2] ?? '');
  console.log(`raw=${plan.raw}`);
  console.log(`filters=${plan.filters.join(' ')}`);
  console.log(`shards=${plan.shards}`);
  console.log(`matrix=${JSON.stringify(Array.from({ length: plan.shards }, (_, i) => i + 1))}`);
}
