// PRO-05: Wednesday 28 and Thursday 29 (docs/prologue-design.md §5.3–§5.4, §8.4, §11.5). The sim decides whether the
// script's claims are true: the cooling fault and the CICS storage leak open in their beats with the expected truth,
// the reference route completes every step and undoes its changes, the undo beats fire when the player left a change
// in, and the seeded month's bill behaves as §8.4 says.
import { describe, expect, it } from 'vitest';
import { MIDWEST_PROLOGUE, MIDWEST_PROLOGUE_GAME } from '../../src/content/prologue/game-prologue';
import { PROLOGUE_CARDS } from '../../src/content/prologue/schedule';
import { prologueCost } from '../../src/content/prologue/cost';
import { BASEPOL } from '../../src/content/wlm/basepol';
import { MIDWEST } from '../../src/content/scenarios';
import type { GameContent } from '../../src/content/types';
import { applyGameCommand } from '../../src/game/commands';
import { advance, newRun, startDay } from '../../src/game/run';
import { holds } from '../../src/game/tutor/predicates';
import { PROLOGUE_REFERENCE } from '../../src/game/tutor/reference';
import { replayStates, replayToChapter } from '../../src/game/tutor/replay';
import { captureUndo, undoPendingKeys } from '../../src/game/tutor/undo';
import type { RunState } from '../../src/game/types';
import { newCost } from '../../src/sim/cost/mlc';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../src/sim/core/units';

const game = MIDWEST_PROLOGUE_GAME;
const rules = game.prologue!;
const seed = PROLOGUE_REFERENCE.seed;

const simOnly = (g: GameContent = game): RunState => ({ ...newRun(MIDWEST_PROLOGUE, g, seed), tutor: undefined });

/** The end of the reference week, replayed once: replaying the whole log costs about forty seconds. */
let END: RunState | null = null;
const endRun = (): RunState => (END ??= replayToChapter(PROLOGUE_REFERENCE, null).run);

/** Advance whole days, choosing no draft, then leave the run in the next day's briefing. */
function playDays(days: number, g: GameContent = game): RunState {
  let r = startDay(simOnly(g), g);
  for (let d = 0; d < days; d++) {
    r = advance(r, MIDWEST_PROLOGUE, g, TICKS_PER_DAY);
    r = { ...r, tutor: undefined };
    if (d === days - 1) break;
    const draft = applyGameCommand(r, null, { kind: 'DRAFT', optionId: null }, g, MIDWEST_PROLOGUE);
    expect(draft.ok, draft.message).toBe(true);
    r = { ...startDay(draft.run, g), tutor: undefined };
  }
  return r;
}

const expectOf = (chapter: string) => rules.rcaExpect!.find((e) => e.chapter === chapter)!;

describe('Wednesday and Thursday, do nothing (PRO-05)', () => {
  it('schedules the cooling fault and the CICS leak at their designed times', () => {
    expect(PROLOGUE_CARDS).toEqual([
      expect.objectContaining({ card: 'CAMPAIGN', day: 1, at: '11:00' }),
      expect.objectContaining({ card: 'POWER_CAP', day: 2, at: '12:00' }),
      expect.objectContaining({ card: 'CICS_SOS', day: 3, at: '10:00' }),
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
    const minutes: Record<number, number> = {};
    let chapter = 'MON';
    let day = 0;
    for (const { run, entry } of replayStates(PROLOGUE_REFERENCE)) {
      if (entry.kind === 'CHAPTER') chapter = entry.id;
      if (entry.kind === 'ADVANCE') {
        const before = run.sim.tick;
        const after = before + entry.ticks;
        // ADVANCE entries can cross a day boundary; the state after is the next chapter's start.
        void after;
      }
      if (run.phase === 'LIVE') minutes[run.day] = Math.min(minutes[run.day] ?? Infinity, run.hoursLeft);
      day = run.day;
    }
    expect(day).toBe(4);
    // Every scripted change is either done or skipped for a stated reason; nothing was left hanging.
    expect(chapter).toBe('THU');
    const r = replayToChapter(PROLOGUE_REFERENCE, null).run;
    const skipped = r.tutor!.done.filter((d) => d.startsWith('skipped:')).sort();
    expect(skipped).toEqual(['skipped:H1.undo', 'skipped:H3.undo', 'skipped:W1.fix', 'skipped:W1.raise'].sort());
    for (const [d, h] of Object.entries(minutes)) expect(h, `day ${d}`).toBeGreaterThanOrEqual(2);

    const def = r.sim.wlm.definition;
    const strip = (d: typeof BASEPOL) => ({ classes: d.classes, reportClasses: d.reportClasses, resourceGroups: d.resourceGroups, subsystems: d.subsystems });
    expect(strip(def)).toEqual(strip(BASEPOL));
    expect(r.sim.config.lpars.find((l) => l.id === 'DEVT')!.pools[0]!.weight).toBe(100);
    expect(r.sim.config.cics.filter((c) => c.lparId === 'PROD2').map((c) => [c.name, c.maxTasks, c.edsaLimitMb ?? null])).toEqual([
      ['CICSAOR2', 200, null],
      ['CICSAOR4', 200, null],
    ]);
    const plain = newRun(MIDWEST_PROLOGUE, { ...game, startingCommands: [], scheduledCards: [] }, seed);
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
  }, 180_000);

  it('RCA #2 is the cooling fault and RCA #3 the storage leak, and the planted DASD pin is not counted', () => {
    const r = endRun();
    const day2 = r.incidents.find((i) => i.day === 2 && i.truth.cause === 'POWER_CAP@2')!;
    expect(day2.rca!.mechanism).toBe(expectOf('WED').mechanism);
    expect(day2.rca!.trigger).toBe(expectOf('WED').trigger);
    const day3 = r.incidents.find((i) => i.day === 3 && i.truth.cause === 'CICS_SOS@3')!;
    expect(day3.rca!.mechanism).toBe(expectOf('THU').mechanism);
    expect(day3.rca!.trigger).toBe(expectOf('THU').trigger);
    const dashed = day3.rca!.evidence!.find((v) => r.pins.find((p) => p.id === v.pinId)?.source === 'DASD')!;
    expect(dashed.relevance).toBe(0);
    expect(day3.rca!.evidencePoints).toBe(0);
  }, 240_000);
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

  it('is above a quiet week and below the campaign afternoon without the cap, so the week moves it', () => {
    // Measured on this plant (PRO-05): a quiet week peaks near 1007 MSU and the Tuesday campaign afternoon without
    // the cap reaches about 1038. The seed sits between them at about 1035.
    const zos = cost.peaks.find((p) => p.product === 'ZOS')!;
    expect(zos.peakMsu).toBeGreaterThan(1007);
    expect(zos.peakMsu).toBeLessThan(1038);
    const quiet = playDays(4, { ...game, startingCommands: [], scheduledCards: [] });
    // The played week's own peak is a real hour, without the seeded calendar label: the month moved.
    const played = quiet.sim.cost.peaks.find((p) => p.product === 'ZOS')!;
    expect(played.peakMsu).toBeGreaterThan(zos.peakMsu);
    expect(played.peakLabel).toBeUndefined();
  }, 300_000);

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
