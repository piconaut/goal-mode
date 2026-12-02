// Headless play CLI for agents (PROGRESS M8.9). Each call loads the run file, applies one command, saves it.
// Usage:
//   npm run play -- runs/a.json new 42 [normal|story|hard|ironman] [midwest|revenue|harbourline]
//   npm run play -- runs/a.json status | catalog | finance | capacity | batch | policy [pending] | wlmlog [system] [--grep RCVR] | mon3 [system] [--at D2 10:40] [--json] | smf DB2|CICS|BATCH|SMF113 [hour|D8 12] [--json]
//   npm run play -- runs/a.json start | advance 3 | report WLM_SUMMARY [id] | report WLM_DETAIL 312 ONLHI#1   (interval ids from status)
//   npm run play -- runs/a.json draft <optionId|none> | rca <incident> <MECHANISM> <TRIGGER> | buy <toolId>
//   npm run play -- runs/a.json rca INC<n> <MECHANISM> <TRIGGER> --evidence PIN<n>,PIN<n>   (bare numbers work too)
//   npm run play -- runs/a.json problem [list] | problem show REC<n> | problem open <workload|class|image|job> <id> --from "D2 10:00" --to "D2 12:00"
//   npm run play -- runs/a.json problem file REC<n> <MECHANISM> <TRIGGER> [--evidence PIN<n>,PIN<n>]   (RT-22 records)
//   npm run play -- runs/a.json ask <TOPIC> [workloadId] | project <id> <hours> | unpin PIN<n> | cancel CHG<n> | cod-deactivate CHG<n> | restart <JOB>
//   npm run play -- runs/a.json ops [--json]   (live operator targets and ids)
//   npm run play -- runs/a.json cancel-job <Dn> <jobname> <system> | cancel-stc <jobname> <system>
//   npm run play -- runs/a.json logoff-tso <Dn> <userid> <workload> <system> | cancel-thread <Dn> <thread-id> <workload> <system>
//   npm run play -- runs/a.json terminate-utility <Dn> <utility-id> <member> | recycle-cics <region> <system> [<region> <system> ...]
//   npm run play -- runs/a.json gateway <workload> <limit|backoff|block|off> | hsm-recall <hold|release>
//   npm run play -- runs/a.json pin WLMGL <interval id> <system> <scKey> <metric> | pin MON3 <system> <scKey> <metric> [--at D2 10:40]
//   npm run play -- runs/a.json pin CPC <lparId> PRSM_DELAY|CAPPED|LPAR_BUSY|CPC_BUSY|CAPACITY_ADJ [interval id: Partition Data; none = Monitor III now or --at] | pin DB2|CICS <hour, e.g. 10 or "D3 10"> <workloadId> <metric>
//   npm run play -- runs/a.json pin CF <cfLparId> CF_SYNC|CF_ASYNC_PCT [interval id; none = latest] | pin DASD <LCU|ALL> DASD_DISC|DASD_IOSQ|DASD_RESP [interval id; none = latest]   (RMF CF/DASD Activity)
//   npm run play -- runs/a.json pin CICS <hour> <AOR region> SOS_MIN   (SMF 110 region storage) | pin PROCU <system> <jobname> [--at "D2 10:40"]   (Monitor III job rows; a past --at is refused, as the CLI's history keeps no job rows)
//   npm run play -- runs/a.json pin BATCH <D2|2> JOB_CPU|JOB_IO|JOB_LOCK|JOB_DB2|JOB_SWAP|JOB_INIT|JOB_ABEND   (night of day D2 as labelled in smf BATCH; SMF 30)
//   npm run play -- runs/a.json activate | discard | policy-activate <name> | policy-load <name> | tfp yes|no | rcadvice [workloadId]
//   npm run play -- runs/p.json new 42 normal midwest-prologue; tutor [ack | hint | note <kind> <ref>]   (the guided prologue, PRO-02)
//   npm run play -- runs/p.json heatmap | bench CICS TN=TL10 | batch-end | scrt
//   npm run play -- runs/p.json whatif [label]   (tool WHAT_IF, in the briefing: today as planned, then with no extra changes)
//   npm run play -- runs/a.json note "why I'm doing this"   (shown in the spectator banner)
//   npm run play -- runs/a.json advance 3 --pace 2s   (one hour at a time, saving and pausing between, for spectators)
//   npm run play -- runs/a.json json '{"cmd":"change","req":{...}}'   (any PlayCommand, e.g. wlm edits)
//   npm run play -- runs/a.json plan '{"cmd":"change","req":{...}}' | plan show | plan discard | plan submit
// Monitor III history (for --at) is kept in runs/a.mon3.json beside the run file.

import { parseIdText } from '../src/game/ids';
import { PROLOGUE_SCENARIOS } from '../src/content/packs';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { DIFFICULTIES, type DifficultyId } from '../src/content/difficulty';
import { SCENARIOS } from '../src/content/scenarios';
import type { Mechanism, ProblemSubject, Trigger } from '../src/game/types';
import type { CfMetric, CpcMetric, DasdMetric, PinRequest } from '../src/game/evidence';
import type { EvidenceMetric } from '../src/content/evidence';
import type { InquiryKind } from '../src/content/inquiries';
import type { ReportKind, SmfKind } from '../src/worker/protocol';
import { writeSpectateFile } from './spectateFile';
import { decodeRunJson } from '../src/game/runFile';
import type { Mon3PinHistory } from '../src/game/mon3PinHistory';
import { SAVE_VERSION } from '../src/game/runFile';
import type { CicsTarget, Operation } from '../src/sim/core/operations';
import type { WorkAttributes } from '../src/sim/wlm/types';
import { applyPlayCommand, batchStreamsText, capacityText, catalogText, financeText, mon3Text, openPlayFile, opsText, planText, policyText, problemsText, statusText, tickOfClock, wlmLogText, type PlayCommand, type PlayFile } from './playCore';

// Piping into head closes stdout early; that is not an error.
process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EPIPE') process.exit(0); throw e; });

const argv = process.argv.slice(2);
const paceAt = argv.indexOf('--pace');
const paceMs = paceAt >= 0 ? parseFloat(argv.splice(paceAt, 2)[1] ?? '2') * 1000 : 0;
// --at D2 10:40 (or 'D2 10:40', or D2 Tue 10:40): the tokens up to the one holding the time.
const atAt = argv.indexOf('--at');
let at: string | undefined;
if (atAt >= 0) {
  let n = 1;
  while (atAt + n < argv.length && !argv[atAt + n]!.includes(':') && n < 3) n++;
  at = argv.splice(atAt, n + 1).slice(1).join(' ');
}
const jsonAt = argv.indexOf('--json');
const json = jsonAt >= 2 && argv[1] !== 'json' ? argv.splice(jsonAt, 1).length > 0 : false;
const [path, verb, ...rest] = argv;
if (!path || !verb) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'));
  process.exit(1);
}

function pinCommand(a: string[]): PlayCommand {
  const req = pinRequest(a);
  return req.source === 'WLMGL' || ((req.source === 'CPC' || req.source === 'CF' || req.source === 'DASD') && req.index !== undefined)
    ? { cmd: 'pin', req, intervalId: req.index }
    : { cmd: 'pin', req, ...(at !== undefined ? { at } : {}) };
}

const CPC_METRICS: readonly CpcMetric[] = ['PRSM_DELAY', 'CAPPED', 'LPAR_BUSY', 'CPC_BUSY', 'CAPACITY_ADJ'];
const CF_METRICS: readonly CfMetric[] = ['CF_SYNC', 'CF_ASYNC_PCT'];
const DASD_METRICS: readonly DasdMetric[] = ['DASD_DISC', 'DASD_IOSQ', 'DASD_RESP'];

function pinRequest(a: string[]): PinRequest {
  const src = (a[0] ?? '').toUpperCase();
  if (src === 'WLMGL') return { source: 'WLMGL', index: Number(a[1]), system: a[2] ?? '*PLEX', scKey: a[3] ?? '', metric: a[4] as EvidenceMetric };
  if (src === 'MON3') return { source: 'MON3', system: a[1] ?? '', scKey: a[2] ?? '', metric: a[3] as EvidenceMetric, ...(a[4] ? { jobname: a[4] } : {}) };
  if (src === 'CPC') {
    const metric = (a[2] ?? 'PRSM_DELAY').toUpperCase() as CpcMetric;
    if (!CPC_METRICS.includes(metric)) throw new Error(`CPC metric: ${CPC_METRICS.join(' | ')}`);
    return { source: 'CPC', lparId: a[1] ?? '', metric, ...(a[3] !== undefined ? { index: Number(a[3]) } : {}) };
  }
  if (src === 'CF') {
    const metric = (a[2] ?? 'CF_SYNC').toUpperCase() as CfMetric;
    if (!CF_METRICS.includes(metric)) throw new Error(`CF metric: ${CF_METRICS.join(' | ')}`);
    return { source: 'CF', cfLparId: a[1] ?? '', metric, ...(a[3] !== undefined ? { index: Number(a[3]) } : {}) };
  }
  if (src === 'DASD') {
    const metric = (a[2] ?? 'DASD_DISC').toUpperCase() as DasdMetric;
    if (!DASD_METRICS.includes(metric)) throw new Error(`DASD metric: ${DASD_METRICS.join(' | ')}`);
    return { source: 'DASD', lcuId: a[1] ?? 'ALL', metric, ...(a[3] !== undefined ? { index: Number(a[3]) } : {}) };
  }
  if (src === 'DB2' || src === 'CICS') {
    // `pin CICS <hour> <region> SOS_MIN` names the region storage row, not a transaction row (RT-11).
    if (String(a[3] ?? '').toUpperCase() === 'SOS_MIN') return { source: 'CICS_STORAGE', hour: a[1] ?? '', region: a[2] ?? '' };
    return { source: src, hour: a[1] ?? '', workloadId: a[2] ?? '', metric: a[3] as EvidenceMetric };
  }
  if (src === 'DB2_BLOCKERS') {
    const holderType = a.slice(2).join(' ').toUpperCase();
    if (holderType === 'CS READ CLAIM' || holderType === 'RR READ CLAIM' || holderType === 'CURSOR LOCK' || holderType === 'REPEATABLE READ LOCK') {
      return { source: 'DB2_BLOCKERS', member: a[1] ?? '', holderType };
    }
    throw new Error('pin DB2_BLOCKERS <member> <type from the snapshot>');
  }
  if (src === 'DB2_STATS') {
    return { source: 'DB2_STATS', hour: a[1] ?? '', lparId: a[2] ?? '', metric: a[3] as EvidenceMetric };
  }
  if (src === 'PROCU') return { source: 'PROCU', system: a[1] ?? '', jobname: a[2] ?? '' };
  if (src === 'BATCH') return { source: 'BATCH', day: Number(String(a[1] ?? '').replace(/^D/i, '')) - 1, metric: a[2] as EvidenceMetric };
  throw new Error('pin source: WLMGL | MON3 | CPC | CF | DASD | DB2 | CICS | DB2_STATS | DB2_BLOCKERS | PROCU | BATCH');
}

/** wlmlog [system] [--grep text] */
function wlmLogOpts(a: string[]): { system?: string; grep?: string } {
  const gi = a.indexOf('--grep');
  const grep = gi >= 0 ? a.slice(gi + 1).join(' ') : undefined;
  const system = a[0] && a[0] !== '--grep' ? a[0] : undefined;
  return { ...(system ? { system } : {}), ...(grep ? { grep } : {}) };
}

type ReadOnly = 'status' | 'catalog' | 'mon3' | 'policy' | 'wlmlog' | 'finance' | 'capacity' | 'batch' | 'problem' | 'ops' | 'plan-show';

function flagValue(a: string[], name: string): string | undefined {
  const i = a.indexOf(name);
  return i >= 0 ? a[i + 1] : undefined;
}

function problemSubject(kind: string, id: string): ProblemSubject {
  const k = kind.toUpperCase();
  if (k !== 'WORKLOAD' && k !== 'CLASS' && k !== 'IMAGE' && k !== 'JOB') throw new Error('problem subject kind: workload | class | image | job');
  if (!id) throw new Error(`problem ${kind} needs an id, e.g. workload RBANK, class ONLHI#1, image PROD1, job CICSXLOG`);
  return { kind: k, id } as ProblemSubject;
}

function problemCommand(a: string[]): PlayCommand {
  if (a[0] === 'open') {
    const subject = problemSubject(a[1] ?? '', a[2] ?? '');
    const from = flagValue(a, '--from');
    const to = flagValue(a, '--to');
    if (!from || !to) throw new Error('usage: problem open <workload|class|image|job> <id> --from "D2 10:00" --to "D2 12:00"');
    const fromTick = tickOfClock(from);
    const toTick = tickOfClock(to);
    if (fromTick === null || toTick === null) throw new Error('--from/--to take a clock like "D2 10:00"');
    return { cmd: 'problem-open', subject, fromTick, toTick };
  }
  if (a[0] === 'file') {
    const ev = a.indexOf('--evidence');
    return {
      cmd: 'problem-file',
      recordId: parseIdText('record', a[1] ?? ''),
      mechanism: (a[2] ?? '') as Mechanism,
      trigger: (a[3] ?? '') as Trigger,
      evidenceIds: ev >= 0 ? (a[ev + 1] ?? '').split(',').filter(Boolean).map((x) => parseIdText('pin', x)) : [],
    };
  }
  throw new Error('usage: problem [list] | problem show REC1 | problem open <kind> <id> --from "D2 10:00" --to "D2 12:00" | problem file REC1 <MECHANISM> <TRIGGER> [--evidence PIN1,PIN2]');
}

function operationDay(arg: string): number {
  const day = Number(/^D([1-9]\d*)$/i.exec(arg)?.[1]);
  if (!Number.isSafeInteger(day)) throw new Error('Use a day like D1 from ops.');
  return day - 1;
}

type OperationVerb = 'cancel-job' | 'cancel-stc' | 'logoff-tso' | 'cancel-thread' | 'terminate-utility' | 'recycle-cics' | 'gateway' | 'hsm-recall';

function operatorRequest(verb: OperationVerb, args: string[]): Operation {
  const [first = '', second = '', third = '', fourth = ''] = args;
  switch (verb) {
    case 'cancel-job':
      if (args.length !== 3) throw new Error('usage: cancel-job <Dn> <jobname> <system>');
      return { kind: 'CANCEL_JOB', day: operationDay(first), jobname: second, lparId: third };
    case 'cancel-stc':
      if (args.length !== 2) throw new Error('usage: cancel-stc <jobname> <system>');
      return { kind: 'CANCEL_ADDRESS_SPACE', jobname: first, lparId: second };
    case 'logoff-tso':
    case 'cancel-thread': {
      if (args.length !== 4) throw new Error(`usage: ${verb} <Dn> <id> <workload> <system>`);
      const kind = verb === 'logoff-tso' ? 'TSO_USER' : 'DDF_THREAD';
      return { kind: 'CANCEL_SESSION', target: { kind, day: operationDay(first), id: second, workloadId: third, lparId: fourth } };
    }
    case 'terminate-utility':
      if (args.length !== 3) throw new Error('usage: terminate-utility <Dn> <utility-id> <member>');
      return { kind: 'TERM_UTILITY', day: operationDay(first), id: second, member: third };
    case 'recycle-cics': {
      if (!args.length || args.length % 2 !== 0) throw new Error('usage: recycle-cics <region> <system> [<region> <system> ...]');
      const targets: CicsTarget[] = [];
      for (let i = 0; i < args.length; i += 2) targets.push({ name: args[i]!, lparId: args[i + 1]! });
      return { kind: 'RECYCLE_CICS', targets };
    }
    case 'gateway': {
      const mode = second.toUpperCase();
      if (args.length !== 2 || (mode !== 'LIMIT' && mode !== 'BACKOFF' && mode !== 'BLOCK' && mode !== 'OFF')) {
        throw new Error('usage: gateway <workload> <limit|backoff|block|off>');
      }
      return { kind: 'SET_GATEWAY', workloadId: first, mode: mode === 'OFF' ? null : mode };
    }
    case 'hsm-recall': {
      const action = first.toLowerCase();
      if (args.length !== 1 || (action !== 'hold' && action !== 'release')) throw new Error('usage: hsm-recall <hold|release>');
      return { kind: 'HOLD_HSM_RECALL', held: action === 'hold' };
    }
  }
}

function parse(): PlayCommand | ReadOnly {
  switch (verb) {
    case 'status': return 'status';
    case 'catalog': return 'catalog';
    case 'mon3': return 'mon3';
    case 'policy': return 'policy';
    case 'wlmlog': return 'wlmlog';
    case 'finance': return 'finance';
    case 'capacity': return 'capacity';
    case 'batch': return 'batch';
    case 'heatmap': case 'scrt': case 'batch-end': return { cmd: verb };
    case 'bench': {
      const [subsystem = '', ...attrs] = rest;
      const qualifiers = attrs.map((field) => {
        const equals = field.indexOf('=');
        if (equals < 1) throw new Error('Bench qualifiers use name=value, for example TN=TL10.');
        return [field.slice(0, equals).toUpperCase(), field.slice(equals + 1)];
      });
      return { cmd: 'bench', work: { subsystem: subsystem.toUpperCase(), ...Object.fromEntries(qualifiers) } as WorkAttributes };
    }
    case 'ops': return 'ops';
    case 'problem': return rest.length === 0 || rest[0] === 'list' || rest[0] === 'show' ? 'problem' : problemCommand(rest);
    case 'smf': return { cmd: 'smf', kind: (rest[0] ?? 'DB2').toUpperCase() as SmfKind, ...(rest.length > 1 ? { hour: rest.slice(1).join(' ') } : {}), ...(json ? { json } : {}) };
    case 'new': {
      const seed = Number(rest[0] ?? 42), difficulty = (rest[1] ?? 'normal').toUpperCase(), scenario = rest[2];
      const usage = 'usage: new <seed> [normal|story|hard|ironman] [midwest|revenue|harbourline|midwest-prologue]';
      if (!Number.isInteger(seed)) throw new Error(`Seed must be a whole number, got "${rest[0]}"; ${usage}`);
      if (!(difficulty in DIFFICULTIES)) throw new Error(`Unknown difficulty "${rest[1]}"; ${usage}`);
      if (scenario && !(scenario in SCENARIOS) && !(scenario in PROLOGUE_SCENARIOS)) throw new Error(`Unknown scenario "${scenario}"; ${usage}`);
      return { cmd: 'new', seed, difficulty: difficulty as DifficultyId, ...(scenario ? { scenario } : {}) };
    }
    case 'start': return { cmd: 'start' };
    case 'tutor': {
      if (rest.length === 0) return { cmd: 'tutor' };
      if (rest[0] === 'ack' || rest[0] === 'hint') return { cmd: 'tutor', action: rest[0] };
      if (rest[0] === 'note' && rest[1] && rest[2]) return { cmd: 'tutor', action: 'note', kind: rest[1], ref: rest.slice(2).join(' ') };
      throw new Error('usage: tutor [ack | hint | note <kind> <ref>]');
    }
    case 'advance': return { cmd: 'advance', hours: Number(rest[0] ?? 1) };
    case 'note': return { cmd: 'note', text: rest.join(' ') };
    case 'draft': return { cmd: 'draft', optionId: rest[0] && rest[0] !== 'none' ? rest[0] : null };
    case 'rca': {
      const ev = rest.indexOf('--evidence');
      const trigger = (rest[2] ?? '') as Trigger;
      return { cmd: 'rca', incidentId: parseIdText('incident', rest[0] ?? ''), mechanism: rest[1] as Mechanism, trigger, evidenceIds: ev >= 0 ? (rest[ev + 1] ?? '').split(',').filter(Boolean).map((x) => parseIdText('pin', x)) : [] };
    }
    case 'reply': return { cmd: 'reply', eventUid: rest[0] ?? '' };
    case 'ask': return { cmd: 'ask', topic: (rest[0] ?? '').toUpperCase() as InquiryKind, workloadId: rest[1] ?? null };
    case 'project': return { cmd: 'project', id: rest[0] ?? '', hours: Number(rest[1] ?? 1) };
    case 'unpin': return { cmd: 'unpin', id: parseIdText('pin', rest[0] ?? '') };
    case 'restart': return { cmd: 'restart', name: rest[0] ?? '' };
    case 'cancel': return { cmd: 'cancel', changeId: parseIdText('change', rest[0] ?? '') };
    case 'cancel-job':
    case 'cancel-stc':
    case 'logoff-tso':
    case 'cancel-thread':
    case 'terminate-utility':
    case 'recycle-cics':
    case 'gateway':
    case 'hsm-recall': return { cmd: 'operation', op: operatorRequest(verb, rest) };
    case 'cod-deactivate': return { cmd: 'cod-deactivate', changeId: parseIdText('change', rest[0] ?? '') };
    case 'pin': return pinCommand(rest);
    case 'buy': return { cmd: 'buy', toolId: rest[0] ?? '' };
    case 'activate': return { cmd: 'activate' };
    case 'policy-activate': return { cmd: 'policy-activate', name: rest[0] ?? '' };
    case 'policy-load': return { cmd: 'policy-load', name: rest[0] ?? '' };
    case 'rcadvice': return { cmd: 'rcadvice', workloadId: rest[0] ?? null };
    case 'discard': return { cmd: 'discard' };
    case 'tfp': return { cmd: 'tfp', accept: rest[0] === 'yes' };
    case 'report': return { cmd: 'report', kind: (rest[0] ?? 'WLM_SUMMARY') as ReportKind, id: rest[1] !== undefined ? Number(rest[1]) : undefined, scKey: rest[2], system: rest[3] };
    case 'whatif': return { cmd: 'whatif', label: rest.join(' ').trim() || 'no extra changes' };
    case 'plan': {
      if (rest.length === 1) {
        if (rest[0] === 'show') return 'plan-show';
        if (rest[0] === 'discard') return { cmd: 'plan-discard' };
        if (rest[0] === 'submit') return { cmd: 'plan-submit' };
      }
      const payload = rest.join(' ').trim();
      if (payload.startsWith('{')) {
        const change = JSON.parse(payload) as PlayCommand;
        if (change.cmd === 'change') return { cmd: 'plan-stage', req: change.req };
      }
      throw new Error(`usage: plan '{"cmd":"change","req":{...}}' | plan show | plan discard | plan submit`);
    }
    case 'json': return JSON.parse(rest.join(' ')) as PlayCommand;
    default: throw new Error(`Unknown verb ${verb}`);
  }
}

let c: PlayCommand | ReadOnly;
try {
  c = parse();
} catch (e) {
  console.log((e as Error).message);
  process.exit(2);
}
const isNew = typeof c === 'object' && c.cmd === 'new';
if (!isNew && !existsSync(path)) throw new Error(`${path} does not exist; start with: new <seed>`);
const mon3Path = path.replace(/\.json$/, '') + '.mon3.json';
let file: PlayFile | null;
try {
  file = isNew ? null : openPlayFile(readFileSync(path, 'utf8'));
} catch (e) {
  // A file of another save version (or damaged JSON): one line, not a stack trace.
  console.log(`REFUSED: ${(e as Error).message}`);
  process.exit(2);
}
const mon3Loaded = file && existsSync(mon3Path) ? decodeRunJson<Mon3PinHistory>(readFileSync(mon3Path, 'utf8')) : undefined;
if (file && mon3Loaded) file = { ...file, mon3: mon3Loaded };
if (typeof c === 'string') {
  const readOnly: Record<Exclude<ReadOnly, 'mon3'>, () => string> = {
    status: () => statusText(file!),
    catalog: () => catalogText(file!),
    policy: () => policyText(file!, rest[0] === 'pending'),
    wlmlog: () => wlmLogText(file!, wlmLogOpts(rest)),
    finance: () => financeText(file!),
    capacity: () => capacityText(file!),
    batch: () => batchStreamsText(file!),
    ops: () => opsText(file!, json),
    'plan-show': () => planText(file!),
    problem: () => rest[0] === 'show' && rest[1] === undefined ? 'usage: problem show REC1' : problemsText(file!, rest[0] === 'show' ? parseIdText('record', rest[1]!) : undefined),
  };
  console.log(c === 'mon3' ? mon3Text(file!, { system: rest[0], json, at }) : readOnly[c]());
} else {
  // --pace: advance one hour at a time, saving after each so a spectator sees every step (same end state).
  const steps: PlayCommand[] = paceMs > 0 && c.cmd === 'advance' ? Array.from({ length: Math.max(1, Math.min(24, Math.floor(c.hours))) }, () => ({ cmd: 'advance', hours: 1 })) : [c];
  let res = { file: file ?? ({ version: SAVE_VERSION, log: [] } as never), ok: true, text: '' };
  for (const [i, step] of steps.entries()) {
    if (i > 0 && (res.file.run.phase !== 'LIVE' || !res.ok || res.text.includes('\nSTOPPED:'))) break;
    if (i > 0) await new Promise((r) => setTimeout(r, paceMs));
    const prev = res.file;
    res = applyPlayCommand(prev, step);
    if (res.file !== prev) {
      // The run file stays small for the spectator's poll; the history goes beside it, only when it changed.
      const { mon3, ...runFile } = res.file;
      writeSpectateFile(path, runFile);
      if (mon3 && mon3 !== prev.mon3) writeSpectateFile(mon3Path, mon3);
      else if (!mon3 && step.cmd === 'new') rmSync(mon3Path, { force: true });
    }
    if (steps.length > 1) console.log(res.ok ? res.text : `REFUSED: ${res.text}`);
  }
  file = res.file;
  if (steps.length === 1) console.log(res.ok ? res.text : `REFUSED: ${res.text}`);
  if (res.ok && c.cmd !== 'report' && c.cmd !== 'smf' && c.cmd !== 'note' && c.cmd !== 'pin' && c.cmd !== 'unpin' && c.cmd !== 'plan-stage' && c.cmd !== 'plan-discard'
    && c.cmd !== 'heatmap' && c.cmd !== 'bench' && c.cmd !== 'scrt' && c.cmd !== 'batch-end') console.log('\n' + statusText(file));
  process.exitCode = res.ok ? 0 : 2;
}
