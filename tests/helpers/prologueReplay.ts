// One pass over the prologue's reference log per test run (CL-65, CL-66). Replaying the whole week costs about a minute
// on CI, so a file that needs the end state, a chapter start, the state at a step and the state before the scripted
// failure reads them all from the same pass instead of replaying the log for each. The first file to ask replays the
// log and writes the pass (v8-serialised, ~13 MB) to the run's directory from tests/setup/prologueCache.ts; the others
// wait for it and load it. The states are plain data that the game never mutates, so tests share them.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { inject } from 'vitest';
import { MIDWEST_PROLOGUE_GAME } from '../../src/content/prologue/game-prologue';
import type { applyGameCommand } from '../../src/game/commands';
import { currentStep } from '../../src/game/tutor/engine';
import { PROLOGUE_REFERENCE } from '../../src/game/tutor/reference';
import { replayStates } from '../../src/game/tutor/replay';
import type { RunState } from '../../src/game/types';

type Pending = Parameters<typeof applyGameCommand>[1];
export interface ReplayPoint {
  run: RunState;
  pending: Pending;
}

export interface ReferencePass {
  /** The state after the log's last entry. */
  end: ReplayPoint;
  /** The state at each `CHAPTER` marker, as `replayToChapter` returns it. */
  chapters: Map<string, ReplayPoint>;
  /** The first state in which each step is current. */
  steps: Map<string, RunState>;
  /** The state just before the log's `EXPECT_FAIL` entry (the scripted change failure). */
  beforeFail: ReplayPoint | null;
  /** The lowest engineer-hours left seen in each LIVE day. */
  minHoursLeft: Record<number, number>;
  /** The last chapter marker the log passed, and the day of its last state. */
  lastChapter: string;
  lastDay: number;
}

let PASS: ReferencePass | null = null;

/** How long a file waits for another file's replay before replaying the log itself. */
const WAIT_MS = 15 * 60_000;

const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function referencePass(): ReferencePass {
  if (PASS) return PASS;
  // Undefined when the global setup did not run (another config): the file replays the log for itself.
  const dir = inject('prologueCacheDir') as string | undefined;
  if (!dir) return (PASS = replayReference());
  const file = join(dir, 'reference-pass.bin');
  const read = () => (PASS = deserialize(readFileSync(file)) as ReferencePass);
  if (existsSync(file)) return read();
  let owner = true;
  try {
    mkdirSync(join(dir, 'lock'));
  } catch {
    owner = false;
  }
  const failed = join(dir, 'failed');
  if (owner) {
    try {
      PASS = replayReference();
    } catch (e) {
      // Tell the waiting files at once, so each fails on its own replay instead of waiting out WAIT_MS.
      writeFileSync(failed, '');
      throw e;
    }
    // Write then rename, so a waiting file never reads half a pass.
    writeFileSync(`${file}.${process.pid}`, serialize(PASS));
    renameSync(`${file}.${process.pid}`, file);
    return PASS;
  }
  for (const until = Date.now() + WAIT_MS; Date.now() < until && !existsSync(failed); sleep(250)) if (existsSync(file)) return read();
  // The owner's replay threw, died or is far too slow: replay rather than fail.
  return (PASS = replayReference());
}

function replayReference(): ReferencePass {
  const rules = MIDWEST_PROLOGUE_GAME.prologue!;
  const chapters = new Map<string, ReplayPoint>();
  const steps = new Map<string, RunState>();
  const minHoursLeft: Record<number, number> = {};
  let beforeFail: ReplayPoint | null = null;
  let prev: ReplayPoint | null = null;
  let last: ReplayPoint | null = null;
  let lastChapter = 'MON';
  for (const st of replayStates(PROLOGUE_REFERENCE)) {
    const point = { run: st.run, pending: st.pending };
    if (st.entry.kind === 'CHAPTER') {
      lastChapter = st.entry.id;
      if (st.entry.id && !chapters.has(st.entry.id)) chapters.set(st.entry.id, point);
    }
    if (st.entry.kind === 'EXPECT_FAIL' && !beforeFail) beforeFail = prev;
    const s = currentStep(st.run, rules)?.step;
    if (s && !steps.has(s.id)) steps.set(s.id, st.run);
    if (st.run.phase === 'LIVE') minHoursLeft[st.run.day] = Math.min(minHoursLeft[st.run.day] ?? Infinity, st.run.hoursLeft);
    prev = point;
    last = point;
  }
  return { end: last!, chapters, steps, beforeFail, minHoursLeft, lastChapter, lastDay: last!.run.day };
}
