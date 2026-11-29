// The prologue's step predicates (PRO-02, docs/prologue-design.md §6.2, §11.2): named pure functions over the run,
// its recorded navigation notes and the undo base. Content names them by id (`TutorPredicateRef`); no closures in
// content. Each chapter's PR adds the predicates its steps need.
import type { TutorPredicateRef } from '../../content/types';
import type { RunState } from '../types';
import { undoPendingKeys, type UndoScope } from './undo';

type Args = Record<string, string | number>;
type Predicate = (run: RunState, args: Args) => boolean;

const str = (args: Args, key: string): string | undefined => (args[key] === undefined ? undefined : String(args[key]));

export const TUTOR_PREDICATES: Record<string, Predicate> = {
  /** Completed only by the player's Next (`TUTOR_ACK`). */
  ack: () => false,
  /** The UI reported this navigation (`TUTOR_NOTE { kind, ref }`); without `ref`, any of that kind. */
  noted: (run, args) => (run.tutor?.notes ?? []).some((n) => n.kind === str(args, 'kind') && (str(args, 'ref') === undefined || n.ref === str(args, 'ref'))),
  /** A card has started (by its id). */
  cardStarted: (run, args) => run.events.some((e) => e.defId === str(args, 'card') && e.started),
  /** A card has ended. */
  cardEnded: (run, args) => run.events.some((e) => e.defId === str(args, 'card') && e.ended),
  /** An incident opened today, optionally for one workload. */
  incidentOpened: (run, args) => run.incidents.some((i) => i.day === run.day && (str(args, 'workload') === undefined || i.workloadId === str(args, 'workload'))),
  /** An RCA was filed, optionally for an incident of one workload. */
  rcaFiled: (run, args) => run.incidents.some((i) => i.rca && (str(args, 'workload') === undefined || i.workloadId === str(args, 'workload'))),
  /** An RCA was filed today: the review step must not be satisfied by an earlier day's filing of the same workload. */
  rcaFiledToday: (run) => run.incidents.some((i) => i.rca && i.day === run.day),
  /** A pin of a metric exists, optionally of a report source. */
  pinned: (run, args) => run.pins.some((p) => p.metric === str(args, 'metric') && (str(args, 'source') === undefined || p.source === str(args, 'source'))),
  /** A pin from a report source exists, whatever its metric (the subsystem tour's DASD pin, §5.4 H5). */
  pinnedFrom: (run, args) => run.pins.some((p) => p.source === str(args, 'source')),
  /** A tool is owned. */
  toolOwned: (run, args) => run.tools.includes(String(args.tool)),
  /** The run is in a phase (BRIEFING, LIVE, REVIEW). */
  phase: (run, args) => run.phase === str(args, 'phase'),
  /** A question was asked (Ask around, §5.4 H1), by topic. */
  asked: (run, args) => (run.inquiries?.asked ?? []).some((k) => k === String(args.topic) || k.startsWith(`${String(args.topic)}|`)),
  /** The scripted change failure has happened in a named beat (§5.3 W4). */
  scriptedFailed: (run, args) => (run.tutor?.scriptedFailures ?? []).includes(String(args.beat)),
  /** No critical batch job is left abended (the abend beat's restart, §5.5 F5). */
  jobRestarted: (run) => !run.sim.batch.jobs.some((j) => j.status === 'ABENDED' && j.def.critical),
  /** A CICS region on this image was recycled (§5.4 H2): an operations fix with nothing to undo. */
  recycled: (run, args) => (run.sim.cicsRecycles ?? []).some((r) => str(args, 'lparId') === undefined || r.lparId === str(args, 'lparId')),
  /** Every value the lesson's undo base holds is back to its start-of-beat value (W5, H3). No base = nothing to undo. */
  undoDone: (run, args) => undoPendingKeys(run, String(args.scope) as UndoScope).length === 0,
  /** Some value the lesson's undo base holds has changed (the step's precondition or its alternative, W4, H2, W5, H3). */
  undoPending: (run, args) => undoPendingKeys(run, String(args.scope) as UndoScope).length > 0,
  /** A class is out of its resource group, or the group's maximum is at least the content's relief point (the
   *  prologue's cap fix or stopgap, §5.2 T4). Reads the installed policy: a draft in the basket does not count. */
  ddfCapRelieved: (run, args) => {
    const def = run.sim.wlm.definition;
    const cls = def.classes.find((c) => c.id === str(args, 'class'));
    if (!cls) return false;
    if (!cls.resourceGroup) return true;
    const group = def.resourceGroups.find((g) => g.id === cls.resourceGroup);
    return !!group && group.max !== null && group.max >= Number(args.reliefMax ?? Infinity);
  },
  /** A service class is in a resource group. */
  ddfCapped: (run, args) => {
    const cls = run.sim.wlm.definition.classes.find((c) => c.id === str(args, 'class'));
    return !!cls?.resourceGroup;
  },
  /** The class is in its group with the shipped maximum (the "rode it out" repair applies); a raised maximum is the
   *  stopgap step's, not this one. */
  ddfCapCapped: (run, args) => {
    const def = run.sim.wlm.definition;
    const cls = def.classes.find((c) => c.id === str(args, 'class'));
    if (!cls?.resourceGroup) return false;
    const group = def.resourceGroups.find((g) => g.id === cls.resourceGroup);
    return !!group && (group.max === null || group.max < Number(args.reliefMax ?? Infinity));
  },
  /** The class is still in its group, and the only relief so far is a maximum at or above the content's line (the
   *  Tuesday stopgap, §5.3 W1: the player must take the class out properly). */
  ddfCapStopgap: (run, args) => {
    const def = run.sim.wlm.definition;
    const cls = def.classes.find((c) => c.id === str(args, 'class'));
    const group = def.resourceGroups.find((g) => g.id === cls?.resourceGroup);
    return !!group && group.max !== null && group.max >= Number(args.reliefMax ?? Infinity);
  },
  /** The class is in no resource group at all (the proper fix, §5.3 W1). */
  ddfCapOut: (run, args) => {
    const cls = run.sim.wlm.definition.classes.find((c) => c.id === str(args, 'class'));
    return !!cls && !cls.resourceGroup;
  },
  /** The review's draft was chosen (any option, or skipped): the run has moved on to the next briefing. */
  drafted: (run) => run.phase === 'BRIEFING',
  /** Any of several refs holds (`args.refs` is a JSON array of `TutorPredicateRef`): the fix or the ride-it-out
   *  route completes one step (§5.2 T4). Content stays closure-free. */
  anyOf: (run, args) => {
    const refs = JSON.parse(String(args.refs)) as TutorPredicateRef[];
    return refs.some((ref) => holds(run, ref));
  },
};

/** Whether a named predicate holds; an unknown id is a content error. */
export function holds(run: RunState, ref: TutorPredicateRef): boolean {
  const p = TUTOR_PREDICATES[ref.id];
  if (!p) throw new Error(`Unknown tutor predicate ${ref.id}`);
  return p(run, ref.args ?? {});
}
