import { poolEntitlement } from '../../hw/pools';
import { jobCpuDemand, jobShape } from '../../subsys/batch';
import { edsaInUseMb, effectiveMxt, qrTcb, storageCapTasks } from '../../subsys/cics';
import { blockedDbats, slotQueueStep } from '../../subsys/slots';
import { CICS_STORAGE, SLOT_QUEUE } from '../../../content/subsys';
import { OPERATIONS } from '../../../content/operations';
import { bpIoMultiplier, DB2 } from '../../subsys/db2';
import { buildSlices, entityLoadSlices, honorsPriority, scKeyAtService } from '../../workload/slices';
import { dispatchableDemand, sliceSpec } from '../../wlm/evaluate';
import { pagingDelayFrac } from '../../zos/storage';
import type { LparConfig, CicsStorageTick } from '../types';
import { TICK_SEC } from '../units';
import { DEFAULT_EFF_RATIO } from '../../../content/sim-tuning';
import { SERVER_STARVATION } from '../../../content/wlm/tuning';
import { type BatchSliceRef, type TickCtx, usesDb2 } from './ctx';
import { prepareDb2Reader } from './db2Contention';
import { atOrFind } from './plan';
import { applyCpuModifiers, aorFailFrac, classifyJob, combineCaps, discretionaryCaps, jobServiceSu, queuedMsgGb, resourceGroupCaps, rgSysplexShares, scaleSliceCpu, swapOut, wlLparKey, workloadScope } from './helpers';

/** Share of its offered work a dependent can complete this tick: 1, unless one of its server roles was granted
 * less than `SERVER_STARVATION.healthBelow` of its demand on the previous tick *and* the shortfall came from a cap
 * on that role (RF-09). Then the dependents complete at the server's granted share — throughput-limited, as a
 * starved MSTR/DBM1 holds commits and getpages and the work piles up behind its own limits — and the rest of the
 * arrivals time out there instead of all completing late. An image-wide CP shortage is not a capped role: it keeps
 * the bounded-delay form, because it takes the dependents' own CPU with it. Only roles recorded on this image's own
 * tick are seen, so a dependent served by another image keeps the latency form. */
export function starvedShare(
  servers: readonly { role: string }[] | undefined,
  roleHealth: Readonly<Record<string, { health: number; capped?: boolean }>> | undefined,
): number {
  if (!servers || !roleHealth) return 1;
  let share = 1;
  for (const srv of servers) {
    const h = roleHealth[srv.role];
    if (h?.capped && h.health < SERVER_STARVATION.healthBelow) share = Math.min(share, h.health);
  }
  return share;
}

/** 3–4. One z/OS image's slices (online + batch), storage state and pool demand. */
export function lparDemand(t: TickCtx, l: LparConfig): void {
  const { prev, scenario, def, env, clock, workloads, workloadById, addressSpaces, rates, io } = t;
  const { cfStallSec, db2FailFrac, mqFailFrac, runningBy, slicesBy, batchRefsBy, swappedBy, pagingFrac } = t;
  const img = t.plan.byLparId[l.id]!;
  const cpc = img.cpc;
  // This system's own CF service (link distance, its own sync→async conversion); plex average before the first CF tick.
  const cfSys = prev.env.cfBySystem?.[l.id];
  const cfServiceSec = cfSys ? cfSys.serviceSec + cfStallSec : t.cfServiceSec;
  const cfZosCpuSec = cfSys ? cfSys.zosCpuSec : t.cfZosCpuSec;
  const cpSp = img.cpSpeed;
  const zSp = img.ziipSpeed;
  const db2 = img.db2;
  const content = t.db2Contention;
  const profile = db2 && content?.profile.members.includes(db2.ssid) ? content.profile : undefined;
  const reader = profile?.reader;
  const resident = profile ? content?.before?.readers[db2!.ssid] : undefined;
  const residentReader = resident && reader && !workloadById[reader]?.routing[l.id] ? reader : undefined;
  const lostShare: Record<string, number> = {};
  for (const session of prev.cancelledSessions ?? []) {
    if (session.kind === 'TSO_USER' && session.lparId === l.id) lostShare[session.workloadId] = (lostShare[session.workloadId] ?? 0) + session.shareFrac;
  }
  const lostIds = Object.keys(lostShare);
  const imageRates = lostIds.length ? { ...rates } : rates;
  for (const id of lostIds) imageRates[id] = (rates[id] ?? 0) * Math.max(0, 1 - lostShare[id]!);
  const base = [
    ...applyCpuModifiers(buildSlices({ def, cpc, lpar: l, workloads, rates: imageRates, addressSpaces, scope: workloadScope.get(workloads), residentReader }), prev.mods),
    // RF-11: a loaded entity is its own constant demand, outside the workload's arrival-driven flow and its modifiers.
    ...entityLoadSlices(def, l, workloads, prev.entityLoads),
  ];
  const ioMult = db2
    ? bpIoMultiplier(db2.bufferPoolGb, (scenario.memory.db2WorkingSetGb[db2.ssid] ?? 100) * Math.pow(1 + DB2.workingSetGrowthPerDay, clock.day))
    : 1;
  const aors = img.aors;
  if (db2 && prev.terminatedUtilities?.some((u) => u.kind === 'RUNSTATS' && u.member === db2.ssid)) {
    const mult = OPERATIONS.staleStatsCpuMult;
    for (let i = 0; i < base.length; i++) {
      const slice = base[i]!;
      // A loaded entity's demand is its own engines, not the workload's CPU per transaction (RF-11).
      if (slice.kind === 'AS' || !slice.workloadId || !usesDb2(workloadById[slice.workloadId]!)) continue;
      base[i] = scaleSliceCpu(slice, mult);
    }
  }
  // CICS QR TCB load per AOR (CICS work is spread evenly over the image's AORs).
  let cicsQrCpu = 0;
  let cicsRate = 0;
  let ddfRate = 0;
  let ddfRtWeighted = 0;
  let cicsRtWeighted = 0;
  let ddfRefWeighted = 0;
  let cicsRefWeighted = 0;
  for (const s of base) {
    if (s.kind !== 'TXN' || !s.workloadId) continue;
    const w = workloadById[s.workloadId]!;
    const ioSvc = io[s.ioClass];
    const refRt = s.baseLatencySec + s.cpuSecPerTxn + s.ziipSecPerTxn + s.ioPerTxn * (ioSvc.rtSec - ioSvc.delaySec);
    // Slot hold time: last tick's in-region time without the CPU backlog wait; the unqueued time if nothing completed.
    const lastHold = env.holdByWorkloadLpar?.[img.wlKey[w.id] ?? wlLparKey(w.id, l.id)] ?? 0;
    const prevRt = lastHold > 0 ? lastHold : refRt;
    if (w.subsystem === 'CICS') {
      cicsQrCpu += s.rate * s.cpuSecPerTxn;
      cicsRate += s.rate;
      cicsRtWeighted += s.rate * prevRt;
      cicsRefWeighted += s.rate * refRt;
    }
    if (w.subsystem === 'DDF') {
      ddfRate += s.rate;
      ddfRtWeighted += s.rate * prevRt;
      ddfRefWeighted += s.rate * refRt;
    }
  }
  const meanQrFrac = aors.length ? aors.reduce((a, c) => a + c.qrFrac, 0) / aors.length : 0;
  const qr = qrTcb(aors.length ? (cicsQrCpu * meanQrFrac) / aors.length : 0);
  // Short on storage: a region whose EDSA cannot hold its in-flight tasks attaches fewer (CICS Performance p.76).
  const offeredPerAor = aors.length ? cicsRtWeighted / aors.length : 0;
  let maxTasks = 0;
  const storage: CicsStorageTick[] = [];
  for (const c of aors) {
    const cap = storageCapTasks(c, prev.tick, TICK_SEC, CICS_STORAGE);
    const eff = effectiveMxt(c.maxTasks, cap, offeredPerAor, CICS_STORAGE.sosThrashGamma);
    maxTasks += eff;
    const inFlight = Math.min(c.maxTasks, offeredPerAor);
    storage.push({
      region: c.name,
      limitMb: c.edsaLimitMb ?? CICS_STORAGE.defaultEdsaLimitMb,
      inUseMb: edsaInUseMb(c, inFlight, prev.tick, TICK_SEC, CICS_STORAGE),
      sos: eff < c.maxTasks && inFlight > cap,
    });
  }
  // APPROX: all AORs on this image share the pooled QR load. Offered load above one engine means continuous dispatch.
  if (storage.length) t.cicsStatsBy[l.id] = { storage, qrBusyFrac: Math.min(1, qr.qrBusy) };
  // Task-slot queues persist across ticks: offered load above MXT / MAXDBAT builds a backlog that only
  // drains at limit / hold time, and times out (MAXCONQW for DDF).
  const slotQ = (kind: 'MXT' | 'DBAT', on: boolean, rate: number, holdW: number, refW: number, limit: number, timeoutSec: number) => {
    if (!on) return { waitSec: 0, refSec: 0, failFrac: 0, waited: 0, admitted: 0, queued: 0 };
    const key = kind === 'MXT' ? img.mxtKey : img.dbatKey;
    const hold = rate > 0 ? holdW / rate : 0;
    const refHold = rate > 0 ? refW / rate : 0;
    const queued = prev.env.slotQueue?.[key] ?? 0;
    const r = kind === 'DBAT' && limit < 1 && resident
      ? blockedDbats(queued, rate, timeoutSec, TICK_SEC)
      : slotQueueStep(queued, rate, hold, limit, timeoutSec, TICK_SEC);
    if (r.queued > 1e-9) t.slotQueue[key] = r.queued;
    // Same queue at the unqueued service time, so RCA can tell a limit too low for the arrival rate from slow tasks.
    const refLimit = kind === 'DBAT' ? db2!.maxDbat : limit;
    const refSec = rate * refHold >= Math.max(1, Math.floor(refLimit)) ? r.waitSec : slotQueueStep(0, rate, refHold, refLimit, timeoutSec, TICK_SEC).waitSec;
    return { waitSec: r.waitSec, refSec, failFrac: r.failFrac, waited: r.waited, admitted: r.admitted, queued: r.queued };
  };
  const mxt = slotQ('MXT', aors.length > 0, cicsRate, cicsRtWeighted, cicsRefWeighted, maxTasks, SLOT_QUEUE.cicsQueueTimeoutSec);
  // Active readers and admitted claim waiters already own a thread. On participating members only, reserve
  // those threads before the existing analytic queue offers its next batch of attachments.
  const freeDbats = Math.max(0, (db2?.maxDbat ?? 0) - (resident?.count ?? 0) - (resident?.pending ?? 0));
  const dbat = slotQ('DBAT', !!db2, ddfRate, ddfRtWeighted, ddfRefWeighted, freeDbats, SLOT_QUEUE.ddfQueueTimeoutSec);
  if (dbat.waited > 1e-9) t.dbatWaitedByLpar[l.id] = dbat.waited;

  let readSlices: typeof base | undefined;
  let readAdmission = 1;
  // `base` holds fresh objects built for this tick, so transactions are completed in place.
  for (const s of base) {
    if (s.kind !== 'TXN' || !s.workloadId) continue;
    const w = workloadById[s.workloadId]!;
    const trackedReader = w.id === reader;
    let extra = 0;
    let failFrac = 0;
    let cpuAdd = 0;
    let ioPerTxn = s.ioPerTxn;
    const parts: Record<string, number> = {};
    const db2Work = usesDb2(w);
    if (db2Work) {
      ioPerTxn *= ioMult;
      parts.cf = DB2.cfRequestsPerTxn * cfServiceSec;
      parts.lock = DB2.lockWaitSecPerIndex * env.lockIndex;
      const ddfLock = profile ? content!.lockSec * (profile.writes[w.id] ?? 0) : 0;
      if (ddfLock > 0) parts.ddfLock = ddfLock;
      extra += parts.cf + parts.lock + ddfLock;
      // RF-10: a settled posting holds a write claim on the shared partition. A drain stops new claims in the write
      // class for its whole window, so the posting waits it out; a wait past the resource timeout fails it.
      const writeFrac = profile ? (profile.writes[w.id] ?? 0) : 0;
      if (writeFrac > 0) {
        const drain = content!.drain;
        if (drain) {
          // APPROX (PR-29): while claims are still held, add the tick-rounded run time to the time left until release is due.
          // The utility can get its drain sooner, or time out before it runs.
          const pendingRunTicks = drain.phase === 'WAITING' ? Math.ceil(profile!.drain.runSec / TICK_SEC) : 0;
          const remainSec = (Math.max(0, drain.untilTick - prev.tick) + pendingRunTicks) * TICK_SEC;
          if (remainSec > profile!.claimTimeoutSec) {
            failFrac = Math.max(failFrac, writeFrac);
          } else {
            const holdSec = writeFrac * remainSec;
            extra += holdSec;
            s.drainHoldSec = holdSec;
            parts.drainLock = (parts.drainLock ?? 0) + holdSec;
          }
        } else if (s.rate > 0) {
          // The claim lasts the posting's own transaction on this image. Keep its release so a drain that starts
          // before then waits for it (the drain's claim-release wait, Db2 13 Managing Performance PDF p.108
          // (printed 88)). No arrivals, no claim: a stale response time must not hold a later drain.
          const rt = env.rtByWorkloadLpar[img.wlKey[w.id] ?? wlLparKey(w.id, l.id)] ?? 0;
          const untilTick = prev.tick + Math.max(profile!.writerClaimFloorSec, rt) / TICK_SEC;
          const held = content!.writerClaims;
          if (!held || held.heldUntilTick < untilTick) content!.writerClaims = { heldUntilTick: untilTick };
        }
      }
      cpuAdd += DB2.cfRequestsPerTxn * cfZosCpuSec;
    }
    let outside = 0;
    let outsideRef = 0;
    if (w.subsystem === 'CICS' && aors.length) {
      parts.qr = s.cpuSecPerTxn * meanQrFrac * qr.qrWaitRatio;
      extra += parts.qr;
      outside += mxt.waitSec;
      outsideRef += mxt.refSec;
      failFrac = Math.max(failFrac, qr.failFrac, mxt.failFrac);
    }
    if (w.subsystem === 'DDF') {
      outside += dbat.waitSec;
      outsideRef += dbat.refSec;
      if (!trackedReader) failFrac = Math.max(failFrac, dbat.failFrac);
    }
    if (db2Work) t.onlineDb2Rate += s.rate;
    // A saturated QR TCB makes a region slow, not fast-failing, so it doesn't count as an abend for routing.
    let abendFrac = 0;
    if (db2FailFrac > 0 && db2Work) abendFrac = Math.max(abendFrac, db2FailFrac);
    if (mqFailFrac > 0 && w.mq) abendFrac = Math.max(abendFrac, mqFailFrac);
    const regionFail = prev.mods.regionFailFrac?.[img.wlKey[w.id] ?? wlLparKey(w.id, l.id)];
    if (regionFail) abendFrac = Math.max(abendFrac, regionFail);
    if (prev.mods.aorFailFrac && w.subsystem === 'CICS' && aors.length) {
      const sick = aorFailFrac(prev.mods.aorFailFrac, w.id, aors);
      if (sick.imageFrac > 0) {
        abendFrac = Math.max(abendFrac, sick.imageFrac);
        // Reporting: the abends fall in the sick regions only (CICS work is spread evenly over the AORs).
        const abends = (t.cicsAbendsBy[l.id] ??= {});
        for (const [region, frac] of sick.byRegion) abends[region] = (abends[region] ?? 0) + (s.rate * TICK_SEC * frac) / aors.length;
      }
    }
    failFrac = Math.max(failFrac, abendFrac);
    if (t.failByWorkloadLpar) s.abendFrac = abendFrac;
    if (w.mq && s.mqQueueFrac !== undefined) s.maxQueueMsgs = (prev.mqMaxDepth?.[w.id] ?? w.mq.maxDepthMsgs) * s.mqQueueFrac;
    // RF-09: a starved server carries its dependents at its granted share, so that part of the arrivals times out
    // in the dependent queue instead of every arrival completing late (SPEC §5.6).
    const share = starvedShare(w.servers, prev.last.lpars.find((x) => x.lparId === l.id)?.roleHealth);
    if (share < 1) failFrac = Math.max(failFrac, 1 - share);
    s.ioPerTxn = ioPerTxn;
    s.extraParts = parts;
    s.extraOtherSec = extra;
    s.outsideWaitSec = outside;
    s.outsideRefSec = outsideRef;
    s.failFrac = failFrac;
    s.cpEngines = s.cpEngines + s.rate * cpuAdd;
    s.cpuSecPerTxn = s.cpuSecPerTxn + cpuAdd;
    if (trackedReader) {
      (readSlices ??= []).push(s);
      readAdmission = Math.min(readAdmission, (1 - abendFrac) * share);
    }
    if (share < 1 && !trackedReader) {
      // Their CPU follows completions: work that times out waiting for the starved server does not run above it.
      s.cpEngines *= share;
      s.ziipEngines *= share;
    }
  }
  if (readSlices) {
    const offered = ddfRate * TICK_SEC + (prev.env.slotQueue?.[img.dbatKey] ?? 0);
    prepareDb2Reader(t, img, readSlices, offered, dbat.admitted, dbat.queued, readAdmission);
  }
  const slices = base;

  // Batch: one slice per service-class period of running jobs on this image.
  const refs: Record<string, BatchSliceRef> = {};
  // Storage: base + Db2 buffer pools + CICS regions + queued MQ messages + running jobs. When it
  // overcommits real memory, SRM swaps out the least important batch jobs (MPL/swap delay).
  const cicsRegions = img.cicsRegionCount;
  const fixedGb =
    (scenario.memory.osBaseGb[l.id] ?? 20) + (db2?.bufferPoolGb ?? 0) + cicsRegions * scenario.memory.cicsRegionGb + queuedMsgGb(prev, workloadById, l.id);
  const running = runningBy[l.id] ?? [];
  const seqRt = io.SEQ.rtSec;
  const swapped = swapOut(def, running, l.id, fixedGb, scenario.memory.batchJobGb, l.memoryGb, (j) => jobServiceSu(j, jobShape(j.def, cpSp, zSp, seqRt), cpc));
  if (swapped.size > 0) swappedBy[l.id] = swapped;
  let runningJobs = 0;
  const hasZiips = img.hasZiips;
  for (const j of running) {
    if (swapped.has(j)) continue;
    runningJobs++;
    const cls = classifyJob(def, j.def, l.id);
    const shape = jobShape(j.def, cpSp, zSp, seqRt);
    const scKey = scKeyAtService(def, cls.serviceClass, jobServiceSu(j, shape, cpc));
    const cfCpu = j.def.usesDb2 ? shape.ioRate * DB2.cfRequestsPerBatchIo * cfZosCpuSec : 0;
    // Jobs in different report classes need their own slice so RMF can report them apart.
    const refKey = cls.reportClass ? `${scKey}/${cls.reportClass}` : scKey;
    let ref = refs[refKey];
    if (!ref) {
      ref = {
        slice: sliceSpec({
          key: `BATCH:${refKey}@${l.id}`,
          scKey,
          fixedDemand: true,
          reportClass: cls.reportClass,
          kind: 'AS',
          workloadId: null,
          jobname: null,
          role: null,
          rate: 0,
          cpEngines: 0,
          ziipEngines: 0,
          mayOverflow: honorsPriority(def, cls.serviceClass, scKey),
          cpuSecPerTxn: 0,
          ziipSecPerTxn: 0,
          ioPerTxn: 0,
          baseLatencySec: 0,
          rtSigma: 0,
          timeoutSec: Infinity,
          servers: [],
          goalRtSec: null,
          slaRtSec: null,
          ioClass: 'SEQ',
          ioRate: 0,
          extraOtherSec: 0,
          failFrac: 0,
          outsideWaitSec: 0,
        }),
        jobs: [],
      };
      refs[refKey] = ref;
    }
    const demand = jobCpuDemand(shape, j, hasZiips);
    const cpWant = demand.cp + cfCpu;
    const ziWant = demand.ziip;
    ref.slice.cpEngines += cpWant;
    ref.slice.ziipEngines += ziWant;
    ref.slice.ioRate += shape.ioRate / Math.max(1, j.stretch);
    ref.jobs.push({ job: j, cp: cpWant, zi: ziWant, cfCpEngines: cfCpu, shape });
  }
  const batchRefs = Object.values(refs);
  // One TCB per running job.
  for (const r of batchRefs) r.slice.units = r.jobs.length;
  batchRefsBy[l.id] = batchRefs;
  const all = [...slices, ...batchRefs.map((r) => r.slice)];
  slicesBy[l.id] = all;

  const memDemand = fixedGb + runningJobs * scenario.memory.batchJobGb;
  pagingFrac[l.id] = pagingDelayFrac(memDemand, l.memoryGb);
}

/** After every image's slices exist, offer only dispatchable work (including its awake backlog) to PR/SM. */
export function planLpar(t: TickCtx, l: LparConfig): void {
  const { prev, def, config, cpcOf, workloadById, slicesBy, demands } = t;
  const img = t.plan.byLparId[l.id]!;
  const cpc = img.cpc;
  const all = slicesBy[l.id] ?? [];
  const hasZiip = img.hasZiips;
  const plexShare = rgSysplexShares(def, slicesBy, config.lpars, cpcOf, l.id, prev.backlog, prev.ziipBacklog);
  const cpShare = { entitlementEngines: poolEntitlement(cpc, config.lpars, l.id, 'CP') };
  const capOf = combineCaps(resourceGroupCaps(def, all, cpShare, img.suPerCpuSec, plexShare, workloadById, prev.backlog, prev.ziipBacklog, !hasZiip), discretionaryCaps(def, all, atOrFind(prev.wlm.systems, img.zosIdx, (s) => s.lparId === l.id)?.scps ?? []));
  t.capOfBy[l.id] = capOf;
  let cp = 0;
  let zi = 0;
  for (const s of all) {
    const demand = dispatchableDemand(s, prev.backlog, prev.ziipBacklog, capOf, !hasZiip);
    cp += demand.cp;
    zi += demand.zi;
  }
  const prevRt = atOrFind(prev.lpars, img.rtIdx, (x) => x.id === l.id);
  const ratio = (pool: 'CP' | 'ZIIP') => {
    const r = prevRt?.pools.find((p) => p.pool === pool);
    return r && r.deliveredEngines > 1e-6 ? Math.max(0.5, r.effectiveEngines / r.deliveredEngines) : DEFAULT_EFF_RATIO;
  };
  // Without zIIPs every eligible cycle runs on CPs.
  if (!hasZiip) {
    cp += zi;
    zi = 0;
  }
  demands.push({ lparId: l.id, pool: 'CP', demandEngines: cp / ratio('CP'), softCapEngines: Infinity });
  if (hasZiip) demands.push({ lparId: l.id, pool: 'ZIIP', demandEngines: zi / ratio('ZIIP'), softCapEngines: Infinity });
}

