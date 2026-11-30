// The handover's back-out list (PRO-02, docs/prologue-design.md §3.2, §11.2): the end-of-prologue configuration
// against the canonical Day 1 state, one line per difference, in a fixed order. Day 1 starts from the canonical state
// either way; the list is what makes that honest.
import { initState } from '../../sim/core/init';
import type { Scenario } from '../../sim/core/scenario';
import type { ServiceDefinition } from '../../sim/wlm/types';
import type { ProjectState } from '../projects';
import type { RunState } from '../types';

/** The configuration a handover covers: the end state against the canonical Day 1 values, by section, in the order
 *  the list reads. */
interface HandoverState {
  cpcs: unknown;
  lpars: unknown;
  capacityGroups: unknown;
  cfs: unknown;
  cfStructures: unknown;
  db2: unknown;
  cics: unknown;
  jobClasses: unknown;
  dasd: unknown;
  rmfIntervalMin: unknown;
  wlm: unknown;
  routing: unknown;
  routingPolicies: unknown;
  projects: unknown;
}

const SECTIONS: { label: string; of: (s: HandoverState) => unknown }[] = [
  { label: 'WLM policy', of: (s) => s.wlm },
  { label: 'Hardware', of: (s) => s.cpcs },
  { label: 'LPAR', of: (s) => s.lpars },
  { label: 'Capacity group', of: (s) => s.capacityGroups },
  { label: 'Coupling facility', of: (s) => s.cfs },
  { label: 'CF structure', of: (s) => s.cfStructures },
  { label: 'Db2', of: (s) => s.db2 },
  { label: 'CICS', of: (s) => s.cics },
  { label: 'Initiators', of: (s) => s.jobClasses },
  { label: 'DASD', of: (s) => s.dasd },
  { label: 'RMF interval', of: (s) => s.rmfIntervalMin },
  { label: 'Routing', of: (s) => s.routing },
  { label: 'Routing policy', of: (s) => s.routingPolicies },
  { label: 'Project', of: (s) => s.projects },
];

/** The policy's configuration, without its display name: an activation gives the policy a new name (BASEPOL2), and a
 *  name is not a setting the next shift has to back out. */
const policyOf = (d: ServiceDefinition) => ({
  classes: d.classes,
  reportClasses: d.reportClasses,
  resourceGroups: d.resourceGroups,
  // The policy-wide settings besides its name: a player can change these from the editor too.
  cicsRegionMode: d.cicsRegionMode ?? 'TRANSACTION',
  ioPriorityManagement: d.ioPriorityManagement ?? true,
  subsystems: d.subsystems,
});

/** The prologue run's configuration as the handover list reads it. */
function ofRun(r: RunState): HandoverState {
  return {
    wlm: policyOf(r.sim.wlm.definition),
    cpcs: r.sim.config.cpcs,
    lpars: r.sim.config.lpars,
    capacityGroups: r.sim.config.capacityGroups,
    cfs: r.sim.config.cfs,
    cfStructures: r.sim.config.cfStructures,
    db2: r.sim.config.db2,
    cics: r.sim.config.cics,
    jobClasses: r.sim.config.jobClasses,
    dasd: r.sim.config.dasd,
    rmfIntervalMin: r.sim.config.rmfIntervalMin,
    routing: r.sim.routing,
    routingPolicies: r.sim.routingPolicies ?? {},
    projects: r.projects,
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown): string => (x === undefined || x === null ? 'none' : typeof x === 'object' ? JSON.stringify(x) : String(x));

/** An array element's key: its id, name or name@lparId, else its index. */
function keyOf(x: unknown, i: number): string {
  if (!isObj(x)) return `#${i}`;
  const id = x.id ?? x.name ?? x.policyName ?? x.serviceClass;
  if (id === undefined) return `#${i}`;
  return typeof x.lparId === 'string' ? `${String(id)}@${x.lparId}` : String(id);
}

/** Leaf differences between two values, as `path: before → after`, keys in Day 1's order then the new ones sorted. */
function diff(path: string, a: unknown, b: unknown, out: string[]): void {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    const am = new Map(a.map((x, i) => [keyOf(x, i), x]));
    const bm = new Map(b.map((x, i) => [keyOf(x, i), x]));
    const keys = [...am.keys(), ...[...bm.keys()].filter((k) => !am.has(k)).sort()];
    for (const k of keys) {
      if (!bm.has(k)) out.push(`${path} ${k}: removed`);
      else if (!am.has(k)) out.push(`${path} ${k}: added`);
      else diff(`${path} ${k}`, am.get(k), bm.get(k), out);
    }
    return;
  }
  if (isObj(a) && isObj(b)) {
    const keys = [...Object.keys(a), ...Object.keys(b).filter((k) => !(k in a)).sort()];
    for (const k of keys) diff(`${path} ${k}`, a[k], b[k], out);
    return;
  }
  out.push(`${path}: ${text(a)} → ${text(b)}`);
}

/** The canonical Day 1 state the list compares against: the scenario's own plant and policy, with no projects. */
export function day1State(scenario: Scenario): HandoverState {
  const sim = initState(0, scenario);
  return {
    wlm: policyOf(sim.wlm.definition),
    cpcs: sim.config.cpcs,
    lpars: sim.config.lpars,
    capacityGroups: sim.config.capacityGroups,
    cfs: sim.config.cfs,
    cfStructures: sim.config.cfStructures,
    db2: sim.config.db2,
    cics: sim.config.cics,
    jobClasses: sim.config.jobClasses,
    dasd: sim.config.dasd,
    rmfIntervalMin: sim.config.rmfIntervalMin,
    routing: sim.routing,
    routingPolicies: sim.routingPolicies ?? {},
    projects: [] as ProjectState[],
  };
}

/** One line per setting that differs from Day 1's, in section order. Empty when the run changed nothing. */
export function backoutList(end: RunState, scenario: Scenario): string[] {
  const day1 = day1State(scenario);
  const now = ofRun(end);
  const out: string[] = [];
  for (const s of SECTIONS) diff(s.label, s.of(day1), s.of(now), out);
  return out;
}
