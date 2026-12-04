// Headless play interface for agents (PROGRESS M8.9): a run file plus commands, no hidden ground truth.
// The run file holds the serialised RunState (as the browser saves it), the pending WLM policy and the
// command log, so seed + log replays the same run.

import { PACKS, PROLOGUE_SCENARIOS, packOf } from '../src/content/packs';
import { currentStep, tutorNote, tutorText } from '../src/game/tutor/engine';
import type { DifficultyId } from '../src/content/difficulty';
import type { DayTrace } from '../src/game/dayTrace';
import { scenarioFor } from '../src/game/difficulty';
import { advance, newRun, type ChangeRequest } from '../src/game/run';
import { applyGameCommand } from '../src/game/commands';
import { advanceHours } from '../src/game/advance';
import type { Mechanism, ProblemSubject, RunState, Trigger } from '../src/game/types';
import { hasFeature, needsText, noteReportOpened, REPORT_FEATURE, SMF_FEATURE } from '../src/game/tools';
import { INSIGHT } from '../src/content/tools';
import { forkForWhatIf, summarizeWhatIf, whatIfContent } from '../src/game/whatif';
import { batchNight, cicsMonitoring, cicsStorageStats, db2Accounting, db2Blockers, db2Statistics, smf113, smfHourRefs } from '../src/game/smf';
import { financeView } from '../src/game/finance';
import { budgetDelta, BUDGET_MONTH_BOUNDARY_NOTE, R4HA_BILLING_NOTE } from '../src/game/budget';
import { monthElapsedFrac } from '../src/sim/cost/mlc';
import { msuPerCp } from '../src/sim/hw/cpc';
import { HARDWARE } from '../src/content/hardware-catalog';
import { MON3_HISTORY } from '../src/content/tools';

import { clockAt, formatClock, hhmm, pad2, tickOfClock } from '../src/sim/core/clock';
import { allWorkloads } from '../src/game/workloads';
import { migrateDayTrace, migrateRunState } from '../src/game/run/migrate';
import { SAVE_VERSION, assertSaveVersion, decodeRunFileText, encodeRunJson } from '../src/game/runFile';
import { idText } from '../src/game/ids';
import { inquiriesView } from '../src/game/inquiries';
import { projectsView } from '../src/game/projects';
import type { PinRequest } from '../src/game/evidence';
import { EVIDENCE_METRICS } from '../src/content/evidence';
import { HINT_SENDER } from '../src/content/hints';
import type { InquiryKind } from '../src/content/inquiries';
import type { WlmEdit } from '../src/game/wlmEdit';
import { plannedPolicy, policyEditSource } from '../src/game/policies';
import { buildView } from '../src/game/view';
import { problemsView } from '../src/game/problems';
import { operationsView } from '../src/game/operations';
import type { Operation } from '../src/sim/core/operations';
import { hourAttainment, MECHANISMS, TRIGGERS } from '../src/game/sla';
import { rcaGroupOf } from '../src/game/run/rca';
import { classify } from '../src/sim/wlm/classify';
import type { ClassificationRule, Qualifier, ServiceDefinition, SubsystemType, WorkAttributes } from '../src/sim/wlm/types';
import { goalText } from '../src/sim/wlm/goals';
import { renderReport, REPORT_KINDS, type ReportKind } from '../src/sim/measure/reports';
import { TICK_SEC } from '../src/sim/core/units';
import { applyCommand } from '../src/sim/core/commands';
import { entitlements, polarity } from '../src/sim/hw/prsm';
import { buildMon3, type Mon3Cpc, type Mon3CpcPhysical, type Mon3Row } from '../src/game/mon3';
import { emptyMon3PinHistory, mon3PinRange, mon3PinsAt, recordMon3Pins, type Mon3PinHistory } from '../src/game/mon3PinHistory';
import type { SmfKind } from '../src/worker/protocol';


export type PlayCommand =
  | { cmd: 'new'; seed: number; difficulty?: DifficultyId; scenario?: string }
  | { cmd: 'start' }
  | { cmd: 'tutor'; action?: 'ack' | 'hint' | 'note'; kind?: string; ref?: string }
  | { cmd: 'heatmap' | 'scrt' | 'batch-end' }
  | { cmd: 'bench'; work: WorkAttributes }
  | { cmd: 'advance'; hours: number }
  | { cmd: 'change'; req: ChangeRequest }
  | { cmd: 'plan-stage'; req: ChangeRequest }
  | { cmd: 'plan-discard' | 'plan-submit' }
  | { cmd: 'operation'; op: Operation }
  | { cmd: 'reply'; eventUid: string }
  /** Withdraw a planned change (ids in status); capex back, hours back on the day they were spent. */
  | { cmd: 'cancel'; changeId: number }
  /** End an active On/Off CoD lease at 06:00 tomorrow. */
  | { cmd: 'cod-deactivate'; changeId: number }
  | { cmd: 'draft'; optionId: string | null }
  | { cmd: 'rca'; incidentId: number; mechanism: Mechanism; trigger: Trigger; evidenceIds?: number[] }
  | { cmd: 'problem-open'; subject: ProblemSubject; fromTick: number; toTick: number }
  | { cmd: 'problem-file'; recordId: number; mechanism: Mechanism; trigger: Trigger; evidenceIds?: number[] }
  | { cmd: 'ask'; topic: InquiryKind; workloadId?: string | null }
  | { cmd: 'project'; id: string; hours: number }
  | { cmd: 'restart'; name: string }
  /** intervalId (WLMGL, CPC, CF, DASD): the stable interval id the CLI shows; it replaces req.index. */
  /** at (MON3, CPC without an interval): a past time as `clockText` prints it (`D2 10:40`); it sets req.tick. */
  | { cmd: 'pin'; req: PinRequest; intervalId?: number; at?: string }
  | { cmd: 'unpin'; id: number }
  | { cmd: 'wlm'; edit: WlmEdit }
  | { cmd: 'activate' }
  /** Activate a saved policy by name (ordinary activation; emergency when the day is live). */
  | { cmd: 'policy-activate'; name: string }
  /** Load a saved policy into the pending editor without installing it. */
  | { cmd: 'policy-load'; name: string }
  | { cmd: 'discard' }
  | { cmd: 'buy'; toolId: string }
  | { cmd: 'tfp'; accept: boolean }
  /** index is the array position (older logs); id is the stable interval id the CLI shows. */
  | { cmd: 'report'; kind: ReportKind; index?: number; id?: number; scKey?: string; system?: string }
  /** hour: a key from the hour list, `current`, `D8 12` / `8:12` (played day 8, 12:00) or a bare hour (`12`, newest). */
  | { cmd: 'smf'; kind: SmfKind; hour?: string; json?: boolean }
  | { cmd: 'rcadvice'; workloadId?: string | null }
  /** The agent's reasoning, logged in the run file (spectator banner); changes nothing in the run. */
  | { cmd: 'note'; text: string }
  /** Run the what-if (tool WHAT_IF, in the briefing): today with and without the proposal, then the comparison. */
  | { cmd: 'whatif'; label: string };

export interface PlayFile {
  /** `SAVE_VERSION` (src/game/runFile.ts): a play file of another version is refused at load. */
  version: typeof SAVE_VERSION;
  run: RunState;
  pendingPolicy: ServiceDefinition | null;
  /** The CLI change basket is saved separately from planned changes. */
  changeDraft?: { day: number; req: ChangeRequest };
  log: PlayCommand[];
  /** Monitor III history for pins (play.ts keeps it in a file beside the run file, not in it). */
  mon3?: Mon3PinHistory;
  /** A browser save only (PT-17): its live day's 06:00 start state and the actions the browser took during it,
   *  so `inspect … wlm --at` can replay to any time in that day. A play-CLI file replays from seed + log instead. */
  dayTrace?: DayTrace;
}

export interface PlayResult {
  file: PlayFile;
  ok: boolean;
  text: string;
}

const sc = (run: RunState) => scenarioFor(packOf(run.scenarioId).scenario, run.difficulty);

/** The view's key for an abended job. One definition, so the CLI's before/after comparison cannot drift from the
 *  helper that builds the replays' set. */
export const abendedKey = (a: { day: number; name: string }): string => `${a.day}:${a.name}`;

/** Jobs abended at this moment, as the view reports them. The CLI's advance stop rule and the inspect replays share
 *  this, so a change to the view's list cannot desynchronise a replay from the CLI. */
export const abendedJobs = (run: RunState) => buildView(run, sc(run)).batch.abended;
export const abendedSet = (run: RunState): Set<string> => new Set(abendedJobs(run).map(abendedKey));

/** Real RMF report names an agent may reach for. */
const REPORT_ALIASES: Record<string, ReportKind> = { WLMGL: 'WLM_SUMMARY', WORKLOAD: 'WLM_SUMMARY', CPU: 'CPU_ACTIVITY', CFACT: 'CF', CF_ACTIVITY: 'CF', DEVICE: 'DASD' };


export const encodePlayFile = (f: PlayFile): string => encodeRunJson(f);
export const decodePlayFile = (text: string): PlayFile => {
  const f = decodeRunFileText<PlayFile>(text);
  assertSaveVersion(f);
  return { ...f, run: migrateRunState(f.run), ...(f.dayTrace ? { dayTrace: migrateDayTrace(f.dayTrace)! } : {}) };
};

/** Load a play file as the CLI does: the current save version, decoded and checked. */
export const openPlayFile = (text: string): PlayFile => decodePlayFile(text);

export function newPlayFile(seed: number, difficulty: DifficultyId = 'NORMAL', scenario = 'midwest'): PlayFile {
  const pack = packOf(scenario);
  return { version: SAVE_VERSION, run: newRun(pack.scenario, pack.game, seed, difficulty), pendingPolicy: null, log: [{ cmd: 'new', seed, difficulty, ...(scenario !== 'midwest' ? { scenario } : {}) }] };
}

export function applyPlayCommand(file: PlayFile, c: PlayCommand): PlayResult {
  const out = apply(file, c);
  // An emergency change can fail after spending resources and recording the attempt.
  if (out.file === file) return out;
  if (!out.ok && out.file.run === file.run) return { ...out, file };
  const next = { ...out.file, log: [...file.log, c] };
  if (next.changeDraft && next.changeDraft.day !== next.run.day) delete next.changeDraft;
  return { ...out, file: next };
}

/** A logged failed change is replayable; an unchanged refusal was never logged. */
export function replayPlayCommand(file: PlayFile, c: PlayCommand): PlayFile {
  const out = applyPlayCommand(file, c);
  if (out.file === file) throw new Error(`replay failed at ${JSON.stringify(c)}: ${out.text}`);
  return out.file;
}

/** The `json` verb also accepts PlayCommands, so check the shape before handing it to the game. */
function validOperation(op: Operation): boolean {
  const id = (value: string) => typeof value === 'string' && value.length > 0;
  const day = (value: number) => Number.isSafeInteger(value) && value >= 0;
  switch (op?.kind) {
    case 'CANCEL_JOB': return day(op.day) && id(op.jobname) && id(op.lparId);
    case 'CANCEL_ADDRESS_SPACE': return id(op.jobname) && id(op.lparId);
    case 'CANCEL_SESSION': {
      const t = op.target;
      return (t?.kind === 'TSO_USER' || t?.kind === 'DDF_THREAD') && day(t.day) && id(t.id) && id(t.workloadId) && id(t.lparId);
    }
    case 'TERM_UTILITY': return day(op.day) && id(op.id) && id(op.member);
    case 'RECYCLE_CICS': return Array.isArray(op.targets) && op.targets.every((r) => r && id(r.name) && id(r.lparId));
    case 'SET_GATEWAY': return id(op.workloadId) && (op.mode === null || op.mode === 'LIMIT' || op.mode === 'BACKOFF' || op.mode === 'BLOCK');
    case 'HOLD_HSM_RECALL': return typeof op.held === 'boolean';
    default: return false;
  }
}

function validDraft(req: ChangeRequest): boolean {
  if (!req || typeof req.label !== 'string') return false;
  if (req.hardwareId !== undefined && typeof req.hardwareId !== 'string') return false;
  if (req.cpcId !== undefined && typeof req.cpcId !== 'string') return false;
  if (req.commands !== undefined) {
    if (!Array.isArray(req.commands)) return false;
    for (const cmd of req.commands) {
      if (typeof cmd?.kind !== 'string') return false;
      if (cmd.kind === 'SET_WEIGHT' && !Number.isFinite(cmd.weight)) return false;
      if (cmd.kind === 'SET_LOGICAL' && !Number.isInteger(cmd.logical)) return false;
    }
  }
  return !!req.hardwareId || !!req.commands?.length;
}

function draftRequest(file: PlayFile): ChangeRequest | undefined {
  return file.changeDraft?.day === file.run.day ? file.changeDraft.req : undefined;
}

/** The same weight-based HMC estimate as the browser, before and after the staged CP edits. */
function describeDraft(run: RunState, req: ChangeRequest): { text: string; devtWeightChanged: boolean } {
  const text = `Change basket: ${req.label}\n${JSON.stringify({ cmd: 'change', req })}`;
  let projected = run.sim;
  const touched = new Set<string>();
  for (const cmd of req.hardwareId ? [] : req.commands ?? []) {
    if ((cmd.kind !== 'SET_WEIGHT' && cmd.kind !== 'SET_LOGICAL') || cmd.pool !== 'CP') continue;
    const result = applyCommand(projected, cmd);
    if (!result.ok) return { text: `${text}\nPolarity preview unavailable: ${result.message}.`, devtWeightChanged: false };
    projected = result.state;
    touched.add(cmd.lparId);
  }
  const lines: string[] = [];
  let devtWeightChanged = false;
  for (const cpc of run.sim.config.cpcs) {
    const lpars = run.sim.config.lpars.filter((lpar) => lpar.cpcId === cpc.id && lpar.kind === 'ZOS');
    if (!lpars.some((lpar) => touched.has(lpar.id))) continue;
    const claims = (config: RunState['sim']['config']) => lpars.map(({ id }) => {
      const cp = config.lpars.find((lpar) => lpar.id === id)?.pools.find((pool) => pool.pool === 'CP');
      return { weight: cp?.weight ?? 0, logical: cp?.logical ?? 0, demandEngines: 0, capEngines: Infinity };
    });
    const before = claims(run.sim.config);
    const after = claims(projected.config);
    const beforeCps = entitlements(before, cpc.engines.CP);
    const afterCps = entitlements(after, cpc.engines.CP);
    const reading = (cp: number, logical: number) => {
      const { vh, vm, vl } = polarity(cp, logical);
      return `${cp.toFixed(2)} entitled CPs (${vh}VH ${vm}VM ${vl}VL)`;
    };
    lines.push(`${cpc.id} CP entitlement and polarity preview (before → after)`);
    for (const [i, { id }] of lpars.entries()) {
      lines.push(`  ${id}: ${reading(beforeCps[i]!, before[i]!.logical)} → ${reading(afterCps[i]!, after[i]!.logical)}`);
      if (id === 'DEVT' && before[i]!.weight !== after[i]!.weight) devtWeightChanged = true;
    }
  }
  return { text: [text, ...lines].join('\n'), devtWeightChanged };
}

export function planText(file: PlayFile): string {
  const req = draftRequest(file);
  return req ? describeDraft(file.run, req).text : 'Change basket is empty.';
}

const tutorViewCommands = { heat: 'heatmap', bench: 'bench', scrt: 'scrt', 'batch-end': 'batch-end' } as const;
type TutorViewNote = keyof typeof tutorViewCommands;
const classifySubsystems: readonly SubsystemType[] = ['STC', 'JES', 'CICS', 'DDF', 'TSO', 'MQ', 'OMVS'];
const classifyQualifiers: readonly Qualifier[] = ['TN', 'UI', 'TC', 'PK', 'CI', 'SY'];

function validBenchWork(work: WorkAttributes): boolean {
  return work != null && classifySubsystems.includes(work.subsystem)
    && Object.entries(work).every(([key, value]) => key === 'subsystem'
      || (classifyQualifiers.includes(key as Qualifier) && typeof value === 'string' && value.trim() !== ''));
}

function apply(file: PlayFile, c: PlayCommand): PlayResult {
  // `json` hands any parsed value through, including null and non-objects: refuse them before reading `c.cmd`.
  if (c === null || typeof c !== 'object' || Array.isArray(c)) return { file, ok: false, text: `Expected a command object, got ${JSON.stringify(c)}` };
  // A browser save's day trace describes what the browser did during its live day; once this CLI mutates the
  // file, the trace no longer describes that day, so drop it rather than replay a day the browser did not play.
  const original = file;
  if (file.dayTrace && file.log[0]?.cmd !== 'new') file = { ...file, dayTrace: undefined };
  if (c.cmd === 'new' && c.scenario && !PACKS[c.scenario] && !PROLOGUE_SCENARIOS[c.scenario]) return { file, ok: false, text: `Unknown scenario ${c.scenario}; one of ${[...Object.keys(PACKS), ...Object.keys(PROLOGUE_SCENARIOS)].join(' ')}` };
  if (c.cmd === 'new') return { file: newPlayFile(c.seed, c.difficulty, c.scenario), ok: true, text: `New run, seed ${c.seed}${c.scenario ? `, ${packOf(c.scenario).name}` : ''}` };
  const run = file.run;
  const content = packOf(run.scenarioId).game;
  const done = (r: RunState, text: string, ok = true, pendingPolicy = file.pendingPolicy): PlayResult => ({ file: { ...file, run: r, pendingPolicy }, ok, text });
  const fail = (text: string): PlayResult => ({ file, ok: false, text });
  const view = (kind: TutorViewNote, text: string, ready = true): PlayResult => {
    const rules = content.prologue;
    const step = rules && currentStep(run, rules)?.step;
    if (rules && ready && step?.done.id === 'noted' && step.done.args?.kind === kind && step.done.args?.ref === step.id) {
      return done(tutorNote(run, rules, kind, step.id), text);
    }
    return { file: original, ok: true, text };
  };
  switch (c.cmd) {
    case 'start': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'START' }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'tutor': {
      const rules = content.prologue;
      if (!rules || !run.tutor) return fail('Not a prologue run (new <seed> normal midwest-prologue).');
      if (!c.action) return done(run, tutorText(run, rules));
      if (c.action === 'note' && c.kind && Object.hasOwn(tutorViewCommands, c.kind)) {
        return fail(`Use ${tutorViewCommands[c.kind as TutorViewNote]} to read that view.`);
      }
      const cmd = c.action === 'ack' ? { kind: 'TUTOR_ACK' as const } : c.action === 'hint' ? { kind: 'TUTOR_HINT' as const } : { kind: 'TUTOR_NOTE' as const, noteKind: c.kind ?? '', ref: c.ref ?? '' };
      const o = applyGameCommand(run, file.pendingPolicy, cmd, content, sc(run));
      return o.ok ? done(o.run, `${o.message}\n${tutorText(o.run, rules)}`, true, o.pending) : fail(o.message);
    }
    case 'heatmap': {
      const rows = buildView(run, sc(run)).piHeat;
      return view('heat', [
        'WLM performance index (sysplex, live WLM samples)',
        table(rows.map((r) => ({ period: r.scKey, goal: r.goal, importance: r.importance ?? 'disc', PI: r.pi?.toFixed(2) ?? '—' }))),
      ].join('\n'), rows.some((r) => r.pi !== null));
    }
    case 'bench': {
      if (!validBenchWork(c.work)) return fail('Use bench <STC|JES|CICS|DDF|TSO|MQ|OMVS> [TN=value UI=value TC=value PK=value CI=value SY=value].');
      const work = { ...c.work };
      for (const key of classifyQualifiers) if (work[key]) work[key] = work[key].trim().toUpperCase();
      const def = file.pendingPolicy ?? policyEditSource(run);
      const result = classify(def, work);
      const pending = file.pendingPolicy !== null || def !== run.sim.wlm.definition;
      return view('bench', [
        `WLM classification [${pending ? 'pending' : 'active'} policy] · ${def.policyName}`,
        [work.subsystem, ...classifyQualifiers.flatMap((q) => work[q] ? [`${q}=${work[q]}`] : [])].join(' '),
        `Service class ${result.serviceClass}${result.reportClass ? ` · report class ${result.reportClass}` : ''}`,
        `Rule path: ${result.path.join(' › ')}`,
      ].join('\n'));
    }
    case 'scrt': {
      const f = financeView(run, sc(run));
      const bill = f.bills.at(-1);
      return view('scrt', bill?.scrt ?? f.scrt, bill !== undefined);
    }
    case 'batch-end': {
      const { batch, config } = buildView(run, sc(run));
      const slack = batch.slackSec === null ? 'unavailable' : `${(batch.slackSec / 60).toFixed(1)} min`;
      return view('batch-end', [
        `Projected critical end: ${batch.projectedCriticalEnd ?? 'unavailable'}`,
        `Deadline: ${batch.deadline} · Slack: ${slack}`,
        ...batch.abended.map((j) => `ABEND ${j.name}${j.lparId ? ` on ${j.lparId}` : ''}${j.failCode ? ` (${j.failCode})` : ''}`),
        'Job class initiators',
        table(config.jobClasses.map((j) => ({ class: j.jobClass, mode: j.mode, initiators: Object.entries(j.initiators).map(([system, n]) => `${system} ${n}`).join(' · ') }))),
      ].join('\n'));
    }
    case 'whatif': {
      if (!hasFeature(run, 'WHAT_IF')) return fail(needsText('WHAT_IF', 'The what-if'));
      if (run.phase !== 'BRIEFING') return fail('What-if runs during the briefing');
      if (run.hoursLeft < INSIGHT.whatIfHours) return fail(`A what-if needs ${INSIGHT.whatIfHours}h`);
      const forkContent = whatIfContent(content);
      const runForks = (r: RunState) => {
        let base = forkForWhatIf(r, content, []);
        let prop = forkForWhatIf(r, content, []);
        // The worker's chunked advance: a beat stops the clock for one call and the next call continues, so the loop
        // runs on the phase, not on the tick (measured: 26 chunks to the review at F1).
        for (let guard = 0; guard < 400 && (base.phase === 'LIVE' || prop.phase === 'LIVE'); guard++) {
          base = advance(base, sc(run), forkContent, INSIGHT.whatIfChunkTicks);
          prop = advance(prop, sc(run), forkContent, INSIGHT.whatIfChunkTicks);
        }
        return { base: summarizeWhatIf(base), prop: summarizeWhatIf(prop) };
      };
      const { base, prop } = runForks(run);
      let r: RunState = { ...run, hoursLeft: run.hoursLeft - INSIGHT.whatIfHours, insight: run.insight + INSIGHT.perWhatIf };
      // The prologue's F1 waits for the run, not the click (design §5.5): record it, then show the comparison.
      if (content.prologue) r = tutorNote(r, content.prologue, 'whatif', c.label);
      const line = (s: typeof base) =>
        `SLA hours missed ${s.breachHours}; incidents ${s.incidents}; batch ${s.batchMissed ? 'MISSED' : 'made it'}${s.criticalEndSec === null ? '' : ` (critical end ${Math.floor(s.criticalEndSec / 3600)}:${pad2(Math.floor((s.criticalEndSec % 3600) / 60))})`}; R4HA peak ${s.peakR4haSum.toFixed(0)} MSU; CPC busy ${s.peakCpcBusyPct.toFixed(0)}%; MLC ${usd(s.mlcEstimate)}`;
      return done(r, `What-if "${c.label}" (today as planned, then with no extra changes)\n  as planned: ${line(base)}\n  proposed:   ${line(prop)}`);
    }
    case 'note':
      return c.text.trim() ? done(run, 'Noted.') : fail('Empty note');
    case 'advance': {
      if (run.phase !== 'LIVE') return fail(`Nothing to advance in phase ${run.phase}; use start.`);
      const hours = Math.max(1, Math.min(24, Math.floor(c.hours)));
      let mon3 = file.mon3;
      const before = abendedSet(run);
      let fresh: string[] = [];
      // One MINTIME hook records a Monitor III range, as the browser's worker does; the other stops
      // at the hour a job abends, as an operator would be paged.
      const r = advanceHours(run, content, hours, {
        onMintime: hasFeature(run, 'MON3') ? (x) => {
          mon3 = recordMon3Pins(mon3 ?? emptyMon3PinHistory(), x.sim.tick, buildMon3(x, sc(x)));
        } : undefined,
        stopWhen: (x) => {
          fresh = abendedJobs(x).filter((a) => !before.has(abendedKey(a))).map((a) => a.name);
          return fresh.length > 0;
        },
      });
      const mail = r.inbox.slice(run.inbox.length).map((m) => `\n  mail: ${m.from}: ${m.subject}`).join('');
      const beat = r.tutor && r.tutor.beat !== run.tutor?.beat && content.prologue ? tutorText(r, content.prologue) : null;
      const page = fresh.length ? `\nSTOPPED: ${fresh.join(' ')} ABENDED. restart ${fresh[0]} (0.5h) or let it miss the window.` : '';
      let status = `Day over: ${r.phase}.`;
      if (r.phase === 'LIVE') {
        const clock = formatClock(r.sim.tick);
        status = beat && r.sim.tick === run.sim.tick
          ? `Stopped at a beat: ${clock} (clock unchanged).`
          : `Advanced to ${clock}.`;
      }
      const d = done(r, `${status}${mail}${page}${beat ? `\nBEAT: ${beat}` : ''}`);
      return mon3 ? { ...d, file: { ...d.file, mon3 } } : d;
    }
    case 'plan-stage': {
      if (!validDraft(c.req)) return fail('Invalid change draft. Check the label, commands or hardware item, and numeric fields.');
      const preview = describeDraft(run, c.req);
      const rules = content.prologue;
      const next = rules && preview.devtWeightChanged && currentStep(run, rules)?.step?.id === 'W2.polarity'
        ? tutorNote(run, rules, 'polarity', 'DEVT') : run;
      const staged = done(next, preview.text);
      return { ...staged, file: { ...staged.file, changeDraft: { day: run.day, req: c.req } } };
    }
    case 'plan-discard': {
      if (!draftRequest(file)) return fail('Change basket is empty.');
      const discarded = done(run, 'Change basket discarded.');
      delete discarded.file.changeDraft;
      return discarded;
    }
    case 'change':
    case 'plan-submit': {
      const req = c.cmd === 'change' ? c.req : draftRequest(file);
      if (!req) return fail('Change basket is empty.');
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'CHANGE', req }, content, sc(run));
      const result = done(o.run, o.message, o.ok, o.pending);
      if (c.cmd === 'plan-submit' && o.ok) delete result.file.changeDraft;
      return result;
    }
    case 'operation': {
      if (!validOperation(c.op)) return fail('Invalid operation. See the operator verbs in the play usage.');
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'OPERATION', op: c.op }, content, sc(run));
      return o.ok ? done(o.run, o.message, true, o.pending) : fail(o.message);
    }
    case 'reply': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'EVENT_REPLY', eventUid: c.eventUid }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'restart': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'RESTART', name: c.name }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'cod-deactivate': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'COD_DEACTIVATE', changeId: c.changeId }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'cancel': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'CANCEL', changeId: c.changeId }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'draft': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'DRAFT', optionId: c.optionId }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'rca': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'RCA', incidentId: c.incidentId, mechanism: c.mechanism, trigger: c.trigger, evidenceIds: c.evidenceIds }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'problem-open': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'OPEN_PROBLEM', subject: c.subject, fromTick: c.fromTick, toTick: c.toTick }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'problem-file': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'FILE_PROBLEM', recordId: c.recordId, mechanism: c.mechanism, trigger: c.trigger, evidenceIds: c.evidenceIds }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'ask': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'ASK', topic: c.topic, workloadId: c.workloadId ?? null }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'project': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'PROJECT', id: c.id, hours: c.hours }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'pin': {
      let req = c.req;
      // Whether the command named an interval at all: the CLI's id, or a position in a `json` command's PinRequest.
      const namedInterval = c.intervalId !== undefined || ((req.source === 'CF' || req.source === 'DASD') && req.index !== undefined);
      // Same gate as the view the browser pins from.
      const feature = req.source === 'CICS_STORAGE' && req.metric === 'QR_BUSY' ? SMF_FEATURE.CICS
        : req.source === 'DB2' || req.source === 'DB2_STATS' || req.source === 'DB2_BLOCKERS' || req.source === 'CICS' || req.source === 'BATCH' ? SMF_FEATURE[req.source] : undefined;
      if (feature && !hasFeature(run, feature)) return fail(needsText(feature, `A ${req.source} pin`));
      const shown = buildView(run, sc(run));
      // An interval pin names the interval by its stable id, as `report` shows it. Resolve that once for every source
      // whose rows come from an RMF interval (PT-48: CF and DASD used to read the id as an array position).
      if (c.intervalId !== undefined && (req.source === 'WLMGL' || req.source === 'CPC' || req.source === 'CF' || req.source === 'DASD')) {
        const index = intervalIndex(run, c.intervalId);
        if (!shown.reports.some((x) => x.index === index)) return fail(`No RMF interval ${c.intervalId}; ${intervalList(run)}`);
        req = { ...req, index };
      }
      if (req.source === 'WLMGL') {
        const index = req.index;
        const iv = shown.reports.some((x) => x.index === index) ? run.sim.rmf.intervals[index] : undefined;
        if (!iv) return fail(`No RMF interval ${index}; ${intervalList(run)}`);
        const w = { ...req, index, scKey: resolveKey(req.scKey, iv.wlm.map((x) => x.scKey)) };
        if (!iv.wlm.some((x) => x.lparId === w.system && x.scKey === w.scKey)) return fail(`No WLMGL row ${w.system} ${w.scKey} in interval ${intervalId(iv)}; ${rowKeys(iv, w.system)}`);
        req = w;
      }
      if (req.source === 'DB2' || req.source === 'DB2_STATS' || req.source === 'CICS' || req.source === 'CICS_STORAGE') {
        const hour = smfHourKey(run, req.hour);
        if (hour === null) return fail(`No SMF hour ${req.hour}; hours as \`smf ${req.source === 'CICS_STORAGE' ? 'CICS' : req.source}\` lists them (\`10\` = newest 10:00, \`D3 10\` = day 3)`);
        req = { ...req, hour };
      }
      if (c.at !== undefined) {
        if (req.source !== 'MON3' && req.source !== 'PROCU' && !(req.source === 'CPC' && req.index === undefined)) return fail('--at takes a Monitor III time (pin MON3, pin PROCU, or pin CPC without an interval id)');
        const tick = tickOfClock(c.at);
        if (tick === null) return fail(`No time ${c.at}; write it as clockText does, e.g. D2 10:40 (D1 = first played day, 06:00 to 06:00)`);
        if (tick > run.sim.tick) return fail(`${c.at} is in the future; it is ${clockText(run.sim.tick)}`);
        const at = file.mon3 ? mon3PinsAt(file.mon3, tick) : null;
        if (!at) return fail(`No Monitor III history at ${c.at}; ${mon3RangeText(file)}`);
        req = { ...req, tick };
      }
      const history = (t: number) => (file.mon3 ? mon3PinsAt(file.mon3, t) : null);
      if (req.source === 'MON3') {
        const keys = (req.tick !== undefined ? history(req.tick)?.view.rows : shown.mon3?.rows)?.map((x) => x.scKey) ?? [];
        req = { ...req, scKey: resolveKey(req.scKey, keys) };
      }
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'PIN', req }, content, sc(run), { mon3History: history });
      // Without an interval id a CF or DASD pin reads the buffer's latest interval, which need not be the incident's.
      if (o.ok && (req.source === 'CF' || req.source === 'DASD') && !namedInterval)
        return done(o.run, `${o.message} (no interval id given: this is the latest RMF interval, not the incident's)`);
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'unpin': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'UNPIN', id: c.id }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'wlm': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'WLM_EDIT', edit: c.edit }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'activate': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'ACTIVATE' }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'policy-load': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'POLICY_LOAD', name: c.name }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'policy-activate': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'POLICY_ACTIVATE', name: c.name }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'discard': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'DISCARD' }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'buy': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'BUY', toolId: c.toolId }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'tfp': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'TFP', accept: c.accept }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'report': {
      const kind = REPORT_ALIASES[c.kind.toUpperCase()] ?? (c.kind.toUpperCase() as ReportKind);
      if (!REPORT_KINDS.includes(kind)) return fail(`Report kinds: ${REPORT_KINDS.join(' ')} (WLMGL = WLM_SUMMARY)`);
      const ivs = run.sim.rmf.intervals;
      const visible = buildView(run, sc(run)).reports;
      const index = c.id !== undefined ? intervalIndex(run, c.id) : c.index ?? visible.at(-1)?.index ?? -1;
      const iv = visible.some((x) => x.index === index) ? ivs[index] : undefined;
      if (!iv) return fail(visible.length ? `No RMF interval ${c.id ?? c.index}; ${intervalList(run)}` : 'No RMF intervals yet: without Monitor III, the Postprocessor shows intervals that ended before the day started.');
      const id = intervalId(iv);
      const need = REPORT_FEATURE[kind];
      if (need && !hasFeature(run, need)) return fail(needsText(need, 'This report'));
      const rcs = [...new Set((iv.wlmRc ?? []).map((r) => r.scKey))].sort();
      const rcLine = rcs.length
        ? `\nReport classes in this interval: ${rcs.join(' ')} (report WLM_DETAIL ${id} <name>)`
        : '\nNo report classes defined: workloads that share a service class are not shown separately. Add report classes with rcadvice (RC_ADVISOR tool) or a wlm SET_RULE_TARGET edit.';
      const scKey = c.scKey === undefined ? undefined : resolveKey(c.scKey, [...iv.wlm, ...(iv.wlmRc ?? [])].map((x) => x.scKey));
      if (kind === 'WLM_DETAIL' && scKey && !iv.wlm.some((x) => x.scKey === scKey) && !(iv.wlmRc ?? []).some((x) => x.scKey === scKey)) return fail(`No WLM_DETAIL row ${scKey} in interval ${id}; service class periods: ${[...new Set(iv.wlm.map((x) => x.scKey))].sort().join(' ')}`);
      const head = `RMF interval ${id} (${intervalLabel(iv)})\n`;
      const text = head + renderReport(iv, kind, scKey, c.system) + (kind === 'WLM_SUMMARY' || kind === 'WLM_DETAIL' ? rcLine : '');
      return done(noteReportOpened(run, `${kind}:${index}`), text);
    }
    case 'rcadvice': {
      const o = applyGameCommand(run, file.pendingPolicy, { kind: 'RC_ADVICE', workloadId: c.workloadId || null }, content, sc(run));
      return done(o.run, o.message, o.ok, o.pending);
    }
    case 'smf': {
      const need = SMF_FEATURE[c.kind];
      if (!need) return fail(`SMF kinds: ${Object.keys(SMF_FEATURE).join(' ')}`);
      if (!hasFeature(run, need)) return fail(needsText(need, 'This SMF view'));
      if (c.kind === 'DB2_BLOCKERS') {
        const view = db2Blockers(run, sc(run));
        if (c.json) return done(run, JSON.stringify(view));
        const lines: string[] = [];
        if (view.drain) {
          const d = view.drain;
          lines.push(`${d.name} ${d.member} ${d.object} · ${d.phase === 'WAITING' ? 'waiting for claim release' : 'drained'} · ${d.pendingReaders.toFixed(1)} readers waiting for a drain lock`);
        }
        for (const r of view.rows) lines.push(`${r.member} / ${r.lparId} · ${r.workloadId} (${r.serviceClass}) · ${r.object} · ${r.type} · mean age ${r.ageSec.toFixed(1)} s · CPU shortfall ${r.cpuDelayPct.toFixed(1)}% · CAP ${r.capPct.toFixed(1)}%`);
        return done(run, lines.join('\n') || 'No current tracked locks or claims');
      }
      const hourly = c.kind === 'DB2' || c.kind === 'CICS' || c.kind === 'DB2_STATS';
      const hours = smfHourRefs(run);
      const hour = hourly ? smfHourKey(run, c.hour) : undefined;
      const list = `hours (smf ${c.kind} <hour>; \`12\` = newest 12:00, \`D8 12\` = day 8): ${hours.slice(0, 8).map((h) => h.label).join(', ') || 'none yet'}${hours.length > 8 ? `, … (${hours.length} hours, oldest ${hours.at(-1)!.label})` : ''}`;
      if (hourly && c.hour !== undefined && hour === null) return fail(`No SMF hour ${c.hour}; ${list}`);
      const rows =
        c.kind === 'DB2' ? (hour ? db2Accounting(run, sc(run), hour) : [])
        : c.kind === 'CICS' ? (hour ? cicsMonitoring(run, sc(run), hour) : [])
        : c.kind === 'DB2_STATS' ? (hour ? db2Statistics(run, sc(run), hour) : [])
        : c.kind === 'BATCH' ? batchNight(run)
        : smf113(run);
      const label = hours.find((h) => h.key === hour)?.label;
      const head = hourly ? `hour ${label ?? 'none'}\n${list}\n` : '';
      const body = c.json
        ? Array.isArray(rows) ? rows.map((r) => JSON.stringify(r)).join('\n') : JSON.stringify(rows, null, 1)
        : Array.isArray(rows) ? (rows.length ? table(rows.map((row) => 'contention' in row ? { ...row, ...row.contention, contention: undefined } : row)) : '') : rows ? batchText(rows) : '';
      const regions = !c.json && c.kind === 'CICS' && hour ? cicsStorageStats(run, hour) : [];
      const regionText = regions.length ? `CICS region statistics\n${table(regions)}` : '';
      const r = hourly ? noteReportOpened(run, `SMF:${c.kind}:${hour}`) : run;
      return done(r, head + ([body, regionText].filter(Boolean).join('\n\n') || 'no data'));
    }
    default:
      // `json` hands any object through: an unknown command is a refusal, never a crash.
      return fail(`Unknown command ${JSON.stringify((c as { cmd?: unknown }).cmd)}; see the usage in tools/play.ts`);
  }
}

/** Resolve an smf hour argument to an smfHourRefs key; null when nothing matches. */
function smfHourKey(run: RunState, arg: string | undefined): string | null {
  const hours = smfHourRefs(run);
  if (arg === undefined) return hours[0]?.key ?? null;
  const a = arg.trim();
  if (hours.some((h) => h.key === a)) return a;
  const m = /^(?:D(\d+)[\s:]+)?(\d{1,2})(?::00)?$/i.exec(a);
  if (!m) return null;
  const hourOfDay = Number(m[2]);
  if (m[1] !== undefined) {
    const key = `${Number(m[1]) - 1}:${hourOfDay}`;
    return hours.some((h) => h.key === key) ? key : null;
  }
  const curHour = Math.floor(clockAt(run.sim.tick).hourOfDay);
  const key = hours.find((h) => (h.key === 'current' ? curHour : Number(h.key.split(':')[1])) === hourOfDay)?.key;
  return key ?? null;
}

/** The batch night view: a summary line, then the job table. */
function batchText(b: object): string {
  // Days as the game labels them (D1 = first played day), matching `pin BATCH D2`.
  const scalars = Object.entries(b).filter(([, v]) => !Array.isArray(v)).map(([k, v]) => (k === 'day' && typeof v === 'number' ? [k, `D${v + 1}`] : [k, v]));
  // Critical path first, development work last; otherwise by start (the order batchNight gives).
  const rank = (j: object) => ('critical' in j && j.critical ? 0 : 'stream' in j && j.stream === 'DEV' ? 2 : 1);
  const lists = (Object.entries(b).filter(([, v]) => Array.isArray(v)) as [string, object[]][]).map(([k, v]): [string, object[]] => [k, [...v].sort((x, y) => rank(x) - rank(y))]);
  const legend = 'stretch: how many times slower than running alone, at the job\'s last interval (×1 = no contention; a capped or CPU-starved LPAR raises it); queuedSec: wait for an initiator';
  return [table([Object.fromEntries(scalars)]), ...lists.flatMap(([k, v]) => ['', k, table(v)]), '', legend].join('\n');
}

/** When the planned policy takes over (BRIEFING: at day start; LIVE: the next tick's queued command). */
function plannedWhen(phase: RunState['phase']): string {
  return phase === 'LIVE' ? 'queued; V WLM,POLICY= applies at the next tick' : 'activates when the day starts';
}

/** What the player can see: the same fields the browser shows, never the incident ground truth. */
export function statusText(file: PlayFile): string {
  const run = file.run;
  const v = buildView(run, sc(run));
  const out: string[] = [];
  out.push(`${v.phase}  day ${v.day + 1}/${v.maxDays} ${v.weekday}  ${clockText(run.sim.tick)}  difficulty ${v.difficulty.name}  seed ${v.seed}`);
  out.push(`trust ${v.trustOverall.toFixed(1)} (${Object.keys(v.trust).map((f) => `${f} ${v.trust[f]!.toFixed(0)}`).join(', ')})  score ${v.score}`);
  out.push(`engineer-hours left ${v.hoursLeft}  insight ${v.insight}  capex $${Math.round(v.capexRemaining).toLocaleString()}`);
  out.push(budgetLine(v.mlcEstimate, v.opexSpent, v.opexBudget), R4HA_BILLING_NOTE);
  if (run.sim.cost.bills.length > run.billsSeen) out.push(BUDGET_MONTH_BOUNDARY_NOTE);
  out.push(`policy ${v.policyName}${file.pendingPolicy ? `  (pending policy edits in ${file.pendingPolicy.policyName}: activate in BRIEFING or LIVE)` : ''}  tools ${v.tools.filter((t) => t.owned).map((t) => (t.trialLastDay !== null ? `${t.id}(trial to day ${t.trialLastDay + 1})` : t.id)).join(' ') || 'none'}`);
  if (v.plannedPolicy) out.push(`planned policy ${v.plannedPolicy.policyName} (${plannedWhen(v.phase)})`);
  out.push(`CPC busy ${v.cpcBusyPct.toFixed(0)}%  ` + v.lpars.map((l) => `${l.id} ${l.cpBusyPct.toFixed(0)}%`).join('  '));
  if (v.phase === 'LIVE') {
    const hot = v.piHeat.filter((p) => p.pi !== null && p.pi > 1).map((p) => `${p.scKey} ${p.pi!.toFixed(2)}`);
    out.push(`PI > 1 (live WLM samples): ${hot.join('  ') || 'none'}`);
    const now = v.sla.filter((s) => s.hourPct !== null);
    const prev = run.smfHours.at(-1);
    if (now.length) out.push('SLA this hour: ' + now.map((s) => `${s.workloadId} ${s.hourPct!.toFixed(1)}%${s.met === false ? '!' : ''}`).join('  '));
    else if (prev) {
      const rows = allWorkloads(sc(run), run).flatMap((w) => {
        const h = prev.workloads[w.id];
        const a = h ? hourAttainment(w, h) : null;
        return a ? [`${w.id} ${a.attainmentPct.toFixed(1)}%${a.met ? '' : '!'}`] : [];
      });
      out.push(`SLA last hour (${pad2(prev.hourOfDay)}:00): ${rows.join('  ') || 'none'}`);
    }
  }
  const lastIv = v.reports.at(-1);
  if (lastIv) {
    const iv = run.sim.rmf.intervals[lastIv.index]!;
    const hotIv = iv.wlm.filter((w) => w.lparId === '*PLEX' && w.pi !== null && w.pi > 1).map((w) => `${w.scKey} ${w.pi!.toFixed(2)}`);
    out.push(`PI > 1 in RMF interval ${intervalId(iv)} (${intervalLabel(iv)}): ${hotIv.join('  ') || 'none'}`);
  }
  if (v.lastReport) {
    const r = v.lastReport;
    out.push(`last report card (day ${r.day + 1}): score ${r.score}${r.batchMissed ? ', batch window MISSED' : ''}; events: ${r.events.join(', ') || 'none'}`);
    out.push('  ' + r.sla.map((s) => `${s.workloadId} ${s.attainmentPct.toFixed(1)}%`).join('  '));
  }
  // Yesterday's mail stays (night-time alerts land on the played day before); only today's hints are shown.
  const today = v.inbox.filter((m) => m.reply || (m.day >= v.day - 1 && (m.from !== HINT_SENDER || m.day >= v.day)));
  if (today.length) {
    out.push('inbox:');
    for (const m of today) {
      out.push(`  [day ${m.day + 1}] ${m.from}: ${m.subject}\n    ${m.body.replace(/\n/g, '\n    ')}`);
      if (m.reply) out.push(`    reply ${m.replyToEventUid}: ${m.reply.label} (${m.reply.hours}h, ${m.reply.facet} trust −${m.reply.trust})`);
    }
  }
  const open = v.incidents.filter((i) => !i.rca && i.rcaGroup === undefined);
  const linked = (id: number) => {
    const ws = rcaGroupOf(v.incidents, id).slice(1).map((i) => `${idText('incident', i.id)} ${i.workloadId}`);
    return ws.length ? ` (same cause, one RCA covers: ${ws.join(', ')})` : '';
  };
  if (open.length) out.push('incidents without RCA: ' + open.map((i) => `${idText('incident', i.id)} ${i.workloadId} day ${i.day + 1} from ${clockText(i.startTick)} (RMF interval ${intervalAt(run, i.startTick)}) ${i.hours}h worst ${i.worstAttainmentPct.toFixed(1)}%${linked(i.id)}`).join('; '));
  const problems = v.problems.records;
  if (problems.length) out.push(`problem records: ${problems.map((p) => `REC${p.id} ${p.subjectLabel} ${p.windowLabel} (${p.filings.length} filing${p.filings.length === 1 ? '' : 's'})`).join('; ')}`);
  if (run.pins.length) out.push('pinned evidence (rca ... --evidence ids):\n' + run.pins.map((p) => `  ${idText('pin', p.id)}: ${p.text}`).join('\n'));
  const asks = inquiriesView(run, sc(run)).pending;
  if (asks.length) out.push('waiting for replies: ' + asks.map((p) => `${p.who}: ${p.question}${p.workloadId ? ` (${p.workloadId})` : ''}`).join('; '));
  const planned = v.changes.filter((c) => c.status === 'PLANNED');
  const projs = v.projects.filter((p) => p.hoursDone > 0);
  if (projs.length) out.push('projects: ' + projs.map((p) => (p.done ? `${p.id} done` : `${p.id} ${p.hoursDone}/${p.hours}h (${p.hoursToday}/${p.maxHoursPerDay}h today)`)).join('; '));
  if (planned.length) out.push('planned changes: ' + planned.map((c) => `${idText('change', c.id)} ${c.label} (day ${c.activateDay + 1})`).join('; '));
  if (v.draft) out.push('draft options (take one with draft <id>; draft none forgoes it):\n  ' + v.draft.map((d) => `${d.id}: ${d.title}. ${d.description}`).join('\n  '));
  if (v.reports.length) {
    const ivs = run.sim.rmf.intervals;
    out.push(`RMF intervals (report KIND <id>): ${intervalId(ivs[v.reports[0]!.index]!)}..${intervalId(ivs[v.reports.at(-1)!.index]!)}, latest 4: ${v.reports.slice(-4).map((r) => `${intervalId(ivs[r.index]!)} (${intervalLabel(ivs[r.index]!)})`).join(', ')}`);
  }
  if (v.endReason) out.push(`END: ${v.endReason}`);
  out.push(`next: ${v.phase === 'BRIEFING' ? 'plan changes, then start' : v.phase === 'LIVE' ? 'advance <hours>' : v.phase === 'REVIEW' ? 'file RCAs, read reports, then draft <id> to take an option and close the day (draft none takes nothing)' : 'run over'}`);
  return out.join('\n');
}

const DELAY_HEAD =
  'DELAY (fractions of active samples; rows are service-class summaries). DLY includes WLM capping delay and can exceed PRC+DEV+STR. Primary Reason shows RG-Cap if capping leads. IDL, SUB, OPR, ENQ are not modelled. Pin DELAY_CPU/DELAY_ZIIP for the PRC split, DELAY_CAP for capping; --json has every field.';

/** One DELAY line in the report's column order (RMF Report Analysis p.108–110), plus the SYSSUM/PROCU values a pin reads. */
function delayRow(r: Mon3Row): object {
  const { system, scKey, goal, importance, pi, endedPerSec, avgRtMs, cpuEngines, ziipEngines, withinGoalPct, velocityAct, delay: d } = r;
  const head = { system, scKey, goal, importance, pi, endedPerSec, avgRtMs, cpuEngines, ziipEngines, withinGoalPct, velocityAct };
  const states = { 'WFL%': r.velocity, USG: r.usingFrac, DLY: r.delayFrac, IDL: null, UKN: r.unknownFrac };
  return { ...head, ...states, PRC: d.cpu + d.ziip, DEV: d.io, STR: d.stor, SUB: 0, OPR: 0, ENQ: 0, primaryReason: r.primaryReason };
}

const CPC_HEAD =
  'CPC (RMF Report Analysis p.97–99): partitions are grouped by processor type (*CP, *IIP, *ICF), each group ending in its PHYSICAL line (physical busy time outside any partition\'s dispatch; the sim attributes all busy time to partitions, so it is 0.0; Logical Util % Effect/Total = effective/total dispatch ÷ online logicals, Physical Util % = engine-time ÷ the type\'s physical engines). Pin CPC <lpar> LPAR_BUSY for Logical Util % Total, PRSM_DELAY for PR/SM delay % (the game\'s short-engine wait, not an RMF column) and CAPPED for capped %; CPC <lpar> CPC_BUSY is the *CP row\'s Physical Util % Total, CAPACITY_ADJ the capacity-adjusted line. --json has every field; weight is in `play capacity`, weight and polarity are in the Partition Data report.';

/**
 * The browser's single CPC table (src/ui/monitor/Cpc.tsx) as text: RMF's two-level header (Partition, MSU, Proc Num,
 * Logical/Physical Util %) over one block per processor type — *CP, *IIP, *ICF — each with its partitions and its
 * PHYSICAL line (p.97–99).
 */
function cpcText(rows: Mon3Cpc[], physical: Mon3CpcPhysical[]): string[] {
  if (!rows.length) return ['none'];
  const ids = [...new Set(rows.map((c) => c.cpcId))];
  const out: string[] = [];
  for (const id of ids) {
    const part = rows.filter((c) => c.cpcId === id);
    if (ids.length > 1) out.push(`CPC ${id}`);
    out.push(cpcTable(part, physical.filter((x) => x.cpcId === id)));
    const first = part.find((c) => c.kind === 'ZOS');
    if (first) out.push(`CPC ${id}: capacity adjusted ${(first.capacityAdjPct ?? 0).toFixed(1)} % (pin CPC ${first.lparId} CAPACITY_ADJ)`);
  }
  return out;
}

function cpcTable(rows: Mon3Cpc[], physical: Mon3CpcPhysical[]): string {
  const groups = [
    { label: 'Partition', cols: [''] },
    { label: 'MSU', cols: ['Def', 'Act'] },
    { label: 'Proc Num', cols: [''] },
    { label: 'Logical Util %', cols: ['Effect', 'Total'] },
    { label: 'Physical Util %', cols: ['LPAR', 'Effect', 'Total'] },
    { label: 'PR/SM delay %', cols: [''] },
    { label: 'capped %', cols: [''] },
  ];
  const n1 = (x: number) => x.toFixed(1);
  type Group = 'CP' | 'IIP' | 'ICF';
  const partRow = (g: Group, c: Mon3Cpc) => {
    const v = g === 'IIP' ? c.iip! : c;
    return [
      c.lparId,
      g !== 'CP' ? '' : c.msuDef == null ? 'N/A' : String(c.msuDef),
      g !== 'CP' || c.msuAct === null ? '' : c.msuAct.toFixed(0),
      n1(v.procNum),
      n1(v.logicalEffectPct),
      n1(v.logicalTotalPct),
      n1(v.physLparPct),
      n1(v.physEffectPct),
      n1(v.physTotalPct),
      g === 'CP' ? n1(v.prsmDelayPct) : '',
      g === 'CP' ? v.cappedPct.toFixed(0) : '',
    ];
  };
  const groupRow = (g: Group, label: string, part: Mon3Cpc[]) => {
    const vals = part.map((c) => (g === 'IIP' ? c.iip! : c));
    const sum = (f: (v: (typeof vals)[number]) => number) => vals.reduce((a, v) => a + f(v), 0);
    return [label, '', '', n1(sum((v) => v.procNum)), '', '', n1(sum((v) => v.physLparPct)), n1(sum((v) => v.physEffectPct)), n1(sum((v) => v.physTotalPct)), '', ''];
  };
  const types: { kind: Group; label: string; part: Mon3Cpc[] }[] = [
    { kind: 'CP', label: '*CP', part: rows.filter((c) => c.kind === 'ZOS') },
    { kind: 'IIP', label: '*IIP', part: rows.filter((c) => c.iip) },
    { kind: 'ICF', label: '*ICF', part: rows.filter((c) => c.kind === 'CF') },
  ];
  const body = types.flatMap(({ kind, label, part }) => {
    if (!part.length) return [];
    const phys = physical.find((x) => x.kind === kind);
    return [
      groupRow(kind, label, part),
      ...part.map((c) => partRow(kind, c)),
      ...(phys ? [['PHYSICAL', '', '', '', '', '', n1(phys.physPct), n1(0), n1(phys.physPct), '', '']] : []),
    ];
  });
  const leaf = groups.flatMap((g) => g.cols.map((c) => c || g.label));
  const width = leaf.map((h, i) => Math.max(h.length, ...body.map((r) => r[i]!.length)));
  const offset = (gi: number) => groups.slice(0, gi).reduce((a, x) => a + x.cols.length, 0);
  const spanW = (gi: number) => groups[gi]!.cols.reduce((a, _, i) => a + width[offset(gi) + i]!, 0) + 2 * (groups[gi]!.cols.length - 1);
  // A group label spans its columns; widen the last one if the label is longer than the span.
  groups.forEach((g, gi) => {
    if (g.cols.length > 1 && g.label.length > spanW(gi)) width[offset(gi) + g.cols.length - 1]! += g.label.length - spanW(gi);
  });
  const line = (cells: string[]) => cells.map((x, i) => x.padEnd(width[i]!)).join('  ').trimEnd();
  const groupLine = groups.map((g, gi) => (g.cols.length === 1 ? ''.padEnd(width[offset(gi)]!) : g.label.padEnd(spanW(gi)))).join('  ').trimEnd();
  return [groupLine, line(leaf), ...body.map(line)].join('\n');
}

/** Monitor III (tool MON3): SYSINFO, CPC, DELAY, enclave and WFEX tables for the current range (or JSON lines). */
export function mon3Text(file: PlayFile, opts: { system?: string; json?: boolean; at?: string } = {}): string {
  const run = file.run;
  const m = buildView(run, sc(run)).mon3;
  if (!m) return 'Monitor III needs the MON3 tool.';
  if (opts.at !== undefined) return mon3PastText(file, opts.at, opts.system?.toUpperCase(), opts.json);
  const sys = opts.system?.toUpperCase();
  const pick = <T,>(xs: T[], id: (x: T) => string) => (sys ? xs.filter((x) => id(x).toUpperCase() === sys) : xs);
  const systems = pick(m.systems, (x) => x.system);
  const cpc = pick(m.cpc, (x) => x.lparId);
  // The CPC table is the CPC's, as in the browser (Cpc.tsx prints every partition of the CPC it shows), so a
  // system filter picks the CPC that system runs on and keeps the whole CPC: the *CP/*ICF rows stay the CPC's
  // totals, which is what the CPC_BUSY pin reads. --json keeps the per-partition rows the filter asked for.
  const cpcIds = new Set(m.cpc.filter((x) => x.lparId.toUpperCase() === sys).map((x) => x.cpcId));
  const cpcRows = sys ? m.cpc.filter((x) => cpcIds.has(x.cpcId)) : m.cpc;
  const rows = pick(m.rows, (x) => x.system);
  if (sys && !systems.length && !cpc.length) return `No system ${opts.system}; systems: ${m.systems.map((x) => x.system).join(' ')}`;
  const when = run.phase === 'LIVE' ? `range ending ${clockText(run.sim.tick)}` : `snapshot from ${clockText(run.sim.tick)} (not live: phase ${run.phase})`;
  const head = `Monitor III, last ${m.rangeSec}s, ${when}. Policy ${m.policy}. CPC logical:physical CP ratio ${m.logicalToPhysical.toFixed(2)}.`;
  if (opts.json) return [head, ...systems.map((x) => JSON.stringify(x)), ...cpc.map((x) => JSON.stringify(x)), ...m.cpcPhysical.map((x) => 'CPC_PHYSICAL ' + JSON.stringify(x)), ...rows.map((x) => JSON.stringify(x)), ...m.enclaves.map((x) => JSON.stringify(x)), ...(m.wkm ?? []).map((x) => 'SYSWKM ' + JSON.stringify(x)), ...pick(m.procJobs ?? [], (x) => x.system).map((x) => 'PROCU ' + JSON.stringify(x)), ...m.exceptions.map((x) => 'EXCEPTION ' + JSON.stringify(x))].join('\n');
  const out = [head, `History (mon3 [system] --at D2 10:40; pin MON3|CPC ... --at D2 10:40): ${mon3RangeText(file)}.`, '', 'SYSINFO', table(systems), '', 'CPC', CPC_HEAD, ...cpcText(cpcRows, m.cpcPhysical), '', DELAY_HEAD, table(rows.filter((r) => r.resourceSamples !== false).map(delayRow))];
  // PROCU lists jobs by EAppl % CP (RMF Report Analysis p.188); percentages are of one engine.
  const procu = pick(m.procJobs ?? [], (x) => x.system).filter((j) => j.eapplCpEngines + j.eapplZiipEngines > 0.0005);
  const p1 = (e: number) => Number((e * 100).toFixed(1));
  out.push('', 'PROCU (top 15 jobs; shares of each class row are estimated)', table(procu.slice(0, 15).map((j) => ({ system: j.system, jobname: j.jobname, cx: j.cx, serviceClass: j.serviceClass, cpPct: p1(j.cpEngines), iipcpPct: p1(j.iipcpEngines), eapplCpPct: p1(j.eapplCpEngines), eapplIipPct: p1(j.eapplZiipEngines) }))));
  if (m.enclaves.length && !sys) out.push('', 'ENCLAVE', table(m.enclaves));
  // SYSWKM: CICS classes' work manager states and the AORs serving them (their CPU and delays live on those AORs).
  for (const w of m.wkm ?? []) {
    if (sys && !w.servers.some((x) => x.system.toUpperCase() === sys)) continue;
    const st = w.states;
    const f = (x: number | null) => (x === null ? '-' : x.toFixed(0));
    out.push('', `SYSWKM ${w.serviceClass} period ${w.period}: ${w.goal}, avg ${w.avgRtMs === null ? '-' : w.avgRtMs.toFixed(0)} ms, ${w.endedPerSec.toFixed(1)}/s, PI ${w.pi === null ? '-' : w.pi.toFixed(2)}`,
      ...(w.note ? [`  ${w.note}`] : []),
      `  CICS EXE %: ACTIVE ${f(st.active)} READY ${f(st.ready)} IDLE ${f(st.idle)} LOCK ${f(st.lock)} I/O ${f(st.io)} CONV ${f(st.conv)} PROD ${f(st.prod)} MISC ${f(st.misc)}`,
      table(w.servers.filter((x) => !sys || x.system.toUpperCase() === sys).map((x) => ({ jobname: x.jobname, mgmt: x.mgmt, system: x.system, serviceClass: x.serviceClass, servicePct: x.servicePct, velocity: x.velocity, procUsgPct: x.procUsgPct, ioUsgPct: x.ioUsgPct, cappPct: x.cappPct }))));
  }
  out.push('', 'WFEX exceptions', m.exceptions.length ? table(m.exceptions) : 'none');
  return out.join('\n');
}

/** A past Monitor III range from the history: only the values a pin can use. */
function mon3PastText(file: PlayFile, at: string, sys: string | undefined, json?: boolean): string {
  const tick = tickOfClock(at);
  if (tick === null) return `No time ${at}; write it as D2 10:40 (D1 = first played day, 06:00 to 06:00)`;
  const p = file.mon3 ? mon3PinsAt(file.mon3, tick) : null;
  if (!p) return `No Monitor III history at ${at}; ${mon3RangeText(file)}.`;
  const rows = p.view.rows.filter((x) => !sys || x.system.toUpperCase() === sys);
  const cpc = p.view.cpc.filter((x) => !sys || x.lparId.toUpperCase() === sys);
  if (sys && !rows.length && !cpc.length) return `No system ${sys} at ${at}`;
  const head = `Monitor III history, range ending ${clockText(p.tick)}: the values a pin reads (pin MON3|CPC ... --at ${clockText(p.tick)}). Delays are fractions of active samples, cpuEngines is EAppl% ÷ 100.`;
  if (json) return [head, ...cpc.map((x) => JSON.stringify(x)), ...rows.map((x) => JSON.stringify(x))].join('\n');
  return [head, '', 'CPC', table(cpc), '', 'SERVICE CLASS PERIODS', table(rows)].join('\n');
}

/** Flat objects as a fixed-width table: numbers to 1 decimal (0..1 fractions to 2), nested objects as a.b columns. */
function table(rows: object[], omit: string[] = []): string {
  if (!rows.length) return 'none';
  const flat = rows.map((r) => {
    const o: Record<string, string> = {};
    const put = (k: string, v: unknown) => {
      if (omit.includes(k) || omit.includes(k.split('.')[0]!)) return;
      if (v === null || v === undefined) o[k] = '-';
      else if (typeof v === 'number') o[k] = Number.isInteger(v) ? String(v) : Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1);
      else if (Array.isArray(v)) o[k] = v.join(',') || '-';
      else if (typeof v === 'object') for (const [k2, v2] of Object.entries(v)) put(`${k}.${k2}`, v2);
      else o[k] = String(v);
    };
    for (const [k, v] of Object.entries(r)) put(k, v);
    return o;
  });
  const cols = [...new Set(flat.flatMap((o) => Object.keys(o)))];
  const width = cols.map((c) => Math.max(c.length, ...flat.map((o) => (o[c] ?? '').length)));
  const line = (cells: string[]) => cells.map((x, i) => x.padEnd(width[i]!)).join('  ').trimEnd();
  return [line(cols), ...flat.map((o) => line(cols.map((c) => o[c] ?? '')))].join('\n');
}

/** Live target ids and status from the same Operations view the browser uses. */
export function opsText(file: PlayFile, json = false): string {
  const { run } = file;
  const { tso, threads, ...view } = operationsView(run, sc(run));
  if (json) {
    const publicRow = ({ shareFrac: _shareFrac, ...row }: (typeof tso)[number]) => row;
    return JSON.stringify({ ...view, tso: tso.map(publicRow), threads: threads.map(publicRow) }, null, 2);
  }

  const withDay = <T extends { day: number }>(row: T) => ({ ...row, day: `D${row.day + 1}` });
  const session = ({ day, id, workloadId, lparId, cpuSec }: (typeof tso)[number]) => ({ day: `D${day + 1}`, id, workloadId, lparId, cpuSec: cpuSec.toFixed(2) });
  return [
    run.phase === 'LIVE' ? `Operations · ${clockText(run.sim.tick)}` : 'Operator commands run during the live day.',
    '', 'Running jobs (cancel-job <day> <jobname> <lparId>)', table(view.jobs.map(withDay)),
    '', 'Cancellable address spaces (cancel-stc <jobname> <lparId>)', table(view.addressSpaces),
    '', 'TSO users (logoff-tso <day> <id> <workloadId> <lparId>, CPU s/tick)', table(tso.map(session)),
    '', 'Db2 threads (cancel-thread <day> <id> <workloadId> <lparId>, CPU s/tick)', table(threads.map((e) => ({
      ...session(e), member: e.member ?? e.lparId, authid: e.authid, corrid: e.corrid,
    }))),
    '', 'Active Db2 utilities (terminate-utility <day> <id> <member>)', table(view.utilities.map(({ overrun, ...u }) => ({ ...withDay(u), status: overrun ? 'Past scheduled end' : 'Active' }))),
    '', 'Missed Db2 utilities', table(view.missedUtilities.map((u) => ({ ...withDay(u), status: view.utilities.some((a) => a.id === u.id) ? 'Replacement running' : 'Awaiting next scheduled run' }))),
    '', 'CICS regions (recycle-cics <name> <lparId> [<name> <lparId> ...])', table(view.regions.map(({ name, lparId, recycle }) => ({
      name, lparId, status: recycle ? (recycle.startTick > run.sim.tick ? 'Queued' : 'Restarting') : 'Ready',
      restartAt: recycle ? clockText(recycle.restartTick) : null,
    }))),
    '', 'Gateway channels (gateway <id> <limit|backoff|block|off>)', table(view.gateway.map((g) => ({ ...g, mode: g.mode ?? 'OFF' }))),
    '', `DFSMShsm recalls ${view.recalls.held ? 'HELD' : 'RELEASED'} · ${Math.round(view.recalls.backlogIo)} queued I/Os · ${Math.round(view.recalls.incomingIops)} incoming IOPS (hsm-recall <hold|release>)`,
  ].join('\n');
}

/** The WLM activity log as the Monitor shows it (last 60 lines; live only with Monitor III, else after the day).
 * system: lines for one LPAR; grep: lines containing that text (case-insensitive). */
export function wlmLogText(file: PlayFile, opts: { system?: string; grep?: string } = {}): string {
  const run = file.run;
  const lines = buildView(run, sc(run)).wlmLog;
  if (lines.length === 0) return run.phase === 'LIVE' ? 'The live WLM activity log needs the RMF_MON3 tool; without it the log is readable after the day.' : 'WLM activity log is empty.';
  const g = opts.grep?.toLowerCase();
  const shown = lines.filter((l) => (!opts.system || l.split(' ')[2] === opts.system) && (!g || l.toLowerCase().includes(g)));
  return [`WLM activity log (last ${lines.length} lines${opts.system ? `, ${opts.system}` : ''}${g ? `, matching "${opts.grep}"` : ''}):`, ...(shown.length ? shown : ['(no matching lines)'])].join('\n');
}

/** The WLM service definition (active, or the pending edits) and the configuration it runs on. */
export function policyText(file: PlayFile, pending: boolean): string {
  const run = file.run;
  if (pending && !file.pendingPolicy) return 'No pending policy edits.';
  const def = pending ? file.pendingPolicy! : run.sim.wlm.definition;
  const out = [`${pending ? 'pending' : 'active'} policy ${def.policyName}  I/O priority management ${def.ioPriorityManagement === false ? 'NO' : 'YES'}${def.cicsRegionMode === 'REGION' ? '  manage regions using goals of REGION (rules without their own setting)' : ''}`];
  // The policy the WLM schedule or a queued activation will install, so `policy` says what `status` says.
  const planned = plannedPolicy(run);
  if (planned && (planned.policyName !== def.policyName || !pending)) out.push(`planned policy ${planned.policyName} (${plannedWhen(run.phase)})`);
  out.push('service classes (period: goal, duration SU):');
  for (const c of def.classes) {
    const periods = c.periods.map((p, i) => `#${i + 1} ${goalText(p)}${p.durationSu !== null ? ` DUR ${p.durationSu}` : ''}`).join('; ');
    const flags = [c.cpuCritical && 'CPU-critical', c.storageCritical && 'storage-critical', c.resourceGroup && `RG ${c.resourceGroup}`, c.honorPriority === false && 'zIIP honor priority NO'].filter(Boolean).join(', ');
    out.push(`  ${c.id}: ${periods}${flags ? `  [${flags}]` : ''}`);
  }
  if (def.resourceGroups.length) out.push(`resource groups: ${def.resourceGroups.map((g) => `${g.id} type ${g.type} min ${g.min ?? '-'} max ${g.max ?? '-'}`).join(', ')}`);
  if (def.reportClasses.length) out.push(`report classes: ${def.reportClasses.join(' ')}`);
  out.push('classification rules (subsystem: qualifier=pattern → service class / report class [manage region using goals of]):');
  const rule = (r: ClassificationRule, depth: number): string[] => [
    `${'  '.repeat(depth + 2)}${r.qualifier}=${r.pattern} → ${r.serviceClass ?? '(inherit)'}${r.reportClass ? ` / ${r.reportClass}` : ''}${r.regionMode ? ` [${r.regionMode}]` : ''}`,
    ...r.children.flatMap((ch) => rule(ch, depth + 1)),
  ];
  for (const ss of def.subsystems) {
    out.push(`  ${ss.subsystem} (default ${ss.defaultServiceClass ?? 'none'}${ss.defaultReportClass ? ` / ${ss.defaultReportClass}` : ''}):`);
    for (const r of ss.rules) out.push(...rule(r, 0));
  }
  const cfg = run.sim.config;
  out.push('LPARs (logical processors by pool; weight):');
  for (const l of cfg.lpars) out.push(`  ${l.id} on ${l.cpcId}: ${l.pools.map((p) => `${p.pool} ${p.logical}${p.reserved ? ` (+${p.reserved} reserved)` : ''}${p.dedicated ? ' dedicated' : ` weight ${p.weight}`}`).join(', ')}`);
  if (cfg.cics.length) out.push(`CICS regions: ${cfg.cics.map((r) => `${r.name}@${r.lparId} MXT ${r.maxTasks} QR ${Math.round(r.qrFrac * 100)}%`).join(', ')}`);
  return out.join('\n');
}

/** What can be ordered or fixed: the Change Desk catalog, the tool tree and the RCA vocabulary. */
/** `problem` (list) or `problem show REC1`: the records, their filings and the subjects/hours a new record can use. */
export function problemsText(file: PlayFile, recordId?: number): string {
  const run = file.run;
  const v = problemsView(run, sc(run));
  const records = recordId === undefined ? v.records : v.records.filter((r) => r.id === recordId);
  if (recordId !== undefined && records.length === 0) return `No problem record ${idText('record', recordId)}; open one with: problem open <workload|class|image|job> <id> --from "D2 10:00" --to "D2 12:00"`;
  const out: string[] = [];
  out.push(`problem records · filing costs ${v.costHours} engineer-hours · ${v.filingsPerDay}/day · one an hour · a window may cover ${v.maxWindowHours} clock hours`);
  if (recordId === undefined) {
    out.push(`closed hours: ${v.hours.length}${v.hours.length ? ` (${v.hours[0]!.label} … ${v.hours.at(-1)!.label})` : ''}`);
    out.push('subjects: ' + ['WORKLOAD', 'CLASS', 'IMAGE', 'JOB'].map((k) => `${k.toLowerCase()} ${v.subjects.filter((s) => s.kind === k).length}`).join(', '));
  }
  if (records.length === 0) {
    out.push('no records yet: problem open workload RBANK --from "D2 10:00" --to "D2 12:00"');
    return out.join('\n');
  }
  for (const r of records) {
    out.push(`REC${r.id} ${r.subjectLabel} · ${r.windowLabel} · ${r.attemptsToday}/${v.filingsPerDay} filed today${r.nextAt ? ` · next after ${r.nextAt}` : ''}`);
    if (r.filings.length === 0) out.push('  (no filing yet; the window\'s truth stays hidden until one)');
    for (const f of r.filings) {
      out.push(`  ${f.mechanism} / ${f.trigger} · ${f.points} points${f.trust ? ` · trust ${f.trust > 0 ? '+' : ''}${f.trust}` : ''}`);
      for (const line of f.reply.slice(1)) out.push(`    ${line}`);
    }
  }
  if (recordId === undefined) {
    out.push('open: problem open <workload|class|image|job> <id> --from "D2 10:00" --to "D2 12:00"');
    out.push('file: problem file REC1 <MECHANISM> <TRIGGER> [--evidence PIN1,PIN2]');
    out.push(`subjects: ${v.subjects.slice(0, 12).map((s) => s.id).join(' ')}${v.subjects.length > 12 ? ' …' : ''}`);
  }
  return out.join('\n');
}

export function catalogText(file: PlayFile): string {
  const v = buildView(file.run, sc(file.run));
  const out = ['hardware (change {"label":..,"hardwareId":ID}):'];
  for (const h of HARDWARE) out.push(`  ${h.id}: ${h.name}. capex $${h.capex.toLocaleString()}, opex $${h.opexPerDay.toLocaleString()}/day, lead ${h.leadDays}d${h.durationDays ? `, lasts ${h.durationDays}d` : ''}. ${h.description}`);
  out.push(`batch restart (restart JOB; 0.5h; from the last checkpoint, only during its batch night): abended now: ${v.batch.abended.map((a) => `${a.name}${a.critical ? ' (critical path)' : ''}`).join(' ') || 'none'}`);
  out.push(`tools (buy ID; insight ${v.insight}):`);
  for (const t of v.tools) out.push(`  ${t.id}${t.trialLastDay !== null ? ` [free trial to end of day ${t.trialLastDay + 1}; buy to keep]` : t.owned ? ' [owned]' : ''}${t.comingSoon ? ' [coming soon]' : ''}: ${t.name}, tier ${t.tier}, ${t.insightCost} insight${t.prereqs.length ? `, needs ${t.prereqs.join('+')}` : ''}. ${t.reveals}`);
  out.push(`RCA mechanisms: ${MECHANISMS.join(' ')}`, `RCA triggers: ${TRIGGERS.join(' ')}`);
  const iq = inquiriesView(file.run, sc(file.run));
  out.push(`ask around (ask TOPIC [workloadId]; replies arrive in the inbox hours later; at most ${iq.maxOpen} open):`);
  for (const t of iq.topics) out.push(`  ${t.id}: ${t.contact}, ${t.hours}h. ${t.question}${t.perWorkload ? ' Needs a workload id.' : ''}`);
  out.push(`  workloads: ${iq.apps.map((a) => a.id).join(' ')}`);
  out.push('projects (project ID hours; engineer-hours spread over days):');
  for (const p of projectsView(file.run)) out.push(`  ${p.id}${p.done ? ' [done]' : ''}: ${p.name}, ${p.hoursDone}/${p.hours}h, max ${p.maxHoursPerDay}h/day. ${p.description}`);
  out.push('evidence pins (pin SOURCE ...; then rca INC MECH TRIG --evidence 1,2): sources WLMGL <interval id> <system> <scKey> <metric> | MON3 <system> <scKey> <metric> [jobname: a SYSWKM server, metric VELOCITY] [--at D2 10:40] | CPC <lparId> PRSM_DELAY|CAPPED [interval id, as in Partition Data | --at D2 10:40 for a past Monitor III range] | DB2|CICS <hour> <workloadId> <metric> | BATCH <day as labelled, e.g. D2> <JOB_* metric>');
  out.push(`  metrics: ${Object.keys(EVIDENCE_METRICS).join(' ')}`);
  const cfg = file.run.sim.config;
  out.push('change targets (current config):');
  out.push(`  LPARs: ${cfg.lpars.map((l) => l.id).join(' ')}`);
  out.push(`  CICS regions (SET_CICS name; MXT = maxTasks): ${cfg.cics.map((r) => `${r.name}@${r.lparId} MXT ${r.maxTasks}`).join(', ') || 'none'}`);
  out.push(`  Db2 (SET_DB2 ssid): ${cfg.db2.map((d) => `${d.ssid} MAXDBAT ${d.maxDbat}, BP ${d.bufferPoolGb} GB`).join(', ') || 'none'}`);
  out.push('Config/WLM commands for change {"label":..,"commands":[...]}: see the Command type in src/sim/core/commands.ts; WLM edits: WlmEdit in src/game/wlmEdit.ts');
  return out.join('\n');
}

/** Stable RMF interval id: the interval's end in 5-minute slots since the run began. Array positions shift
 * as old intervals age out of the RMF buffer; ids don't, and every allowed interval length is a multiple of 5 min. */
export const intervalId = (iv: { endTick: number }): number => Math.round((iv.endTick * TICK_SEC) / 300);
const intervalIndex = (run: RunState, id: number): number => run.sim.rmf.intervals.findIndex((iv) => intervalId(iv) === id);

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** formatClock plus the calendar weekday: the played day runs 06:00 to 06:00, so 00:30 after D1's evening is "D1 Tue 00:30". */
export function clockText(tick: number): string {
  const c = clockAt(tick);
  return `D${c.day + 1} ${WEEKDAYS[c.dayOfWeek]} ${hhmm(tick)}`;
}
export { tickOfClock };

function mon3RangeText(file: PlayFile): string {
  const r = file.mon3 ? mon3PinRange(file.mon3) : null;
  return r ? `history covers ${clockText(r.firstTick)} to ${clockText(r.lastTick)}, one range every ${(MON3_HISTORY.mintimeTicks * TICK_SEC).toFixed(0)}s` : 'no Monitor III history yet (it is recorded while the day runs, once RMF_MON3 is owned)';
}

const intervalLabel = (iv: { startTick: number; endTick: number }) => `${clockText(iv.startTick)}–${hhmm(iv.endTick)}`;

function intervalList(run: RunState): string {
  const all = run.sim.rmf.intervals;
  const ivs = buildView(run, sc(run)).reports.map((r) => all[r.index]!);
  if (!ivs.length) return 'no intervals visible yet';
  const recent = ivs.slice(-6).map((iv) => `${intervalId(iv)} (${intervalLabel(iv)})`);
  return `intervals ${intervalId(ivs[0]!)}..${intervalId(ivs.at(-1)!)}, latest: ${recent.join(', ')}`;
}

/** The RMF interval id whose span contains this tick. */
function intervalAt(run: RunState, tick: number): number | string {
  const iv = run.sim.rmf.intervals.find((x) => x.endTick > tick);
  return iv ? intervalId(iv) : 'not yet closed';
}

/** A bare service class name means its first period (RMF row keys are CLASS#period, 1-based). */
function resolveKey(key: string, keys: string[]): string {
  return keys.includes(key) || key.includes('#') || !keys.includes(`${key}#1`) ? key : `${key}#1`;
}

function rowKeys(iv: { wlm: { lparId: string; scKey: string }[] }, system: string): string {
  const keys = [...new Set(iv.wlm.filter((x) => x.lparId === system).map((x) => x.scKey))].sort();
  return keys.length ? `${system} rows: ${keys.join(' ')}` : `systems: ${[...new Set(iv.wlm.map((x) => x.lparId))].sort().join(' ')}`;
}

const usd = (x: number) => `$${Math.round(x).toLocaleString()}`;

function budgetLine(software: number, cod: number, budget: number): string {
  const total = software + cod;
  return `Software + CoD estimate: ${usd(software)} + ${usd(cod)} = ${usd(total)} vs budget ${usd(budget)}; ${budgetDelta(total, budget).label}. At billing: over 25% ends the run.`;
}

/** Finance tab as text: the month's bill so far and, under TFP, pace against the prorated baseline per product. */
export function financeText(file: PlayFile): string {
  const run = file.run;
  const scenario = sc(run);
  const f = financeView(run, scenario);
  const out = [`month ${f.month + 1}  pricing ${f.pricing}  month to date ${usd(f.monthToDate)}${f.cfoTarget !== null ? `  CFO target <= ${usd(f.cfoTarget)}` : ''}`];
  out.push(budgetLine(f.monthToDate, f.opexSpent, f.opexBudget), R4HA_BILLING_NOTE, BUDGET_MONTH_BOUNDARY_NOTE);
  if (f.offer) out.push(`TFP offer ${f.offer.status} (decide by day ${f.offer.untilDay + 1}${f.offer.quotedAt ? `, quoted ${f.offer.quotedAt}` : ''}): baseline ${usd(f.offer.baselineMonthly)}/month vs sub-capacity ${usd(f.offer.subcapMonthly)}/month, overage at ${Math.round(100 * f.offer.overageFrac)}% of price`);
  for (const p of f.offer?.products ?? [])
    out.push(`  ${p.name}: peak ${Math.round(p.peakMsu).toLocaleString()} MSU, sub-capacity ${usd(p.subcapMonthly)}/month ($${p.pricePerMsu.toFixed(0)}/MSU); baseline ${Math.round(p.baselineMsuHours).toLocaleString()} MSU-hours at $${p.pricePerMsuHour.toFixed(2)}/MSU-hour; used ${Math.round(p.msuHoursUsed).toLocaleString()} MSU-hours${p.usageEstimated ? ' (estimated from R4HA samples: this run predates consumption tracking)' : ''}`);
  if (f.offer?.projection)
    out.push(`  run rate: ${Math.round(f.offer.projection.msuHours).toLocaleString()} MSU-hours against a ${Math.round(f.offer.projection.baselineMsuHours).toLocaleString()} baseline (${Math.round(f.offer.projection.overageMsuHours).toLocaleString()} over) -> TFP ${usd(f.offer.projection.tfpMonthly)}/month vs sub-capacity ${usd(f.offer.projection.subcapMonthly)}/month (${usd(Math.abs(f.offer.projection.savings))} ${f.offer.projection.savings >= 0 ? 'lower' : 'higher'})`);
  const tfp = run.sim.cost.tfp;
  if (f.tfp && tfp) {
    // The baseline is prorated over the TFP part of the month; project consumption over that same part.
    const tfpElapsed = monthElapsedFrac(run.sim.tick, run.sim.monthDayAtStart) - (1 - tfp.monthFrac);
    const scale = tfpElapsed > 1e-6 ? tfp.monthFrac / tfpElapsed : null;
    out.push('', `TFP: ${scale ? (100 / scale).toFixed(0) : 0}% of this month's TFP period elapsed. The baseline is paid in full, used or not; MSU-hours above it cost ${Math.round(100 * tfp.terms.overageFrac)}% of price. zIIP MSU is not counted.`);
    out.push(
      table(
        f.tfp.map((p) => {
          const price = tfp.terms.pricePerMsuHour[p.id] ?? 0;
          const proj = scale ? p.msuHours * scale : null;
          return {
            product: p.id,
            lpars: scenario.products.find((x) => x.id === p.id)?.lpars ?? [],
            msuHours: Math.round(p.msuHours),
            baselineMsuHours: Math.round(p.baselineMsuHours),
            projectedMsuHours: proj === null ? null : Math.round(proj),
            projectedVsBaselinePct: proj === null || p.baselineMsuHours <= 0 ? null : 100 * (proj / p.baselineMsuHours - 1),
            pricePerMsuHour: price.toFixed(3),
            overagePerMsuHour: (price * tfp.terms.overageFrac).toFixed(3),
            chargeSoFar: usd(p.charge),
          };
        }),
      ),
    );
    // One MSU-hour above the baseline on an image is charged by every product licensed there.
    const lpars = [...new Set(scenario.products.flatMap((p) => p.lpars))].sort();
    const perLpar = lpars.map((l) => `${l} ${scenario.products.filter((p) => p.lpars.includes(l)).reduce((a, p) => a + (tfp.terms.pricePerMsuHour[p.id] ?? 0) * tfp.terms.overageFrac, 0).toFixed(2)}`);
    out.push('', `overage $ per MSU-hour by LPAR (all products licensed on it): ${perLpar.join('  ')}`);
  } else {
    out.push('', table(f.products.map((p) => ({ product: p.id, lpars: p.lpars, peakR4haMsu: Math.round(p.peakMsu), peakAt: p.peakAt, charge: usd(p.charge) }))));
  }
  if (f.bills.length) out.push('', 'closed months: ' + f.bills.map((b) => `month ${b.month + 1} ${usd(b.total)}`).join('  '));
  return out.join('\n');
}

const CAPACITY_COMMANDS = new Set<string>(['ADD_CPC_ENGINES', 'SET_CPC_ENGINES', 'SET_CPC_CAPACITY', 'SET_CPC_MEMORY', 'SET_LOGICAL', 'SET_WEIGHT', 'SET_DEFINED_CAPACITY', 'SET_ABSOLUTE_CAP', 'SET_CAPACITY_GROUP', 'SET_LPAR_MEMORY', 'SET_JOB_CLASS']);

/** Hardware view as text: CPC engines and MSU, LPAR definitions, and change-desk changes with their days (and a
 *  FAILED change's refusal reason, when the refusal recorded one). */
export function capacityText(file: PlayFile): string {
  const run = file.run;
  const c = run.sim.config;
  const out = c.cpcs.map((cpc) => `${cpc.id} ${cpc.generation} capacity setting ${cpc.capacitySetting}: CP ${cpc.engines.CP} x ${msuPerCp(cpc).toFixed(0)} MSU = ${Math.round(cpc.engines.CP * msuPerCp(cpc))} MSU, zIIP ${cpc.engines.ZIIP}, ICF ${cpc.engines.ICF}, memory ${cpc.memoryGb} GB`);
  out.push(
    '',
    table(
      c.lpars.map((l) => {
        const cp = l.pools.find((p) => p.pool === (l.kind === 'CF' ? 'ICF' : 'CP'));
        const zi = l.pools.find((p) => p.pool === 'ZIIP');
        return { lpar: l.id, kind: l.kind, logicalCp: cp?.logical ?? 0, reservedCp: cp?.reserved ?? 0, weight: cp?.weight ?? 0, logicalZiip: zi?.logical ?? 0, ziipWeight: zi?.weight ?? 0, definedCapacityMsu: l.definedCapacityMsu, group: l.capacityGroup, memoryGb: l.memoryGb };
      }),
    ),
  );
  if (c.capacityGroups.length) out.push('', 'capacity groups: ' + c.capacityGroups.map((g) => `${g.id} ${g.limitMsu} MSU`).join('  '));
  out.push('', 'job classes (initiators per LPAR): ' + c.jobClasses.map((j) => `${j.jobClass} ${j.mode} ${Object.entries(j.initiators).map(([l, n]) => `${l}:${n}`).join(',')}`).join('  '));
  const changes = run.changes
    .filter((ch) => ch.commands.some((x) => CAPACITY_COMMANDS.has(x.kind)))
    .sort((a, b) => a.activateDay - b.activateDay || a.id - b.id);
  if (changes.length) {
    out.push('', 'capacity, LPAR and initiator changes from the change desk (temporary ones revert at the start of revertDay; FAILED ones changed nothing):');
    out.push(table(changes.map((ch) => ({ id: idText('change', ch.id), status: ch.status, activateDay: `D${ch.activateDay + 1}`, revertDay: ch.revertDay === null ? null : `D${ch.revertDay + 1}`, label: ch.label, ...(ch.failure ? { failure: ch.failure } : {}), capex: usd(ch.capex), opexPerDay: usd(ch.opexPerDay) }))));
  }
  return out.join('\n');
}

/** The latest batch night from SMF 30, rolled up by stream (needs the same tool as smf BATCH). */
export function batchStreamsText(file: PlayFile): string {
  const run = file.run;
  if (!hasFeature(run, SMF_FEATURE.BATCH)) return needsText(SMF_FEATURE.BATCH, 'The batch view');
  const n = batchNight(run);
  if (!n) return 'No batch jobs have ended yet.';
  const rows = [...new Set(n.jobs.map((j) => j.stream))].sort().map((s) => {
    const js = n.jobs.filter((j) => j.stream === s);
    const start = Math.min(...js.map((j) => j.startSec));
    const end = Math.max(...js.map((j) => j.endSec));
    return {
      stream: s,
      jobsEnded: js.length,
      critical: js.some((j) => j.critical),
      lpars: [...new Set(js.map((j) => j.lparId))].sort(),
      firstStart: clockText(n.dayStartTick + Math.round(start / TICK_SEC)),
      lastEnd: clockText(n.dayStartTick + Math.round(end / TICK_SEC)),
      spanMin: (end - start) / 60,
      maxQueuedMin: Math.max(...js.map((j) => j.queuedSec)) / 60,
      maxStretch: Math.max(...js.map((j) => j.stretch)),
    };
  });
  const share = n.critical?.delaySharePct;
  return [
    `batch night D${n.day + 1} (SMF 30, ended jobs only): last critical job ${n.criticalEnd ?? 'none'}`,
    share ? `critical path delay share %: ${Object.entries(share).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('  ')}` : '',
    n.critical?.abended.length ? `critical abends: ${n.critical.abended.join(' ')}` : '',
    table(rows),
    '',
    'smf BATCH has the per-job rows. maxQueuedMin: longest wait for an initiator; maxStretch: slowdown against running alone.',
  ].filter(Boolean).join('\n');
}
