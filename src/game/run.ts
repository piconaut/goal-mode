import { toolOn } from './run/shared';
import { ALERTS } from '../content/alerts';
import type { DifficultyId } from '../content/difficulty';
import { DRAFT_OPTIONS, DRAFT_TUNING } from '../content/draft';
import { ROSTERS } from '../content/entities';
import { AUDIT } from '../content/events/midwest-events';
import { HINT_SENDER, STRAIN } from '../content/hints';
import { INSIGHT, MON3_CHARTS } from '../content/tools';
import { chargeHeldRecalls, gatewayStatus, recallStatus } from './operations';
import { applyCommands, type Command } from '../sim/core/commands';
import { initState } from '../sim/core/init';
import { Rng, streamRng } from '../sim/core/rng';
import type { Scenario } from '../sim/core/scenario';
import { step } from '../sim/core/step';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../sim/core/units';
import { estimateMonth } from '../sim/cost/mlc';
import { DB2_CONNECT_FAIL, type NightSummary } from '../sim/subsys/batch';
import { classify } from '../sim/wlm/classify';
import { emptyAlerts, evaluateAlerts, suspendAlerts } from './alerts';
import { emptyAutomation, runAutomation } from './automation';
import { opexBudgetFor } from './catalog';
import { difficultyOf, scaleEventCommands, scenarioFor } from './difficulty';
import { hintLevelFor, morningHints } from './hints';
import { deliverInquiries } from './inquiries';
import { accumulateMon3, emptyCharts, recordMon3 } from './mon3Charts';
import { emptyPolicyBook, savedPolicy, scheduledActivation } from './policies';
import { grantProjectHours } from './projects';
import { failRisk, policyFailuresWithLaterToday, requestChange } from './run/changes';
import { strainedClasses, sysotherByLpar, wlmHidSlides, worstPiOfDay } from './run/diagnostics';
import { drawEvents, eventEndLog, eventStartLog, resolveEvent, settleEndedGatewaySources, storyFor } from './run/events';
import { applyBackout, landRoutineChanges } from './run/otherTeamChanges';
import { accumulateHour, closeHour, copyHourForAdvance, newHour } from './run/hourly';
import { addGroupedIncident } from './run/grouping';
import type { GameContent } from './run/shared';
import { BASE_HOURS, cardInForce, cardRunning, clampTrust, facetOf, logLine, mapTrust, msg, overallTrust } from './run/shared';
import { incidentSubjects } from './evidence';
import { acceptedAnswers, truthCause, type TruthContext } from './rcaTruth';
import { BATCH_INCIDENT, batchMissCard, batchMissMechanism, batchMissTrigger, capacityBasis, importanceRank, markMet, workScopeOf } from './sla';
import { nightStartTick } from './night';
import { tfpAtDayEnd } from './tfp';
import { alertingAgentDown, expireToolTrials, measurementCommands, trialTool } from './tools';
import {
  FACETS,
  facetsOf,
  type DayReport,
  type Facet,
  type Incident,
  type IncidentTruth,
  type PlannedChange,
  type RunState
} from './types';
import { SAVE_VERSION } from './runFile';
import { dueBeat, enterBeat, newTutor, progressTutor } from './tutor/engine';
import { floorTrust, inPrologue, markApplied, markScriptedFailure, prologueChangeRisk, prologueScriptedFailure } from './tutor/rules';
import { applyMigratedRequest } from './run/migrate';
import { packOf } from '../content/packs';
import { allWorkloads } from './workloads';
import { resolveCulprits } from './culprits';
import { cicsStorageReach, hourUnion, recordReplayTick, regionKey, resolveReach, type ReachWorld } from './footprint';
import { effectiveAddressSpaces, effectiveWorkloads } from '../sim/core/tick/helpers';
import { recallIncomingIops } from '../sim/core/tick/operatorEffects';

export type { GameContent } from './run/shared';
export { allWorkloads } from './workloads';

/** Activate a saved policy now: an ordinary Change Desk activation (emergency when the day is live). */
export function activateSavedPolicy(run: RunState, content: GameContent, name: string): { run: RunState; ok: boolean; message: string } {
  const def = savedPolicy(run, name);
  if (!def) return { run, ok: false, message: `No saved policy ${name}` };
  return requestChange(run, content, { label: `Activate policy ${def.policyName}`, commands: [{ kind: 'ACTIVATE_POLICY', definition: structuredClone(def) }] });
}

/** The sim at run creation: the content's starting commands (PRO-02), then the difficulty's starting fixes, on the
 *  seeded month-to-date cost when the content has one. Each is absent on the three scenarios. */
function startingSim(sim: RunState['sim'], content: GameContent, difficulty: DifficultyId): RunState['sim'] {
  const commands = [...(content.startingCommands ?? []), ...(content.startingFixes?.[difficulty] ?? []).flatMap((f) => f.commands)];
  const s = applyCommands(sim, commands);
  return content.startingCost ? { ...s, cost: structuredClone(content.startingCost) } : s;
}

export function newRun(baseScenario: Scenario, content: GameContent, seed: number, difficulty: DifficultyId = 'NORMAL', daily?: string): RunState {
  const diff = difficultyOf(difficulty);
  const scenario = scenarioFor(baseScenario, difficulty);
  const trust = Object.fromEntries((content.facets?.map((f) => f.id) ?? FACETS).map((f) => [f, diff.startTrust])) as Record<Facet, number>;
  let run: RunState = {
    version: SAVE_VERSION,
    scenarioId: scenario.id,
    difficulty,
    seed,
    ...(daily ? { daily } : {}),
    sim: startingSim(initState(seed, scenario), content, difficulty),
    phase: 'BRIEFING',
    day: 0,
    maxDays: content.maxDays,
    trust,
    ...(content.facets ? { facetWeights: Object.fromEntries(content.facets.map((f) => [f.id, f.weight])) } : {}),
    ...(content.batchMissFacet ? { batchMissFacet: content.batchMissFacet } : {}),
    hoursLeft: BASE_HOURS,
    baseHours: BASE_HOURS,
    bonusHours: [],
    fatigue: 0,
    opexBudgetMonthly: content.opexBudgetMonthly * diff.opexBudgetMult,
    capexRemaining: content.capexQuarter * diff.capexMult,
    opexSpentThisMonth: 0,
    insight: INSIGHT.starting,
    tools: [...(content.startTools ?? [])],
    toolsOff: [],
    reportsOpenedToday: [],
    codexReports: [],
    smfHours: [],
    mon3Charts: null,
    pins: [],
    alerts: emptyAlerts(),
    automation: emptyAutomation(),
    policies: emptyPolicyBook(),
    projects: [],
    capacityDays: [],
    capacityToday: null,
    perks: [],
    constraints: [],
    batchDeadlineSec: 24 * 3600,
    changes: [],
    nextId: 1,
    events: [],
    pendingCommands: [],
    hour: null,
    baselines: {},
    incidents: [],
    reports: [],
    inbox: [],
    draft: null,
    score: 0,
    consecutiveBatchMisses: 0,
    billsSeen: 0,
    log: [],
    endReason: null,
    ...(content.prologue ? { tutor: newTutor() } : {}),
  };
  if (content.startTools?.length) run = { ...run, sim: applyCommands(run.sim, measurementCommands(run, scenario)) };
  const fixed = content.startingFixes?.[difficulty] ?? [];
  if (fixed.length > 0) run = msg(run, 'Previous team', 'Handover notes', `Before leaving we sorted out a few things: ${fixed.map((f) => f.label).join('; ')}. The rest is yours.`);
  run = drawEvents(run, content, 0);
  return storyFor(run, content, 0);
}

const FAILED_TAIL = ' Hours were spent; try again tomorrow.';
const POLICY_RETRY_TAIL = ' Its edits go back to the pending policy (unless newer edits are pending or a later activation succeeds); activate to reschedule.';

/** BRIEFING → LIVE: activate planned changes due today (with failure risk). */
export function startDay(run: RunState, content: GameContent): RunState {
  if (run.phase !== 'BRIEFING') return run;
  let r = run;
  const changes: PlannedChange[] = [];
  for (const c of r.changes) {
    if (c.status === 'PLANNED' && c.activateDay === r.day) {
      const attempt = changes.filter((x) => x.label === c.label).length;
      const scripted = prologueScriptedFailure(r, content);
      const risk = prologueChangeRisk(r, content) ?? failRisk(r);
      const failed = streamRng(r.seed, 'activate', r.day, c.label, attempt).chance(risk);
      if (failed) {
        r = markScriptedFailure(r, content);
        changes.push({ ...c, status: 'FAILED', ...(scripted ? { failure: scripted.reason } : {}) });
        const policy = c.commands.some((x) => x.kind === 'ACTIVATE_POLICY') ? POLICY_RETRY_TAIL : '';
        const why = scripted
          ? `${scripted.reason}${FAILED_TAIL}`
          : `Implementation backed out (risk was ${Math.round(risk * 100)} %; tired teams and rushed changes fail more often).${FAILED_TAIL}`;
        r = msg(r, 'Change board', `Change failed: ${c.label}`, `${why}${policy}`);
        continue;
      }
      r = { ...r, pendingCommands: [...r.pendingCommands, ...c.commands] };
      changes.push({ ...c, status: 'APPLIED' });
      r = markApplied(r, content, c.id);
      r = logLine(r, `Planned change applied: ${c.label}`);
      if (c.backoutChangeId) r = applyBackout(r, content, c.backoutChangeId);
      if (c.migratedEventId) {
        const scenario = scenarioFor(packOf(r.scenarioId).scenario, r.difficulty);
        r = { ...applyMigratedRequest({ ...r, phase: 'LIVE' }, scenario, content, c.migratedEventId), phase: 'BRIEFING' };
      }
    } else {
      if (c.status === 'APPLIED' && c.revertDay === r.day) {
        r = { ...r, pendingCommands: [...r.pendingCommands, ...c.revertCommands] };
      }
      changes.push(c);
    }
  }
  r = { ...r, changes, phase: 'LIVE', hour: newHour(r.sim.tick), mon3Charts: null };
  // A failed policy activation followed by a later install today: the failure mail was written before the later
  // change was known to succeed, so correct it. Only claim the edits are live when the later policy carries them.
  const laterInstalls = policyFailuresWithLaterToday(r);
  if (laterInstalls.length > 0) {
    const todo = [...laterInstalls];
    r = {
      ...r,
      inbox: r.inbox.map((m) => {
        if (m.day !== r.day) return m;
        const k = todo.findIndex((x) => m.subject === `Change failed: ${x.failed.label}` && m.body.includes(FAILED_TAIL + POLICY_RETRY_TAIL));
        if (k < 0) return m;
        const [hit] = todo.splice(k, 1);
        const outcome = hit!.editsLive
          ? ` Later activation ${hit!.laterName} went live with the edits this request made, so there is nothing to reschedule.`
          : ` Later activation ${hit!.laterName} also went live today, but it did not carry this request's edits, and they are not pending again: make them again and activate.`;
        return { ...m, body: m.body.replace(FAILED_TAIL + POLICY_RETRY_TAIL, outcome) };
      }),
    };
  }
  // Today's chart history starts at 06:00 and shows the planned changes just applied.
  if (chartsActive(r)) r = { ...r, mon3Charts: { ...emptyCharts(r), logSeen: run.log.length, lastLogLine: run.log.at(-1) ?? null } };
  return r;
}

const chartsActive = (r: RunState) => toolOn(r, 'MON3_CHARTS') && toolOn(r, 'RMF_MON3');

/** Advance the live day by up to `ticks` ticks. Ends the day automatically at 06:00. */
export function advance(run: RunState, baseScenario: Scenario, content: GameContent, ticks: number): RunState {
  const scenario = scenarioFor(baseScenario, run.difficulty);
  const defs = new Map(content.events.map((d) => [d.id, d]));
  let r = run;
  let hour: ReturnType<typeof copyHourForAdvance> | undefined;
  const rules = r.tutor ? content.prologue : undefined;
  for (let i = 0; i < ticks && r.phase === 'LIVE'; i++) {
    const tick = r.sim.tick;
    // A beat is a stop tick (PRO-02, docs/prologue-design.md §11.3): the clock stops before the beat's tick runs.
    const due = rules ? dueBeat(r, rules, false) : null;
    if (due !== null) {
      r = enterBeat(r, rules!, due);
      break;
    }
    r = landRoutineChanges(r, content);
    for (const event of r.sim.cicsRecycles?.length ? r.events : []) {
      if (!event.ended && event.endOnRecycleTick === tick && (event.endTick === null || event.endTick > tick)) {
        r = resolveEvent(r, event);
      }
    }
    // The hour's scheduled switch is issued before the tick's queued commands (PR-01): a queued activation is the
    // later act, so it wins the tick and the editor's "Queued for next tick" is what the player gets. A scheduled
    // switch that the queue overrides still shows in the log, so it never disappears silently.
    const switchTo = scheduledActivation(r);
    const cmds: Command[] = [];
    if (switchTo) {
      const name = switchTo.definition.policyName;
      cmds.push(switchTo);
      const queued = [...r.pendingCommands].reverse().find((c) => c.kind === 'ACTIVATE_POLICY');
      const overridden = queued !== undefined && queued.definition.policyName !== name;
      r = logLine(r, `V WLM,POLICY=${name} (scheduled)${overridden ? `, then the queued activation ${queued.definition.policyName}` : ''}`);
    }
    cmds.push(...r.pendingCommands);
    let events = r.events;
    const resolvedEnd = new Map<string, Command[]>();
    const resolvedCpcs = new Map<string, Set<string>>();
    const resolvedCulprits = new Map<string, string[]>();
    for (const e of events) {
      const def = defs.get(e.defId);
      if (!e.started && !e.ended && e.startTick <= tick) {
        const severity = e.severity ?? difficultyOf(r.difficulty).eventSeverityMult;
        cmds.push(...scaleEventCommands(def?.begin ?? [], def?.fixedSeverity && e.severity === undefined ? 1 : severity));
        if (def?.culprits) {
          const c = resolveCulprits(r.sim, effectiveWorkloads(scenario, r.sim), def.culprits, e.uid, severity, def.durationHours ?? ROSTERS.sizingHours);
          cmds.push(...c.commands);
          resolvedEnd.set(e.uid, [...e.endCommands, { kind: 'CLEAR_ENTITY_LOADS', tag: e.uid }]);
          resolvedCulprits.set(e.uid, c.ids);
        }
        if (def?.capacityDrop) {
          // A site power cap throttles every CPC on the floor; the end restores each one's setting.
          const restore: Command[] = [];
          const affectedCpcs = new Set<string>();
          for (const cpc of r.sim.config.cpcs) {
            const to = Math.max(4, cpc.capacitySetting - def.capacityDrop) as 4 | 5 | 6 | 7;
            if (to < cpc.capacitySetting) affectedCpcs.add(cpc.id);
            cmds.push({ kind: 'SET_CPC_CAPACITY', cpcId: cpc.id, capacitySetting: to, reason: 2 });
            restore.push({ kind: 'SET_CPC_CAPACITY', cpcId: cpc.id, capacitySetting: cpc.capacitySetting });
          }
          resolvedEnd.set(e.uid, restore);
          resolvedCpcs.set(e.uid, affectedCpcs);
        }
        if (def?.announcement) r = msg(r, 'Operations', def.name, def.announcement);
        if (def?.perkTip && r.perks.includes(def.perkTip.perk)) {
          // The tip is the perk's: tag the sender so the player knows where it came from (PT-13).
          const perk = DRAFT_OPTIONS.find((o) => o.id === def.perkTip!.perk)?.title.replace(/^Perk: /, '');
          r = msg(r, perk ? `${def.perkTip.from} (${perk})` : def.perkTip.from, def.name, def.perkTip.text);
        }
        // Only cards the player was told about may appear in the log (and its chart markers).
        const line = def ? eventStartLog(r, def, e.uid) : null;
        if (line) r = logLine(r, line);
      }
      if (e.started && !e.ended && e.endTick !== null && e.endTick <= tick) {
        cmds.push(...e.endCommands);
        const line = def ? eventEndLog(r, def, e.uid) : null;
        if (line) r = logLine(r, line);
      }
    }
    const sim = step(r.sim, cmds, scenario);
    r = logConnectFailures(r, sim);
    const resolvedAffects = new Map<string, string[]>();
    // The workloads whose effective routing (pending commands and dynamic routing already applied for this tick)
    // puts them on these CPCs.
    const scopeOf = (cpcs: ReadonlySet<string>): string[] => {
      const affectedLpars = new Set(sim.config.lpars.filter((l) => cpcs.has(l.cpcId)).map((l) => l.id));
      return allWorkloads(scenario, { ...r, sim })
        .filter((w) => Object.entries(sim.routing[w.id] ?? w.routing).some(([id, share]) => share > 0 && affectedLpars.has(id)))
        .map((w) => w.id);
    };
    for (const [uid, cpcs] of resolvedCpcs) resolvedAffects.set(uid, scopeOf(cpcs));
    // A running power cap re-resolves its scope every tick, and the hour keeps the union of the scopes seen in it:
    // work routed onto a capped CPC (or added) during the hour is attributed for that hour, while work moved off
    // it loses the cap from the next hour — remediation during the hour does not erase its trigger (PT-04;
    // SPEC §10). The last hour's union is kept when the cap ends.
    const hourStartTick = tick - (tick % TICKS_PER_HOUR);
    const affectsHour = new Map<string, number>();
    // Every running card's footprint reach follows the routing and address spaces the same way, with the hour keeping
    // the union of what it reached in it (RT-14). The world is built only on a tick with such a card.
    const resolvedReach = new Map<string, string[]>();
    const backlogged = (r.sim.hsmRecalls?.backlogIo ?? 0) > (sim.hsmRecalls?.backlogIo ?? 0);
    const recallReplay = backlogged ? [...events].reverse().find((e) => e.started && defs.get(e.defId)?.relief === 'HSM_RECALL') : undefined;
    let world: ReachWorld | undefined;
    for (const e of events) {
      const def = defs.get(e.defId);
      const reach = def?.reach;
      if ((!e.capacityCpcs && !reach) || (!cardRunning(e, tick) && e !== recallReplay)) continue;
      const sameHour = e.affectsHour === hourStartTick;
      if (e.capacityCpcs) resolvedAffects.set(e.uid, hourUnion(e.affects, sameHour, scopeOf(new Set(e.capacityCpcs))));
      if (reach) {
        world ??= { sim, workloads: effectiveWorkloads(scenario, sim), addressSpaces: effectiveAddressSpaces(scenario, sim) };
        let now = resolveReach(reach, world, reach === 'capacityCpcs' ? [...(resolvedCpcs.get(e.uid) ?? e.capacityCpcs ?? [])] : []);
        if (def.relief === 'CICS_STORAGE' && typeof reach === 'object' && 'regions' in reach) {
          now = cicsStorageReach(reach.regions, sim.last.lpars);
          const hits = new Set(sim.config.cics.filter((c) => now.includes(regionKey(c.name, c.lparId))).map((c) => c.lparId));
          const direct = world.workloads.filter((w) => def.affects.includes(w.id) &&
            Object.entries(sim.routing[w.id] ?? w.routing).some(([lparId, share]) => share > 0 && hits.has(lparId))).map((w) => w.id);
          resolvedAffects.set(e.uid, hourUnion(e.affects, sameHour, direct));
        } else if (def.relief === 'HSM_RECALL') {
          const stormIo = recallIncomingIops(sim);
          if (sim.hsmRecalls?.heldSinceTick != null || (e !== recallReplay && stormIo <= 0)) now = [];
          resolvedAffects.set(e.uid, hourUnion(e.affects, sameHour, now.length ? def.affects : []));
        }
        resolvedReach.set(e.uid, hourUnion(e.reach, sameHour, now).sort());
      }
      affectsHour.set(e.uid, hourStartTick);
    }
    events = events.map((e) => ({
      ...e,
      affects: resolvedAffects.get(e.uid) ?? e.affects,
      ...(resolvedReach.has(e.uid) ? { reach: resolvedReach.get(e.uid) } : {}),
      endCommands: resolvedEnd.get(e.uid) ?? e.endCommands,
      started: e.started || (!e.ended && e.startTick <= tick),
      ended: e.ended || (e.started && e.endTick !== null && e.endTick <= tick),
      ...(e === recallReplay && !cardRunning(e, tick) ? { footprintReplays: recordReplayTick(e.footprintReplays, tick) } : {}),
      ...(resolvedCulprits.has(e.uid) ? { culprits: resolvedCulprits.get(e.uid) } : {}),
      ...(resolvedCpcs.has(e.uid) ? { capacityCpcs: [...resolvedCpcs.get(e.uid)!], affectsHour: hourStartTick } : {}),
      ...(affectsHour.has(e.uid) ? { affectsHour: affectsHour.get(e.uid) } : {}),
    }));
    r = { ...r, sim, events, pendingCommands: [] };
    // A card that just reached its end tick is over for the live queries; settle its gateway source now rather than
    // one advance later, when its other end commands run.
    r = settleEndedGatewaySources(r);
    if (r.sim.hsmRecalls?.heldSinceTick != null) r = chargeHeldRecalls(r, tick);
    r = accumulateHour(r, hour ??= copyHourForAdvance(r));
    if ((tick + 1) % ALERTS.evalTicks === 0) {
      const before = r.alerts?.firing ?? [];
      if (toolOn(r, 'ALERTS') && toolOn(r, 'RMF_MON3')) r = alertingAgentDown(r) ? suspendAlerts(r) : evaluateAlerts(r, scenario);
      if (toolOn(r, 'AUTOMATION') && r.phase === 'LIVE') {
        const fired = (r.alerts?.firing ?? []).filter((id) => !before.includes(id));
        r = runAutomation(r, content, fired, requestChange);
      }
    }
    if (chartsActive(r)) {
      r = accumulateMon3(r);
      if ((tick + 1) % MON3_CHARTS.sampleTicks === 0) r = recordMon3(r, scenario);
    }
    if ((tick + 1) % TICKS_PER_HOUR === 0) {
      r = deliverInquiries(closeHour(r, scenario, content), scenario, content);
      hour = undefined;
    }
    if ((tick + 1) % TICKS_PER_DAY === 0) {
      r = endDay(r, scenario, content);
      // A chapter's review beat is due at the day boundary, when the run moves to REVIEW (§5.1 M6, §5.2 T6): the
      // clock has stopped, so it is entered here rather than at an hour boundary.
      if (rules && r.phase !== 'LIVE') {
        const review = dueBeat(r, rules, true);
        if (review !== null) {
          r = enterBeat(r, rules, review);
          break;
        }
      }
    }
    // Condition beats are checked where the game evaluates incidents, at the hour boundary (§11.3).
    if (rules && (tick + 1) % TICKS_PER_HOUR === 0) {
      r = progressTutor(r, rules);
      const cond = r.phase === 'LIVE' ? dueBeat(r, rules, true) : null;
      if (cond !== null) {
        r = enterBeat(r, rules, cond);
        break;
      }
    }
  }
  return rules ? progressTutor(r, rules) : r;
}

/** JES2 job log of a Db2 job that started on an image without Db2 (TSO DSN under IKJEFT01, Db2 13 Messages p.140). */
function logConnectFailures(r: RunState, sim: RunState['sim']): RunState {
  for (const j of sim.batch.jobs) {
    if (j.status !== 'ABENDED' || j.failCode !== DB2_CONNECT_FAIL) continue;
    // A restarted job can go ABENDED → QUEUED → ABENDED within one tick, so compare the failure tick rather than
    // the previous ABENDED set: each attempt gets its own line.
    if (j.failTick !== r.sim.tick) continue;
    r = logLine(r, `${j.def.name} on ${j.lparId}: ${DB2_CONNECT_FAIL} NOT OPERATIONAL, RETRY COUNT IS ZERO (no Db2 subsystem on ${j.lparId})`);
  }
  return r;
}

/** A missed batch window opens an incident for the night, so it can get an RCA like an online SLA miss. */
function batchMissIncident(r: RunState, scenario: Scenario, night: NightSummary, trustLost: number, content: GameContent): RunState {
  const hosts = (night.criticalHosts ?? []).map((j) => {
    const sc = classify(r.sim.wlm.definition, { subsystem: 'JES', TN: j.name, TC: j.jobClass, SY: j.lparId }).serviceClass;
    return { lparId: j.lparId, cpcId: r.sim.config.lpars.find((l) => l.id === j.lparId)?.cpcId ?? '', importance: importanceRank(r.sim.wlm.definition, `${sc}#1`) };
  });
  const nightStart = nightStartTick(r.day);
  const nightHour = r.nightHour ?? newHour(nightStart);
  const mechanism = batchMissMechanism(night, nightHour, hosts);
  const basis = mechanism === 'CPU_CAPACITY' || mechanism === 'CPU_PRIORITY' ? capacityBasis(nightHour, hosts) : null;
  // BATCH's footprint scope is the critical jobs' images (RT-14: BATCH is a workload like any other).
  const scope = { hosts };
  const trigger = batchMissTrigger(mechanism, r.events, nightHour, nightStart, scope, night);
  const subjects = incidentSubjects(r, scenario, BATCH_INCIDENT, r.day, night);
  const card = batchMissCard(mechanism, r.events, nightStart, scope);
  const ctx: TruthContext = {
    workloadId: BATCH_INCIDENT, mechanism, trigger, hour: nightHour, events: r.events, ...(card ? { card } : {}),
    // The night runs 18:00 to the day end: a card starting at 20:00 is a card for this incident, not one for 18:00.
    window: { startTick: nightStart, endTick: r.sim.tick },
    basis, hosts, servers: subjects.servers, lpars: r.sim.config.lpars, content, isNew: false,
  };
  const { accepted, notes, nearMiss } = acceptedAnswers(ctx);
  const truth: IncidentTruth = {
    mechanism, trigger, accepted,
    ...(Object.keys(notes).length > 0 ? { notes } : {}),
    ...(nearMiss ? { nearMiss } : {}),
    cause: truthCause(ctx),
  };
  const inc: Incident = {
    id: r.nextId,
    workloadId: BATCH_INCIDENT,
    day: r.day,
    startTick: nightStart,
    endTick: r.sim.tick,
    hours: 12,
    worstAttainmentPct: 0,
    truth,
    ...(basis ? { basis } : {}),
    subjects,
    rca: null,
    trustLost,
  };
  // One RCA per root cause (RT-15): the night groups with the day's incidents only when the same card reached it (§4.5).
  return logLine({ ...r, nextId: r.nextId + 1, incidents: addGroupedIncident(r.incidents, inc) }, `INCIDENT ${BATCH_INCIDENT}: critical batch missed its window`);
}

function endDay(run: RunState, scenario: Scenario, content: GameContent): RunState {
  let r = run;
  const day = r.day;
  const trustBefore = { ...r.trust };
  const trust = { ...r.trust };

  // SLA summary for the day from hourly incidents.
  const dayIncidents = r.incidents.filter((i) => i.day === day);
  const sla = allWorkloads(scenario, r)
    .filter((w) => w.sla.kind !== 'NONE')
    .map((w) => {
      const breach = dayIncidents.filter((i) => i.workloadId === w.id).reduce((a, i) => a + i.hours, 0);
      return {
        workloadId: w.id,
        target: w.sla.kind === 'PCT' ? `${w.sla.pct}% < ${(w.sla.rtSec * 1000).toFixed(0)}ms` : w.sla.kind === 'AVG' ? `avg < ${w.sla.rtSec}s` : '-',
        attainmentPct: 100 * (1 - breach / 24),
        breachHours: breach,
      };
    });
  for (const f of facetsOf(r)) {
    const owned = allWorkloads(scenario, r).filter((w) => facetOf(w) === f);
    if (owned.length > 0 && owned.every((w) => !dayIncidents.some((i) => i.workloadId === w.id))) trust[f] = clampTrust(trust[f]! + 1.5);
  }

  // Batch deadline (the night that ended at this 06:00).
  const night = r.sim.batch.nights.find((n) => n.day === day) ?? null;
  const missed = night ? night.missedDeadline || night.criticalEndSec === null || night.criticalEndSec > r.batchDeadlineSec : false;
  if (night && missed) {
    trust.Regulator = clampTrust(trust.Regulator! - 20);
    const hurt = r.batchMissFacet ?? 'Retail';
    if (hurt in trust) trust[hurt] = clampTrust(trust[hurt]! - 4);
    r = msg(r, 'Regulator', 'Batch deadline missed', inPrologue(r, content) ? 'Critical batch did not complete on time.' : 'Critical batch did not complete on time. A second consecutive miss will trigger a formal review.');
    r = batchMissIncident(r, scenario, night, (trustBefore.Regulator! - trust.Regulator!) + (hurt in trust ? trustBefore[hurt]! - trust[hurt]! : 0), content);
  } else if (night) {
    trust.Regulator = clampTrust(trust.Regulator! + 1);
    // A met night: cards already running at 18:00 are background for BATCH from now on (RT-14).
    const batchHosts = workScopeOf({ hosts: (night.criticalHosts ?? []).map((j) => j.lparId) });
    r = { ...r, events: markMet(r.events, [BATCH_INCIDENT], nightStartTick(r.day), () => batchHosts) };
  }
  // Regulator audit cards: SYSOTHER service on any LPAR today is a finding.
  const auditing = r.events.some((e) => cardInForce(e) && content.events.find((d) => d.id === e.defId)?.auditUnclassified);
  if (auditing) {
    const seen = Object.entries(sysotherByLpar(r.sim.rmf.intervals, day)).filter(([, v]) => v > AUDIT.minApplPct);
    if (seen.length > 0) {
      trust.Regulator = clampTrust(trust.Regulator! - AUDIT.findingTrust);
      const [lpar, pct] = seen.reduce((a, b) => (b[1] > a[1] ? b : a));
      r = msg(r, 'Regulator', 'Audit finding: unclassified work', `Audit finding: unclassified work in SYSOTHER on ${lpar} (${pct.toFixed(1)}% APPL).`);
    } else {
      trust.Regulator = clampTrust(trust.Regulator! + AUDIT.cleanDayTrust);
      r = msg(r, 'Regulator', 'Audit: no findings today', 'Audit: no findings today.');
    }
  }
  const consecutive = missed ? r.consecutiveBatchMisses + 1 : 0;
  if (r.capacityToday) r = { ...r, capacityDays: [...(r.capacityDays ?? []), { ...r.capacityToday, day, criticalEndSec: night?.criticalEndSec ?? null }], capacityToday: null };

  // Opex: temporary capacity charges today; monthly MLC bills as they arrive.
  const codToday = r.changes.filter((c) => c.status === 'APPLIED' && c.opexPerDay > 0 && c.revertDay !== null && c.revertDay > day).reduce((a, c) => a + c.opexPerDay, 0);
  let opexSpent = r.opexSpentThisMonth + codToday;
  let endReason: string | null = null;
  const budget = opexBudgetFor(r.opexBudgetMonthly, r.perks);
  const bills = r.sim.cost.bills;
  for (let b = r.billsSeen; b < bills.length; b++) {
    const total = bills[b]!.total + opexSpent;
    const over = total / budget - 1;
    if (over > 0) trust.Finance = clampTrust(trust.Finance! - Math.min(40, over * 100));
    else trust.Finance = clampTrust(trust.Finance! + 5);
    if (r.constraints.includes('CFO_MANDATE') && b > 0 && bills[b]!.total > 0.9 * bills[b - 1]!.total) {
      trust.Finance = clampTrust(trust.Finance! - 15);
      r = msg(r, 'CFO', 'Cost target missed', `MLC $${Math.round(bills[b]!.total).toLocaleString()} vs target $${Math.round(0.9 * bills[b - 1]!.total).toLocaleString()}.`);
    }
    r = msg(r, 'Finance', `Month ${b + 1} bill`, `MLC $${Math.round(bills[b]!.total).toLocaleString()} + temporary capacity $${Math.round(opexSpent).toLocaleString()} vs budget $${Math.round(budget).toLocaleString()}.`);
    if (over > 0.25) endReason = 'Opex overrun beyond 25%: the CFO has outsourced capacity planning.';
    opexSpent = 0;
  }

  const trustDelta = Object.fromEntries(facetsOf(r).map((f) => [f, trust[f]! - trustBefore[f]!])) as Record<Facet, number>;
  const slaScore = sla.reduce((a, s) => a + 10 * (s.attainmentPct / 100), 0);
  const rcaPoints = dayIncidents.filter((i) => i.rcaGroup === undefined).reduce((a, i) => a + (i.rca?.points ?? 0), 0);
  const dayScore = Math.round(slaScore + (night && !missed ? 15 : 0) + rcaPoints);
  const report: DayReport = {
    day,
    sla,
    batch: night,
    batchMissed: missed,
    trustDelta,
    score: dayScore,
    mlcEstimate: estimateMonth(r.sim.cost, scenario.products),
    events: r.events.filter((e) => e.started && e.startTick < r.sim.tick && e.startTick >= day * TICKS_PER_DAY).map((e) => e.name),
    piWorst: worstPiOfDay(r.sim.rmf.intervals, day),
    // PT-20 rule 6: the gateway modes and the HSM recall hold in force when the day closed, so a player reading the
    // report afterwards can see what was still shedding work or holding recalls.
    gateway: gatewayStatus(r, scenario),
    recalls: recallStatus(r),
  };

  const bonus = r.bonusHours.filter((b) => b.untilDay > day + 1);
  r = expireToolTrials(r, day, scenario);
  r = {
    ...r,
    trust,
    nightHour: null,
    consecutiveBatchMisses: consecutive,
    opexSpentThisMonth: opexSpent,
    billsSeen: bills.length,
    reports: [...r.reports, report],
    score: r.score + dayScore,
    fatigue: Math.max(0, r.fatigue - 8),
    bonusHours: bonus,
    hoursLeft: Math.max(0, r.baseHours + bonus.reduce((a, b) => a + b.hours, 0)),
  };

  r = tfpAtDayEnd(r, scenario);
  // The prologue can't be lost (§8.1): a silent trust floor, and no loss condition ends it.
  if (inPrologue(r, content)) {
    r = { ...r, trust: floorTrust(r.trust, content) };
    endReason = null;
  }
  const overall = overallTrust(r);
  if (!endReason && !inPrologue(r, content) && (overall <= 0 || facetsOf(r).some((f) => r.trust[f]! <= 0))) endReason = 'Trust collapsed: you have been reassigned to the printer fleet.';
  if (!endReason && !inPrologue(r, content) && consecutive >= 2) endReason = 'Two consecutive batch deadline misses: the regulator has opened a formal review.';
  if (endReason) return { ...r, phase: 'GAMEOVER', endReason };
  if (day >= r.maxDays - 1 && r.endlessFromDay === undefined)
    return {
      ...r,
      phase: 'VICTORY',
      endReason: inPrologue(r, content) ? (content.prologue?.end?.reason ?? 'The shadow week is over.') : 'Quarter closed. You kept the bank running.',
    };

  const hid = wlmHidSlides(r, scenario, dayIncidents, report.piWorst);
  const strained = strainedClasses(r, scenario, dayIncidents, worstPiOfDay(r.sim.rmf.intervals, day, STRAIN.minEnded), r.reports.at(-2)?.piWorst);
  for (const h of morningHints(hintLevelFor(difficultyOf(r.difficulty).hints, r.perks), dayIncidents, night ? { missed, criticalEndSec: night.criticalEndSec, deadlineSec: r.batchDeadlineSec } : null, hid, strained))
    r = msg(r, HINT_SENDER, 'A thought for this morning', h, day + 1);
  return openReview(r, content, day);
}

/**
 * VICTORY → REVIEW: keep playing past the quarter (endless mode). Growth keeps compounding and the deck keeps
 * drawing; a fresh quarter's capex arrives. The run ends only on a loss, and still counts as a victory.
 */
export function continueEndless(run: RunState, content: GameContent): RunState {
  // The shadow week hands over to Day 1; there is no endless prologue (design §5.5 F7: the new-run screen is next).
  if (run.phase !== 'VICTORY' || run.endlessFromDay !== undefined || run.tutor) return run;
  let r: RunState = {
    ...run,
    endlessFromDay: run.day,
    endReason: null,
    capexRemaining: run.capexRemaining + content.capexQuarter * difficultyOf(run.difficulty).capexMult,
  };
  r = msg(r, 'CIO', 'Another quarter', 'The board liked the last one. Same systems, more volume, and a new capital budget. Keep it running.', run.day + 1);
  return openReview(r, content, run.day);
}

function openReview(r: RunState, content: GameContent, day: number): RunState {
  const draft = ((rng: Rng) => {
    // The hoarder perk is the advisor tool for free: pointless once it is owned.
    const pool = DRAFT_OPTIONS.filter((d) => !r.perks.includes(d.id) && !(d.id === 'RC_HOARDER' && r.tools.includes('RC_ADVISOR')) && !(d.id === 'SQL_SPRINT' && r.projects?.some((p) => p.id === 'SQL_TUNING' && p.done)) && !(d.id === 'MENTOR' && (difficultyOf(r.difficulty).hints === 'CLEAR' || content.prologue !== undefined)) && !(d.id === 'TOOL_TRIAL' && !trialTool(r)));
    const out = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const p = rng.pickWeighted(pool, (d) => d.weight)!;
      pool.splice(pool.indexOf(p), 1);
      out.push({ id: p.id, title: p.title, description: p.description });
    }
    return out;
  })(streamRng(r.seed, 'draft', day));
  r = drawEvents({ ...r, phase: 'REVIEW', draft }, content, day + 1);
  return r;
}

/** REVIEW → BRIEFING of the next day. */
export function chooseDraft(run: RunState, content: GameContent, optionId: string | null): RunState {
  if (run.phase !== 'REVIEW') return run;
  let r: RunState = { ...run, draft: null };
  switch (optionId) {
    case 'CONTRACTOR':
      r = { ...r, bonusHours: [...r.bonusHours, { hours: 4, untilDay: r.day + 4 }], hoursLeft: r.hoursLeft + 4 };
      break;
    case 'CFO_BONUS':
      r = { ...r, capexRemaining: r.capexRemaining + 300_000 };
      break;
    case 'QUIET_DAY':
      r = { ...r, fatigue: Math.max(0, r.fatigue - 30) };
      break;
    case 'GOODWILL':
      r = { ...r, trust: mapTrust(r, (t) => t + 4) };
      break;
    case 'VENDOR_TRIAL':
      r = { ...r, insight: r.insight + 15 };
      break;
    case 'OVERTIME_PUSH':
      r = {
        ...r,
        bonusHours: [...r.bonusHours, { hours: DRAFT_TUNING.overtimeHours, untilDay: r.day + 2 }],
        hoursLeft: r.hoursLeft + DRAFT_TUNING.overtimeHours,
        fatigue: r.fatigue + DRAFT_TUNING.overtimeFatigue,
      };
      break;
    case 'NIGHT_DESK':
      // Lasts the run: a bonus that never expires (finite so the save stays plain JSON).
      r = { ...r, perks: [...r.perks, optionId], bonusHours: [...r.bonusHours, { hours: DRAFT_TUNING.nightDeskHours, untilDay: Number.MAX_SAFE_INTEGER }], hoursLeft: r.hoursLeft + DRAFT_TUNING.nightDeskHours };
      break;
    case 'BUDGET_SWAP':
      r = { ...r, perks: [...r.perks, optionId], capexRemaining: r.capexRemaining + DRAFT_TUNING.budgetSwapCapex };
      break;
    case 'TOOL_TRIAL': {
      const t = trialTool(r);
      if (t)
        r = {
          ...r,
          tools: [...r.tools, t.id],
          toolTrials: [...(r.toolTrials ?? []), { id: t.id, untilDay: r.day + 1 + DRAFT_TUNING.toolTrialDays }],
          log: [...r.log, `Analytics: ${t.name} on a free ${DRAFT_TUNING.toolTrialDays}-day trial`],
        };
      break;
    }
    case 'SQL_SPRINT':
      r = grantProjectHours(r, 'SQL_TUNING', DRAFT_TUNING.sqlSprintHours);
      break;
    case 'RC_HOARDER':
      r = { ...r, perks: [...r.perks, optionId], tools: r.tools.includes('RC_ADVISOR') ? r.tools : [...r.tools, 'RC_ADVISOR'], log: [...r.log, 'Analytics: Report class advisor installed (Report Class Hoarder)'] };
      break;
    case 'HMC_NINJA':
    case 'DB2_WHISPERER':
    case 'BELT_AND_BRACES':
    case 'VENDOR_FRIEND':
    case 'ZIIP_PROMO':
    case 'WLM_COURSE':
    case 'MENTOR':
    case 'WELL_CONNECTED':
    case 'FRIENDS_IN_FINANCE':
    case 'NIGHT_OWL':
      r = { ...r, perks: [...r.perks, optionId] };
      break;
    default:
      break;
  }
  r = { ...r, day: r.day + 1, phase: 'BRIEFING', reportsOpenedToday: [] };
  return storyFor(r, content, r.day);
}

export { overallTrust } from './run/shared';

export { drawEvents } from './run/events';

export type { ChangeRequest } from './run/changes';

export type { ChangeOutcome } from './run/changes';


export { previewContext } from './run/changes';

export { requestChange } from './run/changes';

export { dryRunRefusal } from './run/changes';

export { cancelChange } from './run/changes';
export { deactivateCod } from './run/changes';
export { codDeactivatable } from './run/changes';

export { failedPolicyToday, policyFailuresWithLaterToday } from './run/changes';

export { wlmHidSlides } from './run/diagnostics';

export { strainedClasses } from './run/diagnostics';

export { worstPiOfDay } from './run/diagnostics';

export { sysotherByLpar } from './run/diagnostics';

export { rcaLeadId } from './run/rca';

export { submitRca } from './run/rca';
