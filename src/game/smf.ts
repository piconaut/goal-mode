// Tier-2 "deep data" views (SPEC §8): Db2 accounting (SMF 101), CICS monitoring (SMF 110),
// batch job analytics (SMF 30) and CPU MF counters (SMF 113), built from what the sim measures.

import { DB2_PACKAGES, lsprCategory, SMF113 } from '../content/smf';
import { clockAt, hhmm, pad2 } from '../sim/core/clock';
import { lockHolderJob } from '../sim/subsys/batch';
import { emptyDb2Counters, type Db2ContentionCounters, type Db2Isolation } from '../sim/subsys/db2Contention';
import type { Scenario } from '../sim/core/scenario';
import { TICK_SEC, TICKS_PER_DAY } from '../sim/core/units';
import type { WorkloadDef } from '../sim/workload/types';
import { classify } from '../sim/wlm/classify';
import { allWorkloads } from './workloads';
import { clockHourOf, slotBaseline } from './sla';
import type { RunState, WorkloadHour } from './types';

export interface SmfHourRef {
  key: string;
  label: string;
}

/** Selectable hours: the current (open) hour, then closed hours newest first. */
export function smfHourRefs(run: RunState): SmfHourRef[] {
  const out: SmfHourRef[] = [];
  if (run.hour && run.phase === 'LIVE') out.push({ key: 'current', label: `${pad2(Math.floor(clockAt(run.sim.tick).hourOfDay))}:00 (this hour, so far)` });
  for (const h of [...run.smfHours].reverse()) out.push({ key: `${h.day}:${h.hourOfDay}`, label: `D${h.day + 1} ${pad2(h.hourOfDay)}:00–${pad2((h.hourOfDay + 1) % 24)}:00` });
  return out;
}

function hourData(run: RunState, key: string): { workloads: Record<string, WorkloadHour>; seconds: number; cpuVsBase?: Record<string, number>; dbatQueuedByLpar?: Record<string, number>; db2RollbacksByLpar?: Record<string, number>; db2Contention?: Record<string, Db2ContentionCounters> } | null {
  if (key === 'current') return run.hour ? { workloads: run.hour.workloads, seconds: Math.max(1, run.hour.ticks) * TICK_SEC, dbatQueuedByLpar: run.hour.dbatQueuedByLpar, db2Contention: run.hour.db2Contention } : null;
  const h = run.smfHours.find((x) => `${x.day}:${x.hourOfDay}` === key);
  return h ? { workloads: h.workloads, seconds: 3600, ...(h.cpuVsBase ? { cpuVsBase: h.cpuVsBase } : {}), ...(h.dbatQueuedByLpar ? { dbatQueuedByLpar: h.dbatQueuedByLpar } : {}), ...(h.db2RollbacksByLpar ? { db2RollbacksByLpar: h.db2RollbacksByLpar } : {}), db2Contention: h.db2Contention } : null;
}

/** A closed hour's frozen ratio (none if the workload had no baseline yet then, e.g. a new workload's first hour);
 * the open hour, and closed hours from before the freeze, divide by the live baseline. */
const ratioVsBase = (d: { cpuVsBase?: Record<string, number> }, id: string, cpuMs: number, base: Record<string, number> | undefined): number | null =>
  d.cpuVsBase ? (d.cpuVsBase[id] ?? null) : base?.cpu ? cpuMs / (1000 * base.cpu) : null;

const usesDb2 = (w: WorkloadDef) => w.servers.some((s) => s.role.startsWith('DB2.'));
const perTxnMs = (h: WorkloadHour, k: string) => (h.completions > 0 ? (1000 * (h.parts[k] ?? 0)) / h.completions : 0);

export interface Db2AcctRow {
  workloadId: string;
  package: string;
  connType: 'DDF' | 'CICS' | 'OTHER';
  txnPerSec: number;
  /** Class 1: elapsed in the application, ms per transaction. */
  class1Ms: number;
  /** CPU per transaction, ms, and its ratio to this workload's healthy baseline. */
  cpuMs: number;
  cpuVsBaseline: number | null;
  /** Class 3 suspensions, ms per transaction. */
  lockMs: number;
  /** Time waiting to acquire a drain lock, separate from transaction-lock suspension. */
  drainLockMs?: number;
  syncIoMs: number;
  cfMs: number;
  /** CPU queueing (not a class 3 suspension, but shows in class 2 not-accounted time). */
  notAccountedMs: number;
  /** Units of work that committed / rolled back in the hour (class 1 QWACCOMM / QWACABRT, RT-23). */
  commits: number;
  rollbacks: number;
  /** Rollback share, 0..100: rollbacks / (commits + rollbacks). */
  rollbackPct: number;
}

export function db2Accounting(run: RunState, scenario: Scenario, key: string): Db2AcctRow[] {
  const d = hourData(run, key);
  if (!d) return [];
  const hourOf = key === 'current' ? clockHourOf(run.sim.tick) : Number(key.split(':')[1]);
  return allWorkloads(scenario, run)
    .filter(usesDb2)
    .flatMap((w) => {
      const h = d.workloads[w.id];
      if (!h || h.completions <= 0) return [];
      const base = slotBaseline(run.hourBaselines, run.baselines, w.id, hourOf);
      const cpuMs = perTxnMs(h, 'cpu');
      const rollbacks = Math.min(h.completions, h.rolledBack ?? 0);
      return [
        {
          workloadId: w.id,
          package: DB2_PACKAGES[w.id] ?? w.work.PK ?? w.id,
          connType: w.subsystem === 'DDF' ? 'DDF' : w.subsystem === 'CICS' ? 'CICS' : 'OTHER',
          txnPerSec: h.completions / d.seconds,
          class1Ms: (1000 * h.rtSumSec) / h.completions,
          cpuMs,
          cpuVsBaseline: ratioVsBase(d, w.id, cpuMs, base),
          lockMs: perTxnMs(h, 'lock') + perTxnMs(h, 'ddfLock'),
          ...(h.parts.drainLock ? { drainLockMs: perTxnMs(h, 'drainLock') } : {}),
          syncIoMs: perTxnMs(h, 'io'),
          cfMs: perTxnMs(h, 'cf'),
          notAccountedMs: perTxnMs(h, 'cpuQueue') + perTxnMs(h, 'ziipQueue') + perTxnMs(h, 'dependency'),
          commits: h.completions - rollbacks,
          rollbacks,
          rollbackPct: (100 * rollbacks) / h.completions,
        } satisfies Db2AcctRow,
      ];
    });
}

/** Db2 statistics (DISPLAY DDF-style): the cumulative count of DBAT requests that waited for a slot during the
 * hour, per Db2 member. Real Db2 does not trace the wait for a thread at MAXDBAT in SMF 101; the analyst's clue is
 * the number of work items that had to wait for a DBAT (QUEDBAT/QDSTQDBT), shown by -DISPLAY DDF DETAIL
 * (Db2 13 Command Reference p.303; IFCID 73, Db2 13 Managing Performance p.143). The sim's queue model is
 * unchanged - this is a reporting view only. */
export interface Db2StatRow {
  lparId: string;
  ssid: string;
  /** Cumulative count of requests that waited for a DBAT during the hour. */
  dbatQueued: number;
  /** Units of work that rolled back on this member during the hour (Q3STABRT, RT-23). */
  rollbacks: number;
  contention?: Db2ContentionCounters;
}

/** Db2 rollbacks per LPAR running a Db2 member, for one hour's workload counts (RT-23). The work is split by the
 *  routing weights in force: a transaction routed to an image is served by the member there. */
export function db2RollbacksByLpar(run: RunState, scenario: Scenario, workloads: Record<string, WorkloadHour>): Record<string, number> {
  const rollbacks: Record<string, number> = {};
  const db2Work = allWorkloads(scenario, run).filter(usesDb2);
  for (const m of scenario.world.db2) {
    let rb = 0;
    for (const w of db2Work) {
      const h = workloads[w.id];
      if (!h || h.completions <= 0) continue;
      const share = (run.sim.routing[w.id] ?? w.routing)[m.lparId] ?? 0;
      if (share > 0) rb += Math.min(h.completions, h.rolledBack ?? 0) * share;
    }
    if (rb > 0) rollbacks[m.lparId] = rb;
  }
  return rollbacks;
}

export function db2Statistics(run: RunState, scenario: Scenario, key: string): Db2StatRow[] {
  const d = hourData(run, key);
  if (!d) return [];
  const byLpar = d.dbatQueuedByLpar ?? {};
  // A closed hour keeps the split it was reported with; only the open hour follows live routing.
  const rollbacks = d.db2RollbacksByLpar ?? db2RollbacksByLpar(run, scenario, d.workloads);
  return scenario.world.db2.map((m) => ({
    lparId: m.lparId,
    ssid: m.ssid,
    dbatQueued: byLpar[m.lparId] ?? 0,
    rollbacks: rollbacks[m.lparId] ?? 0,
    ...(scenario.db2Contention?.members.includes(m.ssid) ? { contention: d.db2Contention?.[m.ssid] ?? emptyDb2Counters() } : {}),
  }));
}

export interface Db2BlockerRow {
  workloadId: string;
  member: string;
  lparId: string;
  object: string;
  isolation: Db2Isolation;
  serviceClass: string;
  type: 'CS READ CLAIM' | 'RR READ CLAIM' | 'CURSOR LOCK' | 'REPEATABLE READ LOCK';
  count: number;
  ageSec: number;
  cpuDelayPct: number;
  capPct: number;
  affectedWorkloads: string[];
  affectedLpars: string[];
}

/** A batch job holding escalated table space locks (LOCK_ESCALATION, PT-52), as DISPLAY DATABASE LOCKS lists a
 *  holder: the job's correlation ID, its member and the object. */
export interface Db2LockHolder {
  job: string;
  lparId: string;
  member: string | null;
  object: string;
  backoutUntilTick?: number;
}

export interface Db2BlockerView {
  rows: Db2BlockerRow[];
  drain?: { name: string; phase: 'WAITING' | 'DRAINED'; startedTick: number; object: string; member: string; pendingReaders: number };
  lockHolder?: Db2LockHolder;
}

/** The running job of the stream that holds the lock boost's escalated locks, if the boost is on and one runs. */
export function db2LockHolder(run: RunState): Db2LockHolder | undefined {
  const { sim } = run;
  const backingOut = sim.batch.jobs.find((job) => job.lockBackout && job.lockBackout.untilTick > sim.tick);
  const job = backingOut ?? lockHolderJob(sim.mods, sim.batch.jobs);
  const object = backingOut?.lockBackout?.object ?? sim.mods.lockHolder?.object;
  if (!object || !job?.lparId) return undefined;
  return {
    job: job.def.name, lparId: job.lparId, member: sim.config.db2.find((m) => m.lparId === job.lparId)?.ssid ?? null, object,
    ...(backingOut?.lockBackout ? { backoutUntilTick: backingOut.lockBackout.untilTick } : {}),
  };
}

/** DISPLAY BLOCKERS DETAIL snapshot. Game cohorts carry average ages and workload IDs. */
export function db2Blockers(run: RunState, scenario: Scenario): Db2BlockerView {
  const rows: Db2BlockerRow[] = [];
  const profile = scenario.db2Contention;
  const state = run.sim.env.db2Contention;
  const lockHolder = db2LockHolder(run);
  if (!profile || !state) return lockHolder ? { rows, lockHolder } : { rows };
  const members = run.sim.config.db2.filter((m) => profile.members.includes(m.ssid));
  const affectedLpars = members.map((m) => m.lparId);
  const workload = allWorkloads(scenario, run).find((w) => w.id === profile.reader);
  let pendingReaders = 0;
  for (const m of members) {
    const r = state.readers[m.ssid];
    pendingReaders += r?.pending ?? 0;
    if (!r || r.count <= 0) continue;
    const common = {
      workloadId: profile.reader, member: m.ssid, lparId: m.lparId, object: profile.object,
      isolation: profile.isolation,
      serviceClass: workload ? classify(run.sim.wlm.definition, { ...workload.work, SY: m.lparId }).serviceClass : '',
      count: r.count, ageSec: r.ageSec,
      cpuDelayPct: 100 * r.cpuDelayFrac, capPct: 100 * r.capFrac, affectedLpars,
    };
    rows.push({ ...common, type: profile.isolation === 'RR' ? 'RR READ CLAIM' : 'CS READ CLAIM', affectedWorkloads: [] });
    if (profile.lockSecPerReader[profile.isolation] > 0) {
      rows.push({ ...common, type: profile.isolation === 'RR' ? 'REPEATABLE READ LOCK' : 'CURSOR LOCK',
        affectedWorkloads: Object.keys(profile.writes).filter((id) => profile.writes[id]! > 0) });
    }
  }
  const drain = state.drain;
  return {
    rows,
    ...(drain ? { drain: { name: profile.drain.name, phase: drain.phase, startedTick: drain.startedTick, object: profile.object, member: profile.drain.member, pendingReaders } } : {}),
    ...(lockHolder ? { lockHolder } : {}),
  };
}

export interface CicsTxnRow {
  workloadId: string;
  tranId: string;
  txnPerSec: number;
  avgRtMs: number;
  cpuMs: number;
  cpuVsBaseline: number | null;
  /** Waiting for the QR TCB (non-threadsafe code serialised on one TCB). */
  qrWaitMs: number;
  /** Waiting for an MXT slot before the task is attached. */
  mxtWaitMs: number;
  /** Dispatched by CICS but not running on a CP: USRDISPT − USRCPUT (z/OS CPU queueing, and the CPU backlog). */
  dispMinusCpuMs: number;
  failed: number;
  /** Failed share of the hour's transactions, 0..100. */
  failedPct: number;
}

export function cicsMonitoring(run: RunState, scenario: Scenario, key: string): CicsTxnRow[] {
  const d = hourData(run, key);
  if (!d) return [];
  const hourOf = key === 'current' ? clockHourOf(run.sim.tick) : Number(key.split(':')[1]);
  return allWorkloads(scenario, run)
    .filter((w) => w.subsystem === 'CICS')
    .flatMap((w) => {
      const h = d.workloads[w.id];
      if (!h || h.completions <= 0) return [];
      const base = slotBaseline(run.hourBaselines, run.baselines, w.id, hourOf);
      const cpuMs = perTxnMs(h, 'cpu');
      return [
        {
          workloadId: w.id,
          tranId: w.work.TN ?? w.id,
          txnPerSec: h.completions / d.seconds,
          avgRtMs: (1000 * h.rtSumSec) / h.completions,
          cpuMs,
          cpuVsBaseline: ratioVsBase(d, w.id, cpuMs, base),
          qrWaitMs: perTxnMs(h, 'qr'),
          mxtWaitMs: perTxnMs(h, 'outside'),
          dispMinusCpuMs: perTxnMs(h, 'cpuQueue') + perTxnMs(h, 'backlogWait'),
          failed: h.failed,
          failedPct: (100 * h.failed) / (h.completions + h.failed),
        },
      ];
    });
}

export interface CicsStorageRow {
  region: string;
  peakMb: number;
  limitMb: number;
  sosSec: number;
  /** QR TCB dispatch / interval %, absent for hours without measured QR dispatch time. */
  qrBusyPct?: number;
  /** Transactions that abended in the region during the hour. */
  abends?: number;
}

/** CICS statistics per AOR for an hour: storage, transaction abends (CICS TS 6 Statistics Reference PDF p.358,
 * printed 348) and QR dispatch / interval (CICS TS 6 Performance Guide PDF p.19, printed 11). */
export function cicsStorageStats(run: RunState, key: string): CicsStorageRow[] {
  const st = key === 'current' ? run.hour?.cicsStorage : run.smfHours.find((x) => `${x.day}:${x.hourOfDay}` === key)?.cicsStorage;
  return Object.entries(st ?? {})
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([region, { qrDispatch, ...v }]) => ({
      region,
      ...v,
      ...(qrDispatch ? { qrBusyPct: 100 * qrDispatch.dispatchSec / qrDispatch.intervalSec } : {}),
    }));
}

export interface BatchJobRow {
  name: string;
  stream: string;
  lparId: string;
  critical: boolean;
  /** Seconds after the night's 06:00 day start. */
  queuedAtSec: number;
  startSec: number;
  endSec: number;
  queuedSec: number;
  elapsedSec: number;
  stretch: number;
}

export interface BatchNight {
  /** Played day whose night this is (the night that ended at the following 06:00, or is running). */
  day: number;
  dayStartTick: number;
  jobs: BatchJobRow[];
  /** Critical path (longest chain of critical jobs ending last), by job name. */
  criticalEnd: string | null;
  /** Critical jobs' lost-time breakdown; absent until the night's report exists (after its day ends). */
  critical?: { delaySharePct?: Record<'cpu' | 'io' | 'lock' | 'db2' | 'swap' | 'init', number>; abended: string[]; failCodes?: Record<string, string> };
}

/** SMF 30-style job records for the most recent night with completed jobs. */
export function batchNight(run: RunState): BatchNight | null {
  const ends = run.sim.rmf.intervals.flatMap((iv) => iv.jobs);
  if (ends.length === 0) return null;
  const lastEnd = Math.max(...ends.map((j) => j.endTick));
  // A night's jobs belong to the played day that started at the 06:00 before they were released.
  const nightDay = Math.floor((lastEnd - TICKS_PER_DAY / 2) / TICKS_PER_DAY);
  const dayStartTick = nightDay * TICKS_PER_DAY;
  const jobs = ends
    .filter((j) => j.endTick > dayStartTick && j.endTick <= dayStartTick + TICKS_PER_DAY * 1.5)
    .map((j) => {
      const endSec = (j.endTick - dayStartTick) * TICK_SEC;
      const startSec = endSec - j.elapsedSec;
      return { name: j.name, stream: j.stream, lparId: j.lparId, critical: j.critical, queuedAtSec: startSec - j.queuedSec, startSec, endSec, queuedSec: j.queuedSec, elapsedSec: j.elapsedSec, stretch: j.stretch };
    })
    .sort((a, b) => a.startSec - b.startSec || (a.name < b.name ? -1 : 1));
  const crit = jobs.filter((j) => j.critical).sort((a, b) => b.endSec - a.endSec)[0];
  const out: BatchNight = { day: nightDay, dayStartTick, jobs, criticalEnd: crit?.name ?? null };
  const nb = run.reports.find((r) => r.day === nightDay)?.batch;
  if (nb) {
    const d = nb.criticalDelaySec;
    const total = d ? d.cpu + d.io + d.lock + d.db2 + d.swap + d.init : 0;
    out.critical = {
      ...(d && total > 0 ? { delaySharePct: { cpu: (100 * d.cpu) / total, io: (100 * d.io) / total, lock: (100 * d.lock) / total, db2: (100 * d.db2) / total, swap: (100 * d.swap) / total, init: (100 * d.init) / total } } : {}),
      abended: nb.criticalAbended ?? [],
      ...(nb.criticalFailCodes ? { failCodes: nb.criticalFailCodes } : {}),
    };
  }
  return out;
}

export const nightClock = (n: BatchNight, sec: number) => hhmm(n.dayStartTick + Math.round(sec / TICK_SEC));

export interface Smf113Row {
  lparId: string;
  l1mpPct: number;
  rni: number;
  cpi: number;
  lspr: 'LOW' | 'AVERAGE' | 'HIGH';
  /** Share of delivered CP capacity running on VM/VL logical CPs. */
  nonVhFrac: number;
}

/** CPU MF counters per z/OS image (FICTIONAL model in content/smf.ts). */
export function smf113(run: RunState): Smf113Row[] {
  const sim = run.sim;
  const cpcEngines = sim.config.cpcs.reduce((a, c) => a + c.engines.CP, 0);
  const cpcBusy = cpcEngines > 0 ? sim.lpars.reduce((a, l) => a + (l.pools.find((p) => p.pool === 'CP')?.deliveredEngines ?? 0), 0) / cpcEngines : 0;
  return sim.config.lpars
    .filter((l) => l.kind === 'ZOS')
    .map((l) => {
      const rt = sim.lpars.find((x) => x.id === l.id)?.pools.find((p) => p.pool === 'CP');
      const delivered = rt?.deliveredEngines ?? 0;
      const nonVh = rt && delivered > 0 ? Math.max(0, Math.min(1, (delivered - rt.vh) / delivered)) : 0;
      const l1mp = SMF113.l1mpBase + SMF113.l1mpPerNonVhFrac * nonVh;
      const rni = SMF113.rniBase + SMF113.rniPerNonVhFrac * nonVh + SMF113.rniPerCpcBusyFrac * Math.min(1, cpcBusy);
      return {
        lparId: l.id,
        l1mpPct: l1mp,
        rni,
        cpi: SMF113.cpiBase + SMF113.cpiPerL1mpRni * l1mp * rni,
        lspr: lsprCategory(l1mp, rni),
        nonVhFrac: nonVh,
      };
    });
}
