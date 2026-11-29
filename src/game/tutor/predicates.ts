// The prologue's step predicates (PRO-02, docs/prologue-design.md §6.2, §11.2): named pure functions over the run,
// its recorded navigation notes and the undo base. Content names them by id (`TutorPredicateRef`); no closures in
// content. Each chapter's PR adds the predicates its steps need.
import type { TutorPredicateRef } from '../../content/types';
import { DDF_LIMIT } from '../../content/prologue/tuning';
import type { RunState } from '../types';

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
  /** A pin of a metric exists, optionally of a report source. */
  pinned: (run, args) => run.pins.some((p) => p.metric === str(args, 'metric') && (str(args, 'source') === undefined || p.source === str(args, 'source'))),
  /** A tool is owned. */
  toolOwned: (run, args) => run.tools.includes(String(args.tool)),
  /** The run is in a phase (BRIEFING, LIVE, REVIEW). */
  phase: (run, args) => run.phase === str(args, 'phase'),
  /** The prologue's cap is gone or raised (PRO-04, §5.2 T4): DDFPRD is out of DDFLIMIT, or DDFLIMIT's maximum is
   *  above the one Ruth left. Reads the installed policy: a draft in the basket does not count. */
  ddfCapRelieved: (run) => {
    const def = run.sim.wlm.definition;
    const cls = def.classes.find((c) => c.id === 'DDFPRD');
    if (!cls?.resourceGroup) return true;
    const group = def.resourceGroups.find((g) => g.id === cls.resourceGroup);
    return !!group && group.max !== null && DDF_LIMIT.max !== null && group.max > DDF_LIMIT.max;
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
