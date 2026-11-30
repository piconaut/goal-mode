// PRO-04: Monday 26 and Tuesday 27 (docs/prologue-design.md §5.1–§5.2, §11.5). The sim decides whether the script's
// claims are true: no incident on Monday, Tuesday's campaign opens in T3's window with the truth the script expects,
// every step completes on the reference route, and the two alternatives (raise the cap, ride it out) both finish T4.
import { describe, expect, it } from 'vitest';
import { PACKS } from '../../src/content/packs';
import { MIDWEST_GAME } from '../../src/content/game-midwest';
import { MIDWEST } from '../../src/content/scenarios';
import { MIDWEST_PROLOGUE, MIDWEST_PROLOGUE_GAME } from '../../src/content/prologue/game-prologue';
import { PROLOGUE_POLICY } from '../../src/content/prologue/flaw';
import { DDF_LIMIT } from '../../src/content/prologue/tuning';
import type { GameContent } from '../../src/content/types';
import { applyGameCommand, type GameCommand } from '../../src/game/commands';
import { advance, newRun, startDay } from '../../src/game/run';
import { currentStep } from '../../src/game/tutor/engine';
import { holds } from '../../src/game/tutor/predicates';
import type { RunState } from '../../src/game/types';
import { clockAt } from '../../src/sim/core/clock';
import { TICKS_PER_DAY } from '../../src/sim/core/units';
import type { ServiceDefinition } from '../../src/sim/wlm/types';
import { BASEPOL } from '../../src/content/wlm/basepol';

const game = MIDWEST_PROLOGUE_GAME;
const rules = game.prologue!;
const seed = 12;

/** A day's start (06:00) and the incident window T3 covers: from its `at` to two hours on. */
const t3 = rules.chapters[1]!.beats.find((b) => b.id === 'T3')!;
const t3Open = t3.at!.day * TICKS_PER_DAY + Math.round((10.5 - 6) * 3600 / 10);
const t3Close = t3Open + 2 * 3600 / 10;

const label = (tick: number): string => {
  const c = clockAt(tick);
  return `D${c.day} ${String(Math.floor(c.hourOfDay)).padStart(2, '0')}:${String(Math.round((c.hourOfDay % 1) * 60)).padStart(2, '0')}`;
};

/** A run with the tutor off: the sim and the game rules, without beats stopping the clock (do-nothing play). */
function simOnly(g: GameContent = game, s = seed): RunState {
  const r = newRun(MIDWEST_PROLOGUE, g, s);
  return { ...r, tutor: undefined };
}

/** Start the first day, then advance a day at a time choosing no draft, for `days` days (phase REVIEW at the end). */
function playDays(r: RunState, days: number, g: GameContent = game): RunState {
  let x = startDay(r, g);
  for (let d = 0; d < days; d++) {
    x = advance(x, MIDWEST_PROLOGUE, g, TICKS_PER_DAY);
    if (d === days - 1 || x.phase !== 'REVIEW') break;
    const draft = applyGameCommand(x, null, { kind: 'DRAFT', optionId: null }, g, MIDWEST_PROLOGUE);
    expect(draft.ok, draft.message).toBe(true);
    x = { ...startDay(draft.run, g), tutor: undefined };
  }
  return x;
}

/** DDFPRD period 1's worst PI, CAP-delay share and response time in the RMF intervals overlapping an hour of a day. */
function ddfHour(r: RunState, day: number, fromHour: number, toHour: number) {
  const rows = r.sim.rmf.intervals
    .filter((iv) => Math.floor(iv.startTick / TICKS_PER_DAY) === day && clockAt(iv.startTick).hourOfDay >= fromHour && clockAt(iv.startTick).hourOfDay < toHour)
    .flatMap((iv) => iv.wlm.filter((w) => w.serviceClass === 'DDFPRD' && w.period === 1 && !w.reportClass && w.lparId !== '*PLEX'));
  return {
    pi: Math.max(...rows.map((w) => w.pi ?? 0)),
    cap: Math.max(...rows.map((w) => w.delayPct.cap)),
    rt: Math.max(...rows.map((w) => w.avgRtSec ?? 0)),
  };
}

describe('Monday 26 and Tuesday 27, do nothing (PRO-04)', () => {
  it('Monday has no incident and the cap does not bind: the lunch row is the same with and without it', () => {
    const r = playDays(simOnly(), 1);
    expect(r.incidents.filter((i) => i.day === 0)).toEqual([]);
    const lunch = ddfHour(r, 0, 12, 13);
    expect(lunch.pi).toBeGreaterThan(0.5);
    expect(lunch.pi).toBeLessThan(1);
    expect(lunch.cap).toBeLessThan(1);
    // The design's "Monday runs warm with CAP delay" is not a state this model can produce (§11.9): a cap that
    // delays DDFPRD on Monday opens a CARDAUTH incident in the same hour, so the shipped cap is fitted not to bind.
    // The proof is that the day is identical without the flaw.
    const plain = playDays(simOnly({ ...game, startingCommands: undefined }), 1);
    const uncapped = ddfHour(plain, 0, 12, 13);
    expect(uncapped.cap).toBe(0);
    expect(lunch.cap).toBeLessThan(0.05); // one sample in ten thousand: not a lesson-visible delay
    expect(uncapped.pi).toBe(lunch.pi);
    expect(uncapped.rt).toBeCloseTo(lunch.rt, 2);
  });

  it('Tuesday\'s incident opens in T3\'s window, with the truth and accepted set the script expects', () => {
    const r = playDays(simOnly(), 2);
    const inc = r.incidents.find((i) => i.workloadId === 'MOBILE' && i.startTick >= t3Open);
    expect(inc, `MOBILE incident after ${label(t3Open)}`).toBeDefined();
    expect(inc!.startTick).toBeLessThanOrEqual(t3Close);
    expect(inc!.truth.cause).toBe('CAMPAIGN@1');
    const expectRca = rules.rcaExpect!.find((e) => e.chapter === 'TUE')!;
    expect({ mechanism: inc!.truth.mechanism, trigger: inc!.truth.trigger }).toEqual({ mechanism: expectRca.mechanism, trigger: expectRca.trigger });
    expect([...inc!.truth.accepted!.mechanisms].sort()).toEqual([...expectRca.accepted.mechanisms].sort());
    expect([...inc!.truth.accepted!.triggers].sort()).toEqual([...expectRca.accepted.triggers].sort());
    // And the cap, not the machine: DDFPRD shows CAP delay in the hour while PROD2 has room.
    expect(ddfHour(r, 1, 11, 13).cap).toBeGreaterThan(10);
  });
});

/** The reference route, as a player would take it: every step's own action, the emergency fix in T4, the pins and
 *  the RCA with the script's answers. `alt` replaces T4's fix with an accepted alternative. */
const lowestHours: Record<number, number> = {};

function reference(alt: 'fix' | 'raise' | 'ride' = 'fix'): RunState {
  let r = newRun(MIDWEST_PROLOGUE, game, seed);
  let pending: ServiceDefinition | null = null;
  const send = (c: GameCommand): void => {
    const out = applyGameCommand(r, pending, c, game, MIDWEST_PROLOGUE);
    expect(out.ok, `${c.kind}: ${out.message}`).toBe(true);
    r = out.run;
    pending = out.pending;
    // endDay resets hoursLeft to the base, so the day's low point is sampled while the day runs.
    if (r.phase === 'LIVE') lowestHours[r.day] = Math.min(lowestHours[r.day] ?? Infinity, r.hoursLeft);
  };
  const pin = (source: 'WLMGL' | 'CPC', metric: 'DELAY_CAP' | 'CPC_BUSY'): void => {
    const inc = r.incidents.find((i) => i.workloadId === 'MOBILE')!;
    const index = r.sim.rmf.intervals.findIndex((iv) => iv.startTick <= inc.startTick && iv.endTick > inc.startTick);
    if (source === 'WLMGL') send({ kind: 'PIN', req: { source: 'WLMGL', index, system: 'PROD2', scKey: 'DDFPRD#1', metric: 'DELAY_CAP' } });
    else send({ kind: 'PIN', req: { source: 'CPC', lparId: 'PROD2', metric: 'CPC_BUSY', index } });
  };
  for (let guard = 0; guard < 400; guard++) {
    // Tuesday's review is the last beat: its draft moves the run to Wednesday's briefing, which is the end state.
    if (r.day >= 2) return r;
    if (r.phase === 'BRIEFING') {
      send({ kind: 'START' });
      continue;
    }
    const cur = currentStep(r, rules);
    if (!cur) {
      r = advance(r, MIDWEST_PROLOGUE, game, TICKS_PER_DAY + 1);
      continue;
    }
    const step = cur.step;
    if (!step) {
      if (r.phase === 'REVIEW') {
        send({ kind: 'DRAFT', optionId: null });
        continue;
      }
      r = advance(r, MIDWEST_PROLOGUE, game, 200000);
      continue;
    }
    switch (step.done.id) {
      case 'ack':
        send({ kind: 'TUTOR_ACK' });
        break;
      case 'noted':
        send({ kind: 'TUTOR_NOTE', noteKind: String(step.done.args!.kind), ref: String(step.done.args!.ref) });
        break;
      case 'toolOwned':
        send({ kind: 'BUY', toolId: String(step.done.args!.tool) });
        break;
      case 'anyOf':
        if (alt === 'ride') send({ kind: 'TUTOR_NOTE', noteKind: 'choice', ref: 'ride' });
        else {
          send({ kind: 'WLM_EDIT', edit: { op: 'SET_RESOURCE_GROUP', classId: 'DDFPRD', group: alt === 'raise' ? { ...DDF_LIMIT, max: 90 } : null } });
          send({ kind: 'ACTIVATE' });
          // An emergency change is applied on the next tick, not with the command's reply.
          r = advance(r, MIDWEST_PROLOGUE, game, 2);
        }
        break;
      case 'pinned':
        pin(step.done.args!.source as 'WLMGL' | 'CPC', step.done.args!.metric as 'DELAY_CAP' | 'CPC_BUSY');
        break;
      case 'rcaFiled': {
        const inc = r.incidents.find((i) => i.workloadId === 'MOBILE')!;
        const expectRca = rules.rcaExpect!.find((e) => e.chapter === 'TUE')!;
        send({ kind: 'RCA', incidentId: inc.id, mechanism: expectRca.mechanism, trigger: expectRca.trigger, evidenceIds: r.pins.map((p) => p.id) });
        break;
      }
      case 'drafted':
        send({ kind: 'DRAFT', optionId: null });
        break;
      case 'phase':
        send({ kind: 'START' });
        break;
      default:
        throw new Error(`No reference action for ${step.done.id} (${step.id})`);
    }
  }
  throw new Error('the reference playthrough did not finish');
}

describe('the reference playthrough (PRO-04)', () => {
  it('completes every step, leaves at least two engineer-hours on each day, and ends with BASEPOL', () => {
    const r = reference('fix');
    expect(r.tutor!.done.filter((d) => d.startsWith('skipped:'))).toEqual([]);
    // Engineer-hours: the scripted work is the only cost. endDay resets hoursLeft, so the driver's per-day low
    // point is the evidence, not the value at the end of the week (§11.5).
    expect(lowestHours[0]).toBeGreaterThanOrEqual(2);
    expect(lowestHours[1]).toBeGreaterThanOrEqual(2);
    const def = r.sim.wlm.definition;
    const strip = (d: ServiceDefinition) => ({ classes: d.classes, reportClasses: d.reportClasses, resourceGroups: d.resourceGroups, subsystems: d.subsystems });
    expect(strip(def)).toEqual(strip(BASEPOL));
  }, 120_000);

  it('accepts raising the maximum instead, and riding it out into the next briefing', () => {
    for (const alt of ['raise', 'ride'] as const) {
      const r = reference(alt);
      // Riding it out leaves the cap on, so Wednesday's "did yesterday's change work?" step does not apply.
      expect(r.tutor!.done.filter((d) => d.startsWith('skipped:')), alt).toEqual(alt === 'ride' ? ['skipped:W1.check'] : []);
      const group = r.sim.wlm.definition.resourceGroups.find((x) => x.id === 'DDFLIMIT');
      if (alt === 'raise') expect(group!.max).toBe(90);
      else {
        expect(group!.max).toBe(DDF_LIMIT.max);
        // The choice survives the day boundary, which is what PRO-05's W1 reads to carry the change into Wednesday.
        expect(r.tutor!.notes.some((n) => n.kind === 'choice' && n.ref === 'ride')).toBe(true);
      }
    }
  }, 180_000);
});

describe('the cap relief predicate (PRO-04)', () => {
  const withDef = (max: number | null, capped = true): RunState => {
    const r = newRun(MIDWEST_PROLOGUE, game, seed);
    const def: ServiceDefinition = {
      ...r.sim.wlm.definition,
      resourceGroups: max === null ? [] : [{ ...DDF_LIMIT, max }],
      classes: r.sim.wlm.definition.classes.map((c) => (c.id === 'DDFPRD' ? { ...c, resourceGroup: capped ? 'DDFLIMIT' : null } : c)),
    };
    return { ...r, sim: { ...r.sim, wlm: { ...r.sim.wlm, definition: def } } };
  };
  const ref = { id: 'ddfCapRelieved', args: { class: 'DDFPRD', reliefMax: 90 } };

  it('is met by taking the class out, or by raising the maximum to the relief point, and not by a token raise', () => {
    expect(holds(withDef(DDF_LIMIT.max), ref)).toBe(false);
    expect(holds(withDef(51), ref)).toBe(false);
    expect(holds(withDef(90), ref)).toBe(true);
    expect(holds(withDef(null, false), ref)).toBe(true);
    // A content typo in the class name must not pass the step.
    expect(holds(withDef(90), { id: 'ddfCapRelieved', args: { class: 'DDFPRX', reliefMax: 90 } })).toBe(false);
  });
});

describe('the prologue draft (PRO-04)', () => {
  it('never offers the MENTOR perk, which is Ruth\'s place', () => {
    let r = startDay(simOnly(), game);
    r = advance(r, MIDWEST_PROLOGUE, game, TICKS_PER_DAY);
    expect(r.phase).toBe('REVIEW');
    expect(r.draft!.map((d) => d.id)).not.toContain('MENTOR');
    // The Midwest run at the same difficulty still can: the exclusion belongs to the prologue.
    let m = startDay(newRun(MIDWEST, MIDWEST_GAME, seed), MIDWEST_GAME);
    m = advance(m, MIDWEST, MIDWEST_GAME, TICKS_PER_DAY);
    expect(m.phase).toBe('REVIEW');
    expect(m.draft!).toHaveLength(3);
  }, 60_000);
});

describe('the script covers Monday and Tuesday (§9)', () => {
  it('the steps target the tabs and Change Desk sections those days introduce', () => {
    const targets = new Set(rules.chapters.filter((c) => c.id === 'MON' || c.id === 'TUE').flatMap((c) => c.beats.flatMap((b) => b.steps.map((s) => s.target).filter((t): t is string => !!t))));
    // §9: Briefing/Inbox (M1), Console (M2–M5), RMF Reports (M6), Analytics (T1), Monitor III (T2–T3), Change Desk
    // WLM (T3–T4), Codex (M2), the review (T6 has no tab of its own).
    for (const t of ['tab.inbox', 'tab.console', 'tab.codex', 'tab.reports', 'tab.analytics', 'tab.monitor', 'changes.wlm']) expect([...targets], t).toContain(t);
  });

  it('the pack ships the flaw and Tuesday\'s campaign, and the policy differs from Day 1 only by the cap', () => {
    const r = newRun(MIDWEST_PROLOGUE, game, seed);
    const cls = r.sim.wlm.definition.classes.find((c) => c.id === 'DDFPRD')!;
    expect(cls.resourceGroup).toBe('DDFLIMIT');
    expect(r.sim.wlm.definition.resourceGroups).toEqual([DDF_LIMIT]);
    expect(game.scheduledCards).toEqual([
      expect.objectContaining({ card: 'CAMPAIGN', day: 1, at: '11:00' }),
      expect.objectContaining({ card: 'POWER_CAP', day: 2, at: '12:00' }),
      expect.objectContaining({ card: 'CICS_SOS', day: 3, at: '10:00' }),
      expect.objectContaining({ card: 'RUNAWAY', day: 4, at: '09:30' }),
      expect.objectContaining({ card: 'JOB_ABEND', day: 4, at: '01:40' }),
    ]);
    expect(PACKS['midwest-prologue']).toBeUndefined();
    // The starting policy is BASEPOL plus the group: nothing else moved.
    expect({ ...PROLOGUE_POLICY, resourceGroups: [], classes: BASEPOL.classes }).toEqual(BASEPOL);
  });
});
