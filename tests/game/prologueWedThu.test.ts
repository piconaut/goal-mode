// PRO-05: Wednesday 28 and Thursday 29 (docs/prologue-design.md §5.3–§5.4, §8.4, §11.5). The sim decides whether the
// script's claims are true: the cooling fault and the CICS storage leak open in their beats with the expected truth,
// the reference route completes every step and undoes its changes, the undo beats fire when the player left a change
// in, and the seeded month's bill behaves as §8.4 says.
import { describe, expect, it } from 'vitest';
import { MIDWEST_PROLOGUE, MIDWEST_PROLOGUE_GAME } from '../../src/content/prologue/game-prologue';
import { PROLOGUE_CARDS } from '../../src/content/prologue/schedule';
import { prologueCost } from '../../src/content/prologue/cost';
import { BASEPOL } from '../../src/content/wlm/basepol';
import { PROOF } from '../../src/content/evidence';
import { MIDWEST } from '../../src/content/scenarios';
import type { GameContent } from '../../src/content/types';
import { applyGameCommand } from '../../src/game/commands';
import { addPin, judgeEvidence } from '../../src/game/evidence';
import { buildMon3 } from '../../src/game/mon3';
import { judgeProof } from '../../src/game/proof';
import { advance, newRun, startDay } from '../../src/game/run';
import { currentStep } from '../../src/game/tutor/engine';
import { holds } from '../../src/game/tutor/predicates';
import { PROLOGUE_REFERENCE } from '../../src/game/tutor/reference';
import { captureUndo, undoPendingKeys } from '../../src/game/tutor/undo';
import type { RunState } from '../../src/game/types';
import { newCost } from '../../src/sim/cost/mlc';
import { financeView } from '../../src/game/finance';
import { expireToolTrials, grantToolTrial } from '../../src/game/tools';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../src/sim/core/units';
import { referencePass } from '../helpers/prologueReplay';

const game = MIDWEST_PROLOGUE_GAME;
const rules = game.prologue!;
const seed = PROLOGUE_REFERENCE.seed;

const simOnly = (g: GameContent = game): RunState => ({ ...newRun(MIDWEST_PROLOGUE, g, seed), tutor: undefined });

/** The end of the reference week, from this file's one pass over the log (CL-65). */
const endRun = (): RunState => referencePass().end.run;

/** The state after each played day (no draft), per game variant: `playDays(4)` continues from `playDays(3)`'s state
 *  instead of replaying the first three days again (CL-65). */
const DAYS = new Map<string, RunState[]>();

/** Advance whole days, choosing no draft, then leave the run in the next day's briefing. `variant` names `g` in the
 *  cache: the same name must always mean the same content. */
function playDays(days: number, g: GameContent = game, variant = 'prologue'): RunState {
  let done = DAYS.get(variant);
  if (!done) DAYS.set(variant, (done = []));
  while (done.length < days) {
    let r: RunState;
    if (done.length === 0) r = startDay(simOnly(g), g);
    else {
      const draft = applyGameCommand(done.at(-1)!, null, { kind: 'DRAFT', optionId: null }, g, MIDWEST_PROLOGUE);
      expect(draft.ok, draft.message).toBe(true);
      r = { ...startDay(draft.run, g), tutor: undefined };
    }
    r = advance(r, MIDWEST_PROLOGUE, g, TICKS_PER_DAY);
    done.push({ ...r, tutor: undefined });
  }
  return done[days - 1]!;
}

/** The prologue's content without Ruth's cap and the scheduled cards: a quiet plant. */
const QUIET: GameContent = { ...game, startingCommands: [], scheduledCards: [] };

const expectOf = (chapter: string) => rules.rcaExpect!.find((e) => e.chapter === chapter)!;

describe('Wednesday and Thursday, do nothing (PRO-05)', () => {
  it('schedules the cooling fault and the CICS leak at their designed times', () => {
    expect(PROLOGUE_CARDS).toEqual([
      expect.objectContaining({ card: 'CAMPAIGN', day: 1, at: '11:00' }),
      expect.objectContaining({ card: 'POWER_CAP', day: 2, at: '12:00' }),
      expect.objectContaining({ card: 'CICS_SOS', day: 3, at: '10:00' }),
      expect.objectContaining({ card: 'RUNAWAY', day: 4, at: '09:30' }),
      expect.objectContaining({ card: 'JOB_ABEND', day: 4, at: '01:40' }),
    ]);
  });

  it('Wednesday\'s cooling fault opens in W4\'s window with the truth the script expects', () => {
    const r = playDays(3);
    const day2 = r.incidents.filter((i) => i.day === 2 && i.truth.cause === 'POWER_CAP@2');
    expect(day2.length).toBeGreaterThan(0);
    // The card starts at 12:00 and the beat opens at 12:20, so the window is the same hour.
    const open = 2 * TICKS_PER_DAY + 6 * TICKS_PER_HOUR;
    for (const i of day2) expect(i.startTick).toBeGreaterThanOrEqual(open);
    for (const i of day2) expect(i.startTick).toBeLessThan(open + TICKS_PER_HOUR);
    const e = expectOf('WED');
    const filed = day2.find((i) => i.workloadId === 'CARDAUTH')!;
    expect({ mechanism: filed.truth.mechanism, trigger: filed.truth.trigger }).toEqual({ mechanism: e.mechanism, trigger: e.trigger });
    expect([...filed.truth.accepted!.mechanisms].sort()).toEqual([...e.accepted.mechanisms].sort());
    // Retail and Cards both break: a smaller machine, not one person's work.
    expect(day2.map((i) => i.workloadId)).toEqual(expect.arrayContaining(['MOBILE', 'CARDAUTH']));
  }, 240_000);

  it('Thursday\'s CICS storage leak opens in H2\'s window with the truth the script expects', () => {
    const r = playDays(4);
    const day3 = r.incidents.filter((i) => i.day === 3 && i.truth.cause === 'CICS_SOS@3');
    expect(day3.length).toBeGreaterThan(0);
    const open = 3 * TICKS_PER_DAY + 5 * TICKS_PER_HOUR; // 11:00, the hour the leak reaches the SLA
    for (const i of day3) {
      expect(i.startTick).toBeGreaterThanOrEqual(open);
      expect(i.startTick).toBeLessThan(open + TICKS_PER_HOUR);
    }
    const e = expectOf('THU');
    expect({ mechanism: day3[0]!.truth.mechanism, trigger: day3[0]!.truth.trigger }).toEqual({ mechanism: e.mechanism, trigger: e.trigger });
    expect([...day3[0]!.truth.accepted!.mechanisms].sort()).toEqual([...e.accepted.mechanisms].sort());
    expect(day3[0]!.truth.accepted!.triggers).toEqual(e.accepted.triggers);
  }, 180_000);
});

describe('the reference route through Wednesday and Thursday (PRO-05)', () => {
  it('completes every step, spends at most six of the eight hours a day, and ends with BASEPOL and the plant as it started', () => {
    const pass = referencePass();
    expect(pass.lastDay).toBe(4);
    // Every scripted change is either done or skipped for a stated reason; nothing was left hanging. PRO-06's log
    // plays Friday and ends at the handover, in the review after the month closed.
    expect(pass.lastChapter).toBe('FRI');
    const r = pass.end.run;
    const skipped = r.tutor!.done.filter((d) => d.startsWith('skipped:')).sort();
    expect(skipped).toEqual(['skipped:F1.undo', 'skipped:H1.undo', 'skipped:H3.undo', 'skipped:W1.fix', 'skipped:W1.raise'].sort());
    for (const [d, h] of Object.entries(pass.minHoursLeft)) expect(h, `day ${d}`).toBeGreaterThanOrEqual(2);

    const def = r.sim.wlm.definition;
    const strip = (d: typeof BASEPOL) => ({ classes: d.classes, reportClasses: d.reportClasses, resourceGroups: d.resourceGroups, subsystems: d.subsystems });
    expect(strip(def)).toEqual(strip(BASEPOL));
    expect(r.sim.config.lpars.find((l) => l.id === 'DEVT')!.pools[0]!.weight).toBe(100);
    expect(r.sim.config.cics.filter((c) => c.lparId === 'PROD2').map((c) => [c.name, c.maxTasks, c.edsaLimitMb ?? null])).toEqual([
      ['CICSAOR2', 200, null],
      ['CICSAOR4', 200, null],
    ]);
    const plain = newRun(MIDWEST_PROLOGUE, QUIET, seed);
    expect(r.sim.routing).toEqual(plain.sim.routing);
    // No temporary fix is left behind: the back-out list sees no difference from a fresh plant.
    expect(r.tutor!.undoBase).toBeTruthy();
    expect(undoPendingKeys(r, 'hardware')).toEqual([]);
    expect(undoPendingKeys(r, 'cics')).toEqual([]);
  }, 180_000);

  it('lends the two subsystem tools on Ruth\'s cost centre, with an expiry, and the CICS answer arrives', () => {
    const r = endRun();
    expect(r.tools).toEqual(expect.arrayContaining(['CICS_MON', 'CF_DASD']));
    for (const id of ['CICS_MON', 'CF_DASD']) expect(r.toolTrials?.find((t) => t.id === id)?.untilDay).toBeGreaterThan(r.day);
    const reply = r.inbox.find((m) => m.from === 'the CICS team');
    expect(reply?.body).toContain('more storage in test');
    // The 4 % SMF 110 overhead is real while the licence is lent: H1's "note their CPU overhead" is not a bluff.
    expect(Object.values(r.sim.mods.measureCpu ?? {}).some((v) => Math.abs(v - 1.04) < 1e-9)).toBe(true);
  }, 240_000);

  it('all four reference RCAs earn full evidence with both recipes proven (PT-27)', () => {
    const pass = referencePass();
    // Read the board at filing time because later pins can evict the oldest readings.
    const steps = { TUE: 'T6.draft', WED: 'W6.trust', THU: 'H5.reply', FRI: 'F3.reply' } as const;
    for (const [day, chapter, id, mechanism] of [[1, 'TUE', 1, 'CAPPING'], [2, 'WED', 11, 'CPU_CAPACITY'], [3, 'THU', 22, 'THREAD_LIMIT'], [4, 'FRI', 32, 'CPU_PRIORITY']] as const) {
      const r = pass.steps.get(steps[chapter])!;
      const filed = r.incidents.find((i) => i.id === id && i.day === day);
      expect(filed, chapter).toBeDefined();
      expect(filed!.rcaGroup, chapter).toBeUndefined();
      const rca = filed!.rca!;
      expect(rca.mechanism, chapter).toBe(mechanism);
      expect(rca.trigger, chapter).toBe(expectOf(chapter).trigger);
      expect(rca.evidencePoints, chapter).toBe(PROOF.recipePoints);
      expect(rca.strong, chapter).toBe(true);
      for (const recipe of [rca.proof!.mechanism, rca.proof!.trigger]) {
        expect(recipe.accepted, chapter).toBe(true);
        expect(recipe.complete, chapter).toBe(true);
        expect(recipe.predicates.map((p) => p.met), chapter).toEqual([true, true]);
      }
      const named = {
        TUE: { mechanism: [[3, 'DELAY_CAP'], [3, 'DELAY_CAP']], trigger: [[4, 'CPU_PER_TXN'], [4, 'CPU_PER_TXN']] },
        WED: { mechanism: [[18, 'DELAY_CPU'], [17, 'CAPACITY_ADJ']], trigger: [[17, 'CAPACITY_ADJ'], [19, 'CPU_PER_TXN']] },
        THU: { mechanism: [[28, 'SOS_MIN'], [29, 'QR_WAIT']], trigger: [[28, 'SOS_MIN'], [31, 'CPU_VS_BASE']] },
        FRI: { mechanism: [[37, 'DELAY_CPU'], [38, 'APPL']], trigger: [[38, 'APPL'], [39, 'ENDED_RATE']] },
      } as const;
      for (const half of ['mechanism', 'trigger'] as const) {
        for (const [index, predicate] of rca.proof![half].predicates.entries()) {
          const [id, metric] = named[chapter][half][index]!;
          expect(predicate.pinIds, `${chapter} ${half} predicate ${index + 1}`).toContain(id);
          expect(r.pins.find((p) => p.id === id)?.metric).toBe(metric);
        }
      }
      if (chapter === 'THU') {
        expect(rca.trigger).toBe('APPLICATION_ERROR');
        expect(rca.evidence!.map((v) => v.pinId).sort((a, b) => a - b)).toEqual([28, 29, 30, 31]);
        expect(rca.proof!.mechanism.predicates[1]!.pinIds).toEqual([29, 30]);
        const hourEnd = 3 * TICKS_PER_DAY + 6 * TICKS_PER_HOUR;
        for (const [pinId, metric, subject] of [[28, 'SOS_MIN', 'CICSAOR2'], [29, 'QR_WAIT', 'RBANK'], [30, 'QR_WAIT', 'PAYMQ'], [31, 'CPU_VS_BASE', 'RBANK']] as const) {
          expect(r.pins.find((p) => p.id === pinId)).toMatchObject({ metric, subject, tick: hourEnd });
        }
        for (const pinId of [29, 30]) expect(r.pins.find((p) => p.id === pinId)!.value).toBeLessThan(5);
      }
    }
  }, 240_000);

  it('the planted DASD pin is irrelevant to the storage leak', () => {
    const r = referencePass().steps.get('H5.reply')!;
    const day3 = r.incidents.find((i) => i.id === 22 && i.day === 3 && i.truth.cause === 'CICS_SOS@3')!;
    expect(day3.truth.mechanism).toBe('THREAD_LIMIT');
    const dasd = r.pins.find((p) => p.id === 27)!;
    expect(dasd).toBeDefined();
    const dayStart = 3 * TICKS_PER_DAY;
    expect(dasd).toMatchObject({ source: 'DASD', metric: 'DASD_RESP', subject: '10', tick: dayStart + 7.5 * TICKS_PER_HOUR });
    const response = (startHour: number, endHour: number) => {
      const interval = r.sim.rmf.intervals.find((iv) => iv.startTick === dayStart + startHour * TICKS_PER_HOUR && iv.endTick === dayStart + endHour * TICKS_PER_HOUR);
      expect(interval).toBeDefined();
      return interval!.lcus.find((lcu) => lcu.id === '10')!.rtMs!;
    };
    const before = response(3.5, 4); // 09:30–10:00
    const after = response(7, 7.5); // 13:00–13:30
    expect(dasd.value).toBe(after);
    // The two readings agree within 0.02 ms, allowing ordinary interval variation.
    expect(Math.abs(after - before)).toBeLessThan(0.02);
    expect(judgeEvidence(r, MIDWEST_PROLOGUE, day3, [dasd])[0]).toMatchObject({ relevance: 0, why: 'value is unremarkable' });
    expect(day3.rca!.evidence!.map((v) => v.pinId)).not.toContain(dasd.id);
  }, 240_000);

  it('the browser can pin the historical Monitor III CPC reading for Wednesday’s proof', () => {
    const before = referencePass().steps.get('W4.onoff')!;
    const ack = applyGameCommand(before, null, { kind: 'TUTOR_ACK' }, game, MIDWEST_PROLOGUE);
    expect(ack.ok, ack.message).toBe(true);
    const tick = 2 * TICKS_PER_DAY + 6.5 * TICKS_PER_HOUR;
    const at = advance({ ...ack.run, tutor: undefined }, MIDWEST_PROLOGUE, game, tick - ack.run.sim.tick);
    expect(at.sim.tick).toBe(tick);
    const view = buildMon3(at, MIDWEST_PROLOGUE);
    const row = view.cpc.find((c) => c.cpcId === 'CPCA')!;
    const review = referencePass().steps.get('W6.trust')!;
    const out = addPin({ ...review, pins: review.pins.filter((p) => p.id !== 17) }, MIDWEST_PROLOGUE,
      { source: 'CPC', lparId: row.lparId, metric: 'CAPACITY_ADJ', tick },
      (requested) => requested === tick ? { tick, view } : null);
    expect(out.ok, out.message).toBe(true);
    const pin = out.run.pins.at(-1)!;
    expect(pin).toMatchObject({ subject: 'CPCA', tick, metric: 'CAPACITY_ADJ' });
    expect(pin.value).toBeGreaterThanOrEqual(1);
    const group = review.incidents.filter((i) => i.day === 2 && i.truth.cause === 'POWER_CAP@2');
    const pins = [pin, ...review.pins.filter((p) => p.id === 18 || p.id === 19)];
    const proof = judgeProof(out.run, MIDWEST_PROLOGUE, group, 'CPU_CAPACITY', 'HARDWARE_FAULT', pins);
    expect(proof.mechanism.predicates[1]!.pinIds).toContain(pin.id);
    expect(proof.trigger.predicates[0]!.pinIds).toContain(pin.id);
    expect(proof.mechanism.complete).toBe(true);
    expect(proof.trigger.complete).toBe(true);
  }, 180_000);
});

describe('the undo beats (PRO-05)', () => {
  it('W5 restores an LPAR profile and the policy, and reads the start-of-beat values, not the chapter start', () => {
    const r = endRun();
    expect(r.tutor!.undoBase).toBeTruthy();
    expect(undoPendingKeys(r, 'hardware')).toEqual([]);
    let changed: RunState = {
      ...r,
      sim: {
        ...r.sim,
        config: { ...r.sim.config, lpars: r.sim.config.lpars.map((l) => (l.id === 'DEVT' ? { ...l, pools: l.pools.map((p) => ({ ...p, weight: 40 })) } : l)) },
      },
    };
    expect(holds(changed, { id: 'undoPending', args: { scope: 'hardware' } })).toBe(true);
    expect(holds(changed, { id: 'undoDone', args: { scope: 'hardware' } })).toBe(false);
    changed = { ...changed, sim: { ...changed.sim, config: { ...changed.sim.config, lpars: changed.sim.config.lpars.map((l) => (l.id === 'DEVT' ? { ...l, pools: l.pools.map((p) => ({ ...p, weight: 100 })) } : l)) } } };
    expect(holds(changed, { id: 'undoDone', args: { scope: 'hardware' } })).toBe(true);
  }, 120_000);

  it('H3 restores CICS settings and routing, and a recycle leaves nothing to undo', () => {
    const r = endRun();
    expect(undoPendingKeys(r, 'cics')).toEqual([]);
    const changed: RunState = {
      ...r,
      sim: {
        ...r.sim,
        config: { ...r.sim.config, cics: r.sim.config.cics.map((c) => (c.name === 'CICSAOR2' ? { ...c, edsaLimitMb: 900 } : c)) },
      },
    };
    expect(holds(changed, { id: 'undoPending', args: { scope: 'cics' } })).toBe(true);
    const restored = { ...changed, sim: { ...changed.sim, config: { ...changed.sim.config, cics: changed.sim.config.cics.map((c) => (c.name === 'CICSAOR2' ? { ...c, edsaLimitMb: undefined } : c)) } } };
    expect(holds(restored, { id: 'undoDone', args: { scope: 'cics' } })).toBe(true);
    // The card's own leak field is not a setting: the base never asks the player to remove it.
    const withLeak = { ...r, sim: { ...r.sim, config: { ...r.sim.config, cics: r.sim.config.cics.map((c) => (c.name === 'CICSAOR2' ? { ...c, leak: { startMb: 420, mbPerHour: 40, sinceTick: 0 } } : c)) } } };
    expect(undoPendingKeys(withLeak, 'cics')).toEqual([]);
  }, 120_000);

  it('captures each scope separately: the subsystem base does not depend on the hardware lesson', () => {
    const r = endRun();
    const a = captureUndo(r, 'hardware');
    const b = captureUndo(r, 'cics');
    expect(Object.keys(a).every((k) => k.startsWith('hw:'))).toBe(true);
    expect(Object.keys(b).every((k) => k.startsWith('cics:'))).toBe(true);
    expect(Object.keys(a).some((k) => k.includes('lpar:DEVT'))).toBe(true);
    expect(Object.keys(b).some((k) => k.includes('region:CICSAOR2'))).toBe(true);
  }, 120_000);
});

describe('the seeded month (PRO-05, §8.4)', () => {
  const cost = prologueCost(MIDWEST.products);

  it('has an hourly sample for the 1st–25th and a peak on the 12th with its date', () => {
    expect(cost.usageHours).toBe(25 * 24);
    for (const p of MIDWEST.products) {
      expect(cost.hourly[p.id]).toHaveLength(25 * 24);
      const pk = cost.peaks.find((x) => x.product === p.id)!;
      expect(pk.peakMsu).toBeGreaterThan(0);
      expect(pk.peakLabel).toBe('the 12th, 14:00');
      expect(pk.peakByLpar && Object.keys(pk.peakByLpar).sort()).toEqual([...p.lpars].sort());
    }
  });

  it('sits above the quiet midweek and below the campaign afternoon without the cap', () => {
    // Measured on this plant, seed 12, three days: quiet 1036.7 MSU, the uncapped campaign 1037.9, the capped campaign
    // 1036.6. The seed is 1037: it holds a capped Tuesday and the quiet midweek, and the uncapped campaign passes it.
    const zos = cost.peaks.find((p) => p.product === 'ZOS')!;
    expect(zos.peakMsu).toBeGreaterThan(1036.7);
    expect(zos.peakMsu).toBeLessThan(1037.9);
    const quiet = playDays(3, QUIET, 'quiet');
    const played = quiet.sim.cost.peaks.find((p) => p.product === 'ZOS')!;
    expect(played.peakMsu).toBeLessThanOrEqual(zos.peakMsu);
    // The month-end days later move it in every route, and a played peak has no seeded calendar label.
    const week = playDays(4, QUIET, 'quiet');
    expect(week.sim.cost.peaks.find((p) => p.product === 'ZOS')!.peakMsu).toBeGreaterThan(zos.peakMsu);
    expect(week.sim.cost.peaks.find((p) => p.product === 'ZOS')!.peakLabel).toBeUndefined();
  }, 420_000);

  it('dates the seeded samples by the calendar, so the chart agrees with the peak row', () => {
    const f = financeView(newRun(MIDWEST_PROLOGUE, game, seed), MIDWEST);
    const zos = f.products.find((p) => p.id === 'ZOS')!;
    expect(zos.peakAt).toBe('the 12th, 14:00');
    // The 12th at 14:00 is sample 11*24+14 of the seeded month, and it reads the same date the row names.
    expect(f.hourly.labels[11 * 24 + 14]).toBe('12 14:00');
    expect(f.hourly.labels[0]).toBe('1 00:00');
    expect(f.hourly.labels[25 * 24 - 1]).toBe('25 23:00');
    // Played samples keep their day labels, which count back from now.
    const played = financeView(playDays(1), MIDWEST);
    expect(played.hourly.labels).toHaveLength(f.hourly.labels.length + 24);
    expect(played.hourly.labels[25 * 24 - 1]).toBe('25 23:00');
    expect(played.hourly.labels[25 * 24]).toMatch(/^D\d+ /);
  }, 180_000);

  it('sits under the opex budget and closes a bill on Friday night', () => {
    let r = endRun();
    // The log ends at Friday's briefing (PRO-06 owns Friday's script): play the last day with the tutor off, so the
    // month closes at midnight and the seeded month's lines are in the bill.
    r = { ...r, tutor: undefined };
    r = startDay(r, game);
    const closed = advance(r, MIDWEST_PROLOGUE, game, TICKS_PER_DAY);
    const bill = closed.sim.cost.bills.at(-1);
    expect(bill).toBeDefined();
    expect(bill!.total).toBeLessThan(game.opexBudgetMonthly);
    expect(bill!.lines.find((l) => l.product === 'ZOS')).toBeDefined();
  }, 180_000);

  it('is what the pack ships, and only the prologue', () => {
    expect(game.startingCost).toEqual(prologueCost(MIDWEST.products));
    expect(game.startingCost?.peaks.find((p) => p.product === 'ZOS')?.peakLabel).toBe('the 12th, 14:00');
    // A normal run still starts a fresh month.
    expect(newRun(MIDWEST, { ...game, startingCost: undefined }, seed).sim.cost).toEqual(newCost(MIDWEST.products));
  }, 120_000);
});

describe('the review fixes (adversarial review, 2026-11-29)', () => {
  it('a replay log whose expected failure succeeds is stale', async () => {
    const { replayStates } = await import('../../src/game/tutor/replay');
    const log = structuredClone(PROLOGUE_REFERENCE) as typeof PROLOGUE_REFERENCE;
    const i = log.entries.findIndex((e) => e.kind === 'EXPECT_FAIL');
    expect(i).toBeGreaterThan(0);
    log.entries[i] = { kind: 'EXPECT_FAIL', command: { kind: 'TUTOR_ACK' } };
    expect(() => [...replayStates(log)]).toThrow(/expected/);
    // The log plays all five days (PRO-06), and the broken copy replays up to Wednesday's failure: about 35 s here,
    // inside the file's default 30 s only on a quiet host.
  }, 180_000);

  it('an expired trial takes its measurement overhead with it (N2)', () => {
    const base = newRun(MIDWEST_PROLOGUE, game, seed);
    const lent = grantToolTrial(base, 'CICS_MON');
    const running = { ...lent, sim: { ...lent.sim, mods: { ...lent.sim.mods, measureCpu: { CARDAUTH: 1.04 } } }, pendingCommands: [] };
    const gone = expireToolTrials(running, running.day + 10);
    expect(gone.tools).not.toContain('CICS_MON');
    // The 4 % SMF 110 overhead is reset: no stale 1.04 is left behind.
    const measured = gone.pendingCommands.filter((c) => c.kind === 'SET_MODIFIER' && c.mod === 'measureCpu');
    expect(measured.map((c) => (c.kind === 'SET_MODIFIER' ? c.value : null))).toEqual([1]);
  });

  it('the prologue-only CICS question cannot be asked on a normal run', async () => {
    const { askAround } = await import('../../src/game/inquiries');
    const { MIDWEST_GAME } = await import('../../src/content/game-midwest');
    const normal = { ...newRun(MIDWEST, MIDWEST_GAME, seed), tutor: undefined };
    const out = askAround(normal, 'CICS_CHANGES', null, MIDWEST, MIDWEST_GAME);
    expect(out.ok).toBe(false);
    expect(out.run.inquiries).toBeUndefined();
    // The prologue accepts it and the step reads the record.
    const pro = newRun(MIDWEST_PROLOGUE, game, seed);
    expect(askAround(pro, 'CICS_CHANGES', null, MIDWEST_PROLOGUE, game).ok).toBe(true);
  }, 120_000);
});

describe('the script covers Wednesday and Thursday (§9)', () => {
  it('targets the tabs and Change Desk sections those days introduce', () => {
    const targets = new Set(rules.chapters.filter((c) => c.id === 'WED' || c.id === 'THU').flatMap((c) => c.beats.flatMap((b) => b.steps.map((s) => s.target).filter((t): t is string => !!t))));
    for (const t of ['tab.finance', 'changes.hmc', 'changes.cics', 'changes.mq', 'tab.inbox', 'tab.reports']) expect([...targets], t).toContain(t);
    // Every step has an action the engine can finish: no step is left to the UI alone.
    for (const c of rules.chapters.filter((x) => x.id === 'WED' || x.id === 'THU')) {
      for (const b of c.beats) for (const s of b.steps) expect(['ack', 'noted', 'asked', 'toolOwned', 'ddfCapRelieved', 'ddfCapOut', 'undoDone', 'undoPending', 'recycled', 'pinned', 'pinnedFrom', 'rcaFiledToday', 'scriptedFailed', 'drafted', 'anyOf', 'phase', 'incidentOpened', 'pinned', 'cardStarted', 'cardEnded', 'rcaFiled'], s.id).toContain(s.done.id);
    }
  });

  it('stops the clock at each new beat, in order', () => {
    const beats = rules.chapters.filter((c) => c.id === 'WED' || c.id === 'THU').flatMap((c) => c.beats.map((b) => b.id));
    expect(beats).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'H1', 'H2', 'H3', 'H4', 'H5']);
  });
});

describe('the scripted failure says why (PT-26)', () => {
  it("W4's first change prints the content's reason, records it, and the retry succeeds", () => {
    // The reference log's EXPECT_FAIL is W4's first change, so the state just before it is the step the player is on.
    const before = referencePass().beforeFail;
    expect(before, 'the reference log has a scripted failure').not.toBeNull();
    const { run, pending } = before!;
    expect(currentStep(run, rules)?.step?.id).toBe('W4.response');
    const req = { kind: 'CHANGE' as const, req: { label: 'DEVT weight', commands: [{ kind: 'SET_WEIGHT' as const, lparId: 'DEVT', pool: 'CP' as const, weight: 40 }] } };
    const failed = applyGameCommand(run, pending, req, game, MIDWEST_PROLOGUE);
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain('DEVT weight');
    expect(failed.message).toContain('HMC: image profile update rejected; retry');
    // The scripted roll is not shown as a risk: that was the failure's tell, not a reason.
    expect(failed.message).not.toContain('risk');
    const record = failed.run.changes.at(-1)!;
    expect(record.status).toBe('FAILED');
    expect(record.failure).toBe('HMC: image profile update rejected; retry');
    // The same change, resubmitted, applies: the refusal was the fault talking, not a permanent one.
    const retry = applyGameCommand(failed.run, failed.pending, req, game, MIDWEST_PROLOGUE);
    expect(retry.ok).toBe(true);
    expect(retry.run.changes.at(-1)!.status).toBe('APPLIED');
  }, 180_000);
});
