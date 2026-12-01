// Test shards balanced by duration (CI's check and `npm run test:remote` run Vitest with --shard): Vitest's own split
// is by path hash, which put about two thirds of the suite's time in one of two shards. tests/setup/shardSequencer.ts
// splits with balanceShards() instead, using the per-file seconds in tests/shard-weights.json.
//
//   npx tsx tools/ci/shardBalance.ts <report.json>... > tests/shard-weights.json
//
// regenerates the weights from Vitest JSON reports, e.g. a remote test run's shard artifacts (test-shard-n). Stale
// weights only cost balance: every file is still in exactly one shard, and a file with no weight counts as the median.
import { readFileSync } from 'node:fs';

/** The files of each of `count` shards: heaviest first, each to the shard with the least time so far (ties to the
 *  lower index), so every shard job computes the same split from the same file list. */
export function balanceShards(paths: string[], weights: Record<string, number>, count: number): string[][] {
  const known = Object.values(weights).sort((a, b) => a - b);
  const median = known.length ? known[Math.floor(known.length / 2)]! : 1;
  const weightOf = (p: string) => weights[p] ?? median;
  const order = [...new Set(paths)].sort((a, b) => weightOf(b) - weightOf(a) || (a < b ? -1 : a > b ? 1 : 0));
  const shards = Array.from({ length: count }, () => ({ files: [] as string[], load: 0 }));
  for (const p of order) {
    let best = 0;
    for (let i = 1; i < count; i++) if (shards[i]!.load < shards[best]!.load) best = i;
    shards[best]!.files.push(p);
    shards[best]!.load += weightOf(p);
  }
  return shards.map((s) => s.files);
}

interface Report {
  testResults?: { name?: string; startTime?: number; endTime?: number }[];
}

/** Whole seconds per test file (at least 1), keyed by the path relative to `root`, from Vitest JSON reports. */
export function weightsFromReports(reports: Report[], root: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of reports) {
    for (const f of r.testResults ?? []) {
      if (!f.name || f.startTime === undefined || f.endTime === undefined) continue;
      const path = f.name.startsWith(`${root}/`) ? f.name.slice(root.length + 1) : f.name;
      out[path] = Math.max(1, Math.round((f.endTime - f.startTime) / 1000));
    }
  }
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]!]));
}

if (process.argv[1]?.endsWith('shardBalance.ts')) {
  const files = process.argv.slice(2);
  if (!files.length) throw new Error('usage: shardBalance.ts <report.json>...');
  const reports = files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as Report);
  // The runner's checkout path: the common prefix of the report's file names up to `/tests/`.
  const first = reports.flatMap((r) => r.testResults ?? []).find((f) => f.name?.includes('/tests/'))?.name ?? '';
  const root = first.slice(0, first.indexOf('/tests/'));
  console.log(JSON.stringify(weightsFromReports(reports, root), null, 2));
}
