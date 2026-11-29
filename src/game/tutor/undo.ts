// The undo lessons' start-of-beat values (PRO-05, docs/prologue-design.md §5.3 W5, §5.4 H3): a flat snapshot of the
// configuration a lesson may ask the player to put back, taken when the beat that follows the change opens, and the
// predicate that asks whether every one of those values is back. Keys are prefixed with the scope, so the two
// lessons never read each other's base. Strings only: `TutorState.undoBase` is plain serialisable data.
import { allWorkloads } from '../workloads';
import { CICS_STORAGE } from '../../content/subsys';
import { packOf } from '../../content/packs';
import type { RunState } from '../types';

export type UndoScope = 'hardware' | 'cics';

const stable = (v: unknown): string => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .filter((k) => o[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(',')}}`;
};

/** Every value the hardware lesson's undo covers: LPAR profiles, the WLM class goals and groups, and the job classes
 *  (holding discretionary batch is done by taking its initiators away). */
function hardwareValues(run: RunState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of run.sim.config.lpars) {
    for (const p of l.pools) {
      out[`lpar:${l.id}:${p.pool}`] = stable({
        logical: p.logical,
        reserved: p.reserved,
        weight: p.weight,
        dedicated: p.dedicated,
        initialCapping: p.initialCapping,
        absoluteCapEngines: p.absoluteCapEngines,
      });
    }
    out[`lpar:${l.id}:meta`] = stable({
      memoryGb: l.memoryGb,
      definedCapacityMsu: l.definedCapacityMsu,
      capacityGroup: l.capacityGroup,
      hiperDispatch: l.hiperDispatch,
    });
  }
  for (const g of run.sim.config.capacityGroups) out[`group:${g.id}`] = stable(g);
  const def = run.sim.wlm.definition;
  for (const c of def.classes) out[`wlm:class:${c.id}`] = stable(c);
  for (const g of def.resourceGroups) out[`wlm:rg:${g.id}`] = stable(g);
  for (const j of run.sim.config.jobClasses) out[`job:${j.jobClass}`] = stable(j);
  // The policy's rules and its membership: a class, group or rule added after the capture must also read as a change
  // (the per-key loop above only sees what existed when the base was taken).
  out['wlm:subsystems'] = stable(def.subsystems);
  out['wlm:classIds'] = def.classes.map((c) => c.id).sort().join(',');
  out['wlm:groupIds'] = def.resourceGroups.map((g) => g.id).sort().join(',');
  out['job:ids'] = run.sim.config.jobClasses.map((j) => j.jobClass).sort().join(',');
  out['lpar:ids'] = run.sim.config.lpars.map((l) => l.id).sort().join(',');
  return out;
}

/** Every value the subsystem lesson's undo covers: one CICS region's settings and every workload's effective routing.
 *  The card's storage leak is not a setting, so it is left out (it ends by itself). */
function cicsValues(run: RunState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of run.sim.config.cics) {
    // The effective limit: an absent field means the content default, which is the value the editor writes when the
    // player restores a raised limit, so both spellings must compare equal.
    out[`region:${r.name}`] = stable({ maxTasks: r.maxTasks, qrFrac: r.qrFrac, edsaLimitMb: r.edsaLimitMb ?? CICS_STORAGE.defaultEdsaLimitMb });
  }
  const scenario = packOf(run.scenarioId).scenario;
  for (const w of allWorkloads(scenario, run)) {
    out[`routing:${w.id}`] = stable(run.sim.routing[w.id] ?? w.routing);
    out[`policy:${w.id}`] = stable(run.sim.routingPolicies?.[w.id] ?? { method: 'STATIC' });
  }
  return out;
}

export function undoValues(run: RunState, scope: UndoScope): Record<string, string> {
  return scope === 'hardware' ? hardwareValues(run) : cicsValues(run);
}

/** The scope's base as a plain `undoBase` map: `hw:`/`cics:` prefixed. */
export function captureUndo(run: RunState, scope: UndoScope): Record<string, string> {
  const prefix = scope === 'hardware' ? 'hw' : 'cics';
  return Object.fromEntries(Object.entries(undoValues(run, scope)).map(([k, v]) => [`${prefix}:${k}`, v]));
}

/** The keys of the scope's base that no longer hold. */
export function undoPendingKeys(run: RunState, scope: UndoScope): string[] {
  const base = run.tutor?.undoBase;
  if (!base) return [];
  const prefix = scope === 'hardware' ? 'hw' : 'cics';
  const now = undoValues(run, scope);
  return Object.keys(base)
    .filter((k) => k.startsWith(`${prefix}:`))
    .map((k) => k.slice(prefix.length + 1))
    .filter((k) => base[`${prefix}:${k}`] !== now[k]);
}
