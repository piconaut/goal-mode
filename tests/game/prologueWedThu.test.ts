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
import { currentStep } from '../../src/game/tutor/engine';
import { holds } from '../../src/game/tutor/predicates';
import { PROLOGUE_REFERENCE } from '../../src/game/tutor/reference';
import { replayStates, replayToChapter } from '../../src/game/tutor/replay';
import { captureUndo, undoPendingKeys } from '../../src/game/tutor/undo';
import type { RunState } from '../../src/game/types';
import { newCost } from '../../src/sim/cost/mlc';
import { CICS_STORAGE } from '../../src/content/subsys';
import { financeView } from '../../src/game/finance';
import { allWorkloads } from '../../src/game/workloads';
import { expireToolTrials, grantToolTrial } from '../../src/game/tools';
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
    // Every scripted change is either done or skipped for a stated reason; nothing was left hanging. PRO-06's log
    // plays Friday and ends at the handover, in the review after the month closed.
    expect(chapter).toBe('FRI');
    const r = replayToChapter(PROLOGUE_REFERENCE, null).run;
    const skipped = r.tutor!.done.filter((d) => d.startsWith('skipped:')).sort();
    expect(skipped).toEqual(['skipped:F1.undo', 'skipped:H1.undo', 'skipped:H3.undo', 'skipped:W1.fix', 'skipped:W1.raise'].sort());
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
    // The 4 % SMF 110 overhead is real while the licence is lent: H1's "note their CPU overhead" is not a bluff.
    expect(Object.values(r.sim.mods.measureCpu ?? {}).some((v) => Math.abs(v - 1.04) < 1e-9)).toBe(true);
  }, 240_000);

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

  it('sits above the quiet midweek and below the campaign afternoon without the cap', () => {
    // Measured on this plant, seed 12, three days: quiet 1036.7 MSU, the uncapped campaign 1037.9, the capped campaign
    // 1036.6. The seed is 1037: it holds a capped Tuesday and the quiet midweek, and the uncapped campaign passes it.
    const zos = cost.peaks.find((p) => p.product === 'ZOS')!;
    expect(zos.peakMsu).toBeGreaterThan(1036.7);
    expect(zos.peakMsu).toBeLessThan(1037.9);
    const quiet = playDays(3, { ...game, startingCommands: [], scheduledCards: [] });
    const played = quiet.sim.cost.peaks.find((p) => p.product === 'ZOS')!;
    expect(played.peakMsu).toBeLessThanOrEqual(zos.peakMsu);
    // The month-end days later move it in every route, and a played peak has no seeded calendar label.
    const week = playDays(4, { ...game, startingCommands: [], scheduledCards: [] });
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
    let before: { run: RunState; pending: Parameters<typeof applyGameCommand>[1] } | null = null;
    for (const st of replayStates(PROLOGUE_REFERENCE)) {
      if (st.entry.kind === 'EXPECT_FAIL') break;
      before = { run: st.run, pending: st.pending };
    }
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

/** Wednesday and Thursday's alternatives, played from the reference chapter start: each accepted route through the
 *  cooling fault and the CICS leak, including the undo beats (§11.5 requires one playthrough per alternative). */
type Route = { cooling: 'change' | 'ride'; leaveW5: boolean; cics: 'recycle' | 'edsalim' | 'mxt' | 'route'; leaveH3: boolean };

function playRoute(route: Route): RunState {
  let r = replayToChapter(PROLOGUE_REFERENCE, 'WED').run;
  let pending = null as Parameters<typeof applyGameCommand>[1];
  let attempted = 0;
  const send = (c: Parameters<typeof applyGameCommand>[2]): boolean => {
    const out = applyGameCommand(r, pending, c, game, MIDWEST_PROLOGUE);
    r = out.run;
    pending = out.pending;
    return out.ok;
  };
  const day2 = () => r.incidents.find((i) => i.day === 2 && i.truth.cause === 'POWER_CAP@2')!;
  const day3 = () => r.incidents.find((i) => i.day === 3 && i.truth.cause === 'CICS_SOS@3')!;
  const edsalim = (mb: number) => ({ kind: 'CHANGE' as const, req: { label: 'EDSA limit', commands: [{ kind: 'SET_CICS' as const, name: 'CICSAOR2', edsaLimitMb: mb }] } });
  // Start-of-Thursday values the other two accepted fixes restore: MXT and one workload's routing.
  const mxt0 = r.sim.config.cics.find((c) => c.name === 'CICSAOR2')!.maxTasks;
  const rbank = allWorkloads(MIDWEST, r).find((w) => w.id === 'RBANK')!;
  const route0 = { ...(r.sim.routing['RBANK'] ?? rbank.routing) };
  const mxt = (n: number) => ({ kind: 'CHANGE' as const, req: { label: 'MXT', commands: [{ kind: 'SET_CICS' as const, name: 'CICSAOR2', maxTasks: n }] } });
  const routeTo = (routing: Record<string, number>) => ({ kind: 'CHANGE' as const, req: { label: 'CICS routing', commands: [{ kind: 'SET_ROUTING' as const, workloadId: 'RBANK', routing }] } });
  for (let guard = 0; guard < 300; guard++) {
    if (r.tutor!.chapter === 3 && r.tutor!.beat === 22 && r.tutor!.step >= 5) return r;
    if (r.phase === 'BRIEFING') {
      send({ kind: 'START' });
      continue;
    }
    const cur = currentStep(r, rules);
    if (!cur) {
      r = advance(r, MIDWEST_PROLOGUE, game, 400000);
      continue;
    }
    if (!cur.step) {
      if (r.phase === 'REVIEW') send({ kind: 'DRAFT', optionId: null });
      else r = advance(r, MIDWEST_PROLOGUE, game, 400000);
      continue;
    }
    const id = cur.step.id;
    switch (id) {
      case 'W1.check': case 'W2.partition': case 'W2.cpc': case 'W2.ziip': case 'W3.bill': case 'W3.r4ha':
      case 'W3.dev': case 'W4.what': case 'W4.verdict': case 'W4.onoff': case 'W5.note': case 'W6.form':
      case 'W6.which': case 'W6.trust': case 'H1.monthend': case 'H2.where': case 'H2.wait': case 'H2.why':
      case 'H2.check': case 'H3.note': case 'H4.db2': case 'H4.mq': case 'H4.cf': case 'H4.dasd':
      case 'H4.cpumf': case 'H5.form': case 'H5.reply':
        send({ kind: 'TUTOR_ACK' });
        break;
      case 'W1.partition': send({ kind: 'BUY', toolId: 'PARTITION_DATA' }); break;
      case 'W2.polarity': send({ kind: 'TUTOR_NOTE', noteKind: 'polarity', ref: 'DEVT' }); break;
      case 'W4.response': case 'W4.fail':
        if (route.cooling === 'ride') {
          if (id === 'W4.response') send({ kind: 'TUTOR_NOTE', noteKind: 'choice', ref: 'ride-cooling' });
          else send({ kind: 'TUTOR_ACK' });
        } else if (!r.changes.some((c) => c.label === 'DEVT weight' && c.status === 'APPLIED')) {
          const req = { kind: 'CHANGE' as const, req: { label: 'DEVT weight', commands: [{ kind: 'SET_WEIGHT' as const, lparId: 'DEVT', pool: 'CP' as const, weight: 40 }] } };
          if (attempted++ === 0) expect(send(req)).toBe(false); // the scripted failure
          expect(send(req)).toBe(true);
          r = advance(r, MIDWEST_PROLOGUE, game, 2);
        } else send({ kind: 'TUTOR_ACK' });
        break;
      case 'W5.undo':
        if (route.leaveW5) send({ kind: 'TUTOR_NOTE', noteKind: 'choice', ref: 'leave-hardware' });
        else {
          send({ kind: 'CHANGE', req: { label: 'DEVT back', commands: [{ kind: 'SET_WEIGHT', lparId: 'DEVT', pool: 'CP', weight: 100 }] } });
          r = advance(r, MIDWEST_PROLOGUE, game, 2);
        }
        break;
      case 'W6.pin': {
        const inc = day2();
        const index = r.sim.rmf.intervals.findIndex((iv) => iv.startTick <= (inc.endTick ?? inc.startTick) && iv.endTick >= inc.startTick);
        send({ kind: 'PIN', req: { source: 'CPC', lparId: 'PROD2', metric: 'CAPACITY_ADJ', index } });
        break;
      }
      case 'W6.file': send({ kind: 'RCA', incidentId: day2().id, mechanism: 'CPU_CAPACITY', trigger: 'HARDWARE_FAULT', evidenceIds: r.pins.map((p) => p.id) }); break;
      case 'H1.undo': send({ kind: 'CHANGE', req: { label: 'DEVT back', commands: [{ kind: 'SET_WEIGHT', lparId: 'DEVT', pool: 'CP', weight: 100 }] } }); r = advance(r, MIDWEST_PROLOGUE, game, 2); break;
      case 'H1.ask': send({ kind: 'ASK', topic: 'CICS_CHANGES', workloadId: null }); break;
      case 'H1.cics': send({ kind: 'TUTOR_NOTE', noteKind: 'choice', ref: 'ruth-cics' }); break;
      case 'H1.cf': send({ kind: 'TUTOR_NOTE', noteKind: 'choice', ref: 'ruth-cf' }); break;
      case 'H2.fix': {
        const fix = route.cics === 'edsalim' ? edsalim(900) : route.cics === 'mxt' ? mxt(120) : route.cics === 'route' ? routeTo({ PROD1: 0.9, PROD2: 0.1 }) : null;
        if (!fix) send({ kind: 'OPERATION', op: { kind: 'RECYCLE_CICS', targets: [{ name: 'CICSAOR2', lparId: 'PROD2' }, { name: 'CICSAOR4', lparId: 'PROD2' }] } });
        else {
          // The first change of Thursday fails only when Wednesday's ride left the failure unused.
          if (!send(fix)) expect(send(fix)).toBe(true);
          r = advance(r, MIDWEST_PROLOGUE, game, 2);
        }
        break;
      }
      case 'H3.undo':
        if (route.leaveH3) send({ kind: 'TUTOR_NOTE', noteKind: 'choice', ref: 'leave-cics' });
        else {
          if (route.cics === 'edsalim') send(edsalim(CICS_STORAGE.defaultEdsaLimitMb));
          else if (route.cics === 'mxt') send(mxt(mxt0));
          else if (route.cics === 'route') send(routeTo(route0));
          r = advance(r, MIDWEST_PROLOGUE, game, 2);
        }
        break;
      case 'H5.pin': {
        const inc = day3();
        const index = r.sim.rmf.intervals.findIndex((iv) => iv.startTick <= (inc.endTick ?? inc.startTick) && iv.endTick >= inc.startTick);
        send({ kind: 'PIN', req: { source: 'DASD', lcuId: '10', metric: 'DASD_RESP', index } });
        break;
      }
      case 'H5.file': send({ kind: 'RCA', incidentId: day3().id, mechanism: 'THREAD_LIMIT', trigger: 'APPLICATION_ERROR', evidenceIds: r.pins.map((p) => p.id) }); break;
      // The draft is the Wednesday/Thursday route's last entry: PRO-06 owns Friday, so the route stops here.
      case 'H5.draft': send({ kind: 'DRAFT', optionId: null }); return r;
      default:
        if (cur.step.done.id === 'ack') send({ kind: 'TUTOR_ACK' });
        else throw new Error(`no route action for ${id}`);
    }
  }
  throw new Error('the alternative route did not finish');
}

describe('the accepted alternatives reach their undo beats (PRO-05, §11.5)', () => {
  it('riding out the cooling fault leaves nothing to undo, and the unused scripted failure moves to Thursday', () => {
    const r = playRoute({ cooling: 'ride', leaveW5: false, cics: 'edsalim', leaveH3: false });
    expect(r.tutor!.done).toContain('skipped:W5.undo');
    expect(r.tutor!.done).toContain('skipped:H1.undo');
    // The EDSA change was the first change of Thursday and failed once, then applied on the retry.
    expect(r.tutor!.scriptedFailures).toEqual(['H2']);
    // The carried failure prints and records Thursday's own reason, not Wednesday's HMC one.
    const failed = r.changes.filter((c) => c.status === 'FAILED' && c.failure);
    expect(failed.map((c) => c.failure)).toContain('Change board: a conflicting change is in flight; retry');
    expect(undoPendingKeys(r, 'cics')).toEqual([]);
  }, 420_000);

  it('leaving the cooling-fault change overnight carries its undo into H1', () => {
    const r = playRoute({ cooling: 'change', leaveW5: true, cics: 'recycle', leaveH3: false });
    expect(r.tutor!.done).toContain('W5.undo');
    expect(r.tutor!.done).not.toContain('skipped:H1.undo');
    expect(r.tutor!.done).toContain('H1.undo');
    expect(undoPendingKeys(r, 'hardware')).toEqual([]);
  }, 420_000);

  it('undoing the CICS settings now restores them; leaving them for Friday is recorded and carried', () => {
    const now = playRoute({ cooling: 'change', leaveW5: false, cics: 'edsalim', leaveH3: false });
    expect(now.tutor!.done).toContain('H3.undo');
    expect(undoPendingKeys(now, 'cics')).toEqual([]);
    const later = playRoute({ cooling: 'change', leaveW5: false, cics: 'edsalim', leaveH3: true });
    expect(later.tutor!.done).toContain('H3.undo');
    // The choice defers the undo to F1, so the setting is still changed at the end of Thursday.
    expect(undoPendingKeys(later, 'cics').length).toBeGreaterThan(0);
    expect(later.tutor!.notes.some((n) => n.kind === 'choice' && n.ref === 'leave-cics')).toBe(true);
  }, 420_000);

  it('lowering MXT reaches the undo beat and restoring it completes', () => {
    const r = playRoute({ cooling: 'change', leaveW5: false, cics: 'mxt', leaveH3: false });
    expect(r.tutor!.done).toContain('H3.undo');
    expect(undoPendingKeys(r, 'cics')).toEqual([]);
    expect(r.sim.config.cics.find((c) => c.name === 'CICSAOR2')!.maxTasks).toBe(200);
  }, 420_000);

  it('routing the CICS work to PROD1 reaches the undo beat and restoring it completes', () => {
    const r = playRoute({ cooling: 'change', leaveW5: false, cics: 'route', leaveH3: false });
    expect(r.tutor!.done).toContain('H3.undo');
    expect(undoPendingKeys(r, 'cics')).toEqual([]);
    expect(r.sim.routing['RBANK']).toEqual({ PROD1: 0.55, PROD2: 0.45 });
  }, 420_000);

  it('a recycle is accepted and leaves nothing to undo', () => {
    const r = playRoute({ cooling: 'change', leaveW5: false, cics: 'recycle', leaveH3: false });
    expect(r.tutor!.done).toContain('skipped:H3.undo');
    expect(r.log.some((l) => /recycl/i.test(l))).toBe(true);
    expect(undoPendingKeys(r, 'cics')).toEqual([]);
  }, 420_000);
});
