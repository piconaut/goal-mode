// PRO-06: Friday 30 and the handover (docs/prologue-design.md §3.2, §5.5, §8.2, §8.3). The sim decides whether the
// script's claims are true: the runaway opens in F2's window with the truth the script expects, the abend pages at
// 01:40 and its restart clears it, the week's handover note is computed from the run, and the month's bill is real.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MIDWEST_PROLOGUE, MIDWEST_PROLOGUE_GAME } from '../../src/content/prologue/game-prologue';
import { PROLOGUE_CARDS } from '../../src/content/prologue/schedule';
import { MIDWEST_GAME } from '../../src/content/game-midwest';
import { MIDWEST } from '../../src/content/scenarios';
import type { RunState } from '../../src/game/types';
import { applyGameCommand } from '../../src/game/commands';
import { advance, continueEndless, newRun } from '../../src/game/run';
import { currentStep, tutorNote } from '../../src/game/tutor/engine';
import { beatTick } from '../../src/game/tutor/engine';
import { PROLOGUE_REFERENCE } from '../../src/game/tutor/reference';
import { backoutList } from '../../src/game/tutor/backout';
import { handoverNote } from '../../src/game/tutor/handover';
import { holds } from '../../src/game/tutor/predicates';
import { EMPTY_CAREER, PROLOGUE_XP, recordPrologue } from '../../src/game/career';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../src/sim/core/units';
import { applyPlayCommand, type PlayFile } from '../../tools/playCore';
import { SAVE_VERSION } from '../../src/game/runFile';
import { referencePass } from '../helpers/prologueReplay';

const game = MIDWEST_PROLOGUE_GAME;
const rules = game.prologue!;
const seed = PROLOGUE_REFERENCE.seed;
/** A normal Day 1's state hash, taken before the prologue is ever replayed in this file (the isolation check below). */
const hash = (r: RunState) => createHash('sha256').update(JSON.stringify(r)).digest('hex').slice(0, 16);
const DAY1_BEFORE = hash(newRun(MIDWEST, MIDWEST_GAME, seed));

/** The reference week's end and the state where each named step is current, from this file's one pass over the log
 *  (CL-65). */
const endRun = (): RunState => referencePass().end.run;
const atStep = (id: string): RunState => referencePass().steps.get(id)!;

const send = (r: RunState, c: Parameters<typeof applyGameCommand>[2]): { run: RunState; ok: boolean; message: string } => {
  const out = applyGameCommand(r, null, c, game, MIDWEST_PROLOGUE);
  return { run: out.run, ok: out.ok, message: out.message };
};

describe('Friday, the cards and the beats (PRO-06, §5.5)', () => {
  it('schedules the runaway at 09:30 and the abend in Friday\'s night at 01:40', () => {
    expect(PROLOGUE_CARDS).toEqual([
      expect.objectContaining({ card: 'CAMPAIGN', day: 1, at: '11:00' }),
      expect.objectContaining({ card: 'POWER_CAP', day: 2, at: '12:27', durationHours: 4 / 60 }),
      expect.objectContaining({ card: 'CICS_SOS', day: 3, at: '10:00' }),
      expect.objectContaining({ card: 'RUNAWAY', day: 4, at: '09:30' }),
      expect.objectContaining({ card: 'JOB_ABEND', day: 4, at: '01:40' }),
    ]);
    const fri = rules.chapters.find((c) => c.id === 'FRI')!;
    expect(fri.day).toBe(4);
    // F5 opens ten minutes after the page, inside Friday's night (the 01:40 of the next calendar day).
    const f5 = fri.beats.find((b) => b.id === 'F5')!;
    expect(beatTick(f5)).toBe(4 * TICKS_PER_DAY + 19 * TICKS_PER_HOUR + 50 * 6);
    // The review beats share Saturday's 06:00: the month closed at midnight, and the handover ends the week.
    for (const id of ['F3', 'F6', 'F7']) expect(beatTick(fri.beats.find((b) => b.id === id)!)).toBe(5 * TICKS_PER_DAY);
    expect(fri.beats.find((b) => b.id === 'F7')!.endRun).toBe(true);
    expect(fri.beats.find((b) => b.id === 'F7')!.handover).toBe(true);
  });

  it('the runaway opens in F2\'s window with the truth the script expects', () => {
    const r = endRun();
    const e = rules.rcaExpect!.find((x) => x.chapter === 'FRI')!;
    const inc = r.incidents.find((i) => i.day === 4 && i.truth.trigger === 'RUNAWAY_WORK')!;
    expect({ mechanism: inc.truth.mechanism, trigger: inc.truth.trigger }).toEqual({ mechanism: e.mechanism, trigger: e.trigger });
    expect([...inc.truth.accepted!.mechanisms].sort()).toEqual([...e.accepted.mechanisms].sort());
    expect([...inc.truth.accepted!.triggers].sort()).toEqual([...e.accepted.triggers].sort());
    // F2 opens at 10:15, after the card's 09:30 start. Incidents are dated to the hour they opened in, so the
    // incident starts in 09:00's hour and is open before the beat.
    expect(inc.startTick).toBeGreaterThanOrEqual(4 * TICKS_PER_DAY + 3 * TICKS_PER_HOUR);
    expect(inc.startTick).toBeLessThanOrEqual(4 * TICKS_PER_DAY + 4 * TICKS_PER_HOUR);
  }, 300_000);

  it('the abend is a critical job, restarted clears it, and the page is a beat at 01:50', () => {
    const before = atStep('F5.restart');
    const abended = before.sim.batch.jobs.filter((j) => j.status === 'ABENDED');
    expect(abended).toHaveLength(1);
    expect(abended[0]!.def.critical).toBe(true);
    expect(holds(before, { id: 'jobRestarted' })).toBe(false);
    const out = send(before, { kind: 'RESTART', name: abended[0]!.def.name });
    expect(out.ok, out.message).toBe(true);
    const after = advance(out.run, MIDWEST_PROLOGUE, game, 2);
    expect(holds(after, { id: 'jobRestarted' })).toBe(true);
    expect(currentStep(after, rules)?.step?.id).not.toBe('F5.restart');
  }, 300_000);

  it('the what-if runs headlessly, prints the comparison, and completes F1\'s step', () => {
    const r = atStep('F1.whatif');
    const file: PlayFile = { version: SAVE_VERSION, run: r, pendingPolicy: null, log: [] };
    const out = applyPlayCommand(file, { cmd: 'whatif', label: 'no extra changes' });
    expect(out.ok, out.text).toBe(true);
    expect(out.text).toContain('What-if "no extra changes"');
    expect(out.text).toMatch(/as planned: SLA hours missed \d+.*\n {2}proposed:/s);
    expect(out.file.run.tutor!.done).toContain('F1.whatif');
    // It costs the engineer-hour and pays the Insight the tool pays per run.
    expect(out.file.run.hoursLeft).toBe(r.hoursLeft - 1);
    expect(out.file.run.insight).toBe(r.insight + 2);
  }, 300_000);

  it('the what-if completes F1\'s step through Ruth\'s note, as the worker sends it', () => {
    const r = atStep('F1.whatif');
    const after = tutorNote(r, rules, 'whatif', 'no extra changes');
    expect(after.tutor!.done).toContain('F1.whatif');
  }, 300_000);
});

describe('the reference week ends at the handover (PRO-06, §5.5 F6–F7)', () => {
  it('completes the script, ends in VICTORY with the prologue\'s own text, and skips only the stated steps', () => {
    const r = endRun();
    expect(r.phase).toBe('VICTORY');
    expect(r.endReason).toBe(rules.end!.reason);
    expect(r.endReason).not.toContain('Quarter closed');
    expect(r.tutor!.done.filter((d) => d.startsWith('skipped:')).sort()).toEqual(
      ['skipped:F1.undo', 'skipped:H1.undo', 'skipped:H3.undo', 'skipped:W1.fix', 'skipped:W1.raise'].sort(),
    );
  }, 300_000);

  it('cannot be continued as an endless run: the handover is the end', () => {
    const r = continueEndless(endRun(), game);
    expect(r.phase).toBe('VICTORY');
    expect(r.endlessFromDay).toBeUndefined();
  }, 300_000);

  it('leaves an empty back-out list and a handover note that says so', () => {
    const r = endRun();
    expect(backoutList(r, MIDWEST)).toEqual([]);
    const note = r.inbox.find((m) => m.from === 'Ruth' && m.subject === 'Handover notes')!;
    expect(note).toBeDefined();
    expect(note.body).toContain('Nothing left in. Good.');
    expect(note.body).toContain('Three habits');
    expect(note.body).toContain('never got round to');
    // The two flaws it names are F6 and F9, which Story fixes at the start and the week does not (design §3.2).
    expect(note.body).not.toContain('F7');
    expect(note.body).not.toContain('F8');
    expect(note.body).not.toContain('F11');
  }, 300_000);

  it('names a change left in, computed from the run against Day 1', () => {
    const end = endRun();
    const lpars = end.sim.config.lpars.map((l) => (l.id === 'PROD1' ? { ...l, memoryGb: l.memoryGb + 16 } : l));
    const changed = { ...end, sim: { ...end.sim, config: { ...end.sim.config, lpars } } };
    const body = handoverNote(changed);
    expect(body).toContain('LPAR PROD1 memoryGb');
    expect(body).not.toContain('Nothing left in. Good.');
    expect(backoutList(changed, MIDWEST)).toHaveLength(1);
  }, 300_000);

  it('reports the most recent nonzero CF02 sync time from RMF, and makes no numeric claim without a sample', () => {
    const run = endRun();
    const intervals = run.sim.rmf.intervals;
    const reading = [...intervals].reverse().flatMap((iv) => iv.cf.filter((row) => row.lparId === 'CF02' && row.syncUs > 0))[0];
    expect(reading).toBeDefined();
    const body = handoverNote(run);
    expect(body).toContain(reading!.syncUs.toFixed(1));
    expect(body).toMatch(/CF02[\s\S]*?\d+\.\d\s*µs/i);
    expect(run.inbox.find((m) => m.from === 'Ruth' && m.subject === 'Handover notes')!.body).toBe(body);

    // Add a later zero: it must not mask the latest actual measurement.
    const last = intervals.at(-1)!;
    const sample = { ...last, cf: last.cf.map((row) => row.lparId === 'CF02' ? { ...row, syncUs: 123.46 } : row) };
    const zero = { ...last, cf: last.cf.map((row) => row.lparId === 'CF02' ? { ...row, syncUs: 0 } : row) };
    const withZero = { ...run, sim: { ...run.sim, rmf: { ...run.sim.rmf, intervals: [...intervals, sample, zero] } } };
    expect(handoverNote(withZero)).toContain('123.5 µs');
    const empty = { ...run, sim: { ...run.sim, rmf: { ...run.sim.rmf, intervals: intervals.map((iv) => ({ ...iv, cf: iv.cf.filter((row) => row.lparId !== 'CF02') })) } } };
    expect(handoverNote(empty)).not.toMatch(/\d+(?:\.\d+)?\s*µs/);
  }, 300_000);

  it('the month\'s bill exists, is under the budget, and its peak is the week\'s', () => {
    const r = endRun();
    const bill = r.sim.cost.bills.at(-1)!;
    expect(bill).toBeDefined();
    expect(bill.total).toBeLessThan(game.opexBudgetMonthly);
    const zos = bill.lines.find((l) => l.product === 'ZOS')!;
    // The runaway runs 09:30–14:30 on Friday; its 4-hour average sets the month's peak at 14:00 (§8.4, measured).
    expect(zos.peakTick).toBe(4 * TICKS_PER_DAY + 8 * TICKS_PER_HOUR);
    expect(zos.peakMsu).toBeGreaterThan(1037); // the seeded peak
  }, 300_000);

  it('Ruth\'s licences are on for the week and gone on Day 1', () => {
    const r = endRun();
    for (const id of ['CAP_PLANNER', 'WHAT_IF', 'ALERTS', 'AUTOMATION', 'AIOPS']) expect(r.tools, id).toContain(id);
    // The cost centre closes with the month: a normal run starts with 15 Insight and nothing bought (design §8.2).
    const day1 = newRun(MIDWEST, MIDWEST_GAME, seed);
    expect(day1.tools).toEqual([]);
    expect(day1.insight).toBe(15);
    expect(day1.tutor).toBeUndefined();
    // The whole day-0 run (not only its sim) is identical to one started before the prologue was ever replayed.
    expect(hash(day1)).toBe(DAY1_BEFORE);
  }, 300_000);
});

describe('the career reward and the week\'s coverage (PRO-06, §8.3)', () => {
  it('pays 50 XP once, and does not count as a main-game run', () => {
    const first = recordPrologue(EMPTY_CAREER);
    expect(first.awarded).toBe(PROLOGUE_XP);
    expect(first.career.xp).toBe(50);
    expect(first.career.runs).toBe(0);
    const again = recordPrologue(first.career);
    expect(again.awarded).toBe(0);
    expect(again.career.xp).toBe(50);
  });

  it('targets every Friday view and Change Desk section §9 names', () => {
    const targets = new Set(
      rules.chapters
        .filter((c) => c.id === 'FRI')
        .flatMap((c) => c.beats.flatMap((b) => b.steps.map((s) => s.target).filter((t): t is string => !!t))),
    );
    for (const t of ['tab.console', 'tab.monitor', 'tab.reports', 'tab.finance', 'tab.analytics', 'tab.inbox', 'tab.codex', 'changes.cics', 'changes.ops', 'changes.projects']) {
      expect([...targets], t).toContain(t);
    }
    // Every step has an action the engine can finish: no step is left to the UI alone.
    for (const c of rules.chapters.filter((x) => x.id === 'FRI'))
      for (const b of c.beats)
        for (const s of b.steps)
          expect(['ack', 'noted', 'undoDone', 'undoPending', 'anyOf', 'rcaFiledToday', 'jobRestarted', 'phase', 'cardEnded'], s.id).toContain(s.done.id);
  });

  it('stops the clock at each Friday beat, in order', () => {
    const beats = rules.chapters.find((c) => c.id === 'FRI')!.beats.map((b) => b.id);
    expect(beats).toEqual(['F1', 'F2', 'F4', 'F5', 'F3', 'F6', 'F7']);
  });
});
