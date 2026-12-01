// PRO-05: Wednesday and Thursday's accepted alternatives (docs/prologue-design.md §5.3–§5.4, §11.5), played from the
// reference log's Wednesday start. Split from prologueWedThu.test.ts (CL-65) so the routes run in parallel with it.
import { describe, expect, it } from 'vitest';
import { MIDWEST_PROLOGUE, MIDWEST_PROLOGUE_GAME } from '../../src/content/prologue/game-prologue';
import { MIDWEST } from '../../src/content/scenarios';
import { CICS_STORAGE } from '../../src/content/subsys';
import { applyGameCommand } from '../../src/game/commands';
import { advance } from '../../src/game/run';
import { currentStep } from '../../src/game/tutor/engine';
import { PROLOGUE_REFERENCE } from '../../src/game/tutor/reference';
import { replayToChapter } from '../../src/game/tutor/replay';
import { undoPendingKeys } from '../../src/game/tutor/undo';
import type { RunState } from '../../src/game/types';
import { allWorkloads } from '../../src/game/workloads';

const game = MIDWEST_PROLOGUE_GAME;
const rules = game.prologue!;

/** The reference log's Wednesday start, replayed once for every route. */
let WED: ReturnType<typeof replayToChapter> | null = null;
const wedStart = () => (WED ??= replayToChapter(PROLOGUE_REFERENCE, 'WED'));

/** Wednesday and Thursday's alternatives, played from the reference chapter start: each accepted route through the
 *  cooling fault and the CICS leak, including the undo beats (§11.5 requires one playthrough per alternative). */
type Route = { cooling: 'change' | 'ride'; leaveW5: boolean; cics: 'recycle' | 'edsalim' | 'mxt' | 'route'; leaveH3: boolean };

/** Where a route first reaches H2.fix, by its Wednesday choices: nothing before H2.fix depends on the CICS choices, so
 *  routes with the same Wednesday share it instead of playing Wednesday and Thursday morning again (CL-65). */
const AT_H2_FIX = new Map<string, { r: RunState; pending: Parameters<typeof applyGameCommand>[1]; attempted: number }>();

function playRoute(route: Route): RunState {
  const start = wedStart().run;
  let r = start;
  let pending = null as Parameters<typeof applyGameCommand>[1];
  let attempted = 0;
  const prefix = `${route.cooling}|${route.leaveW5}`;
  const saved = AT_H2_FIX.get(prefix);
  if (saved) ({ r, pending, attempted } = saved);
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
  const mxt0 = start.sim.config.cics.find((c) => c.name === 'CICSAOR2')!.maxTasks;
  const rbank = allWorkloads(MIDWEST, start).find((w) => w.id === 'RBANK')!;
  const route0 = { ...(start.sim.routing['RBANK'] ?? rbank.routing) };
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
        if (!AT_H2_FIX.has(prefix)) AT_H2_FIX.set(prefix, { r, pending, attempted });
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
