// Postprocessor-style text renderers for RMF interval records. Layouts evoke the real
// WLMGL / CPU Activity / Partition Data / CF / DASD reports without copying them exactly.

import type { ProductDef } from '../../content/pricing';
import { CF_LOCK_CONTENTION } from '../../content/cf';
import { billLines, type CostState } from '../cost/mlc';
import { clockAt, pad2 } from '../core/clock';
import { BUCKET_BOUNDS } from '../wlm/goals';
import { workManagerStatePct, type WorkManagerState } from '../wlm/reporting';
import type { RmfInterval, WlmRecord } from './rmf';

// Space padding to a fixed width: `padLeft` right-aligns, `padRight` left-aligns (not `pad2`, which zero-pads).
const padLeft = (s: string | number, n: number) => String(s).padStart(n);
const padRight = (s: string | number, n: number) => String(s).padEnd(n);
const f = (x: number | null | undefined, d = 1, n = 6) => padLeft(x === null || x === undefined ? '-' : x.toFixed(d), n);

function stamp(tick: number): string {
  const c = clockAt(tick);
  const h = Math.floor(c.hourOfDay);
  const m = Math.round((c.hourOfDay - h) * 60);
  return `DAY ${pad2(c.day + 1)}  TIME ${pad2(h)}.${pad2(m % 60)}.00`;
}

function header(title: string, iv: RmfInterval): string[] {
  const mins = Math.floor(iv.intervalSec / 60);
  return [
    ''.padEnd(30) + title.split('').join(' '),
    `z/OS V3R1        SYSPLEX PLEXP1     ${stamp(iv.startTick)}   INTERVAL ${pad2(mins)}.00.000   MODE = GOAL`,
    `                 RPT VERSION V3R1 RMF   POLICY=${iv.policy}`,
    '',
  ];
}


/** WLMGL columns: header labels are right-aligned to the same widths as the values, so they line up. */
interface Col {
  w: number;
  h1: string;
  h2: string;
  v: (r: WlmRecord) => string;
  left?: boolean;
}
const WLM_COLS: Col[] = [
  { w: 9, h1: 'SERVICE', h2: 'CLASS', left: true, v: (r) => r.serviceClass },
  { w: 3, h1: 'PER', h2: '', v: (r) => String(r.reportClass ? '-' : r.period) },
  { w: 3, h1: 'IMP', h2: '', v: (r) => String(r.importance ?? '-') },
  { w: 25, h1: ' GOAL', h2: '', left: true, v: (r) => ` ${r.goalText}` },
  { w: 7, h1: 'ACTUAL', h2: 'RESP', v: (r) => (r.avgRtSec === null ? '-' : r.avgRtSec < 10 ? r.avgRtSec.toFixed(3) : r.avgRtSec.toFixed(1)) },
  // TRANS-TIME QUEUED (RMF Report Analysis 3.1 PDF p.531 (printed 491)): the initiator wait inside ACTUAL, from
  // R723CQDT. `== null`: rows in a save from before RF-13 carry no such field.
  { w: 7, h1: 'QUEUED', h2: '', v: (r) => (r.avgQueueSec == null ? '-' : r.avgQueueSec < 10 ? r.avgQueueSec.toFixed(3) : r.avgQueueSec.toFixed(1)) },
  { w: 6, h1: 'EX', h2: 'VEL%', v: (r) => fmt(r.execVelocity, 1) },
  { w: 6, h1: 'PERF', h2: 'INDX', v: (r) => fmt(r.pi, 2) },
  { w: 9, h1: 'ENDED', h2: '', v: (r) => String(Math.round(r.ended)) },
  { w: 8, h1: 'END/S', h2: '', v: (r) => fmt(r.endPerSec, 1) },
  { w: 6, h1: '', h2: 'CP', v: (r) => fmt(r.applCpPct, 1) },
  { w: 6, h1: '', h2: 'IIPCP', v: (r) => fmt(r.applIipcpPct, 1) },
  { w: 6, h1: '', h2: 'IIP', v: (r) => fmt(r.applIipPct, 1) },
  { w: 4, h1: '', h2: 'CPU', v: (r) => fmt(r.usingPct.cpu, 0) },
  { w: 4, h1: '', h2: 'IIP', v: (r) => fmt(r.usingPct.ziip, 0) },
  { w: 4, h1: '', h2: 'I/O', v: (r) => fmt(r.usingPct.io, 0) },
  { w: 4, h1: '', h2: 'CPU', v: (r) => fmt(r.delayPct.cpu, 0) },
  { w: 4, h1: '', h2: 'IIP', v: (r) => fmt(r.delayPct.ziip, 0) },
  { w: 4, h1: '', h2: 'I/O', v: (r) => fmt(r.delayPct.io, 0) },
  { w: 4, h1: '', h2: 'STO', v: (r) => fmt(r.delayPct.storage, 0) },
  { w: 5, h1: '', h2: 'QMPL', v: (r) => fmt(r.delayPct.queue ?? 0, 0) },
  { w: 4, h1: '', h2: 'CAP', v: (r) => fmt(r.delayPct.cap, 0) },
  { w: 4, h1: '', h2: 'OTH', v: (r) => fmt(r.delayPct.other, 0) },
];
/** Group headings over runs of columns (by index, inclusive). */
const WLM_GROUPS: { from: number; to: number; label: string }[] = [
  { from: 10, to: 12, label: 'APPL %' },
  { from: 13, to: 15, label: 'USING %' },
  { from: 16, to: 21, label: 'DELAY %' },
];
const fmt = (x: number | null | undefined, d: number) => (x === null || x === undefined ? '-' : x.toFixed(d));
const cell = (c: Col, s: string) => (c.left ? padRight(s, c.w) : padLeft(s, c.w)).slice(0, Math.max(c.w, s.length));

function wlmRow(r: WlmRecord): string {
  // A CICS region class has no resource samples (EX VEL% and APPL%/USING%/DELAY%), but its transaction times stand.
  return WLM_COLS.map((c, i) => cell(c, r.resourceSamples === false && (i === 6 || i >= 10) ? '-' : c.v(r))).join(' ');
}

/** Two header lines whose labels sit over their columns; group labels are centred in dashes. */
export function wlmHeader(first: 'SERVICE' | 'REPORT'): string[] {
  const starts: number[] = [];
  let x = 0;
  for (const c of WLM_COLS) {
    starts.push(x);
    x += c.w + 1;
  }
  const line1 = Array.from({ length: x }, () => ' ');
  const put = (line: string[], at: number, text: string) => text.split('').forEach((ch, i) => (line[at + i] = ch));
  WLM_COLS.forEach((c, i) => {
    const h = i === 0 ? first : c.h1;
    if (h) put(line1, c.left ? starts[i]! : starts[i]! + c.w - h.length, h);
  });
  for (const g of WLM_GROUPS) {
    const a = starts[g.from]!;
    const b = starts[g.to]! + WLM_COLS[g.to]!.w;
    const text = ` ${g.label} `;
    const dashes = b - a - text.length;
    put(line1, a, '-'.repeat(Math.floor(dashes / 2)) + text + '-'.repeat(Math.ceil(dashes / 2)));
  }
  const line2 = WLM_COLS.map((c) => cell(c, c.h2)).join(' ');
  return [line1.join('').trimEnd(), line2.trimEnd()];
}

export function renderWlmSummary(iv: RmfInterval, system = '*PLEX'): string {
  const rows = iv.wlm
    .filter((r) => r.lparId === system)
    .sort((a, b) => (a.importance ?? 0) - (b.importance ?? 0) || a.scKey.localeCompare(b.scKey));
  const out = header('WORKLOAD ACTIVITY', iv);
  out.push(`REPORT BY: SYSTEM=${system}   (SERVICE CLASS PERIODS)`);
  out.push('');
  out.push(...wlmHeader('SERVICE'));
  for (const r of rows) out.push(wlmRow(r));
  // A CICS region managed to the transactions' goals (Manage Region Using Goals Of = TRANSACTION) is managed as
  // the server for the classes it serves: its own service class's goal is not used (WLM Planning p.120, p.122-123).
  // Under REGION or BOTH the region is managed to its own class's goal, so there is nothing to say.
  const servedBy = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.workManager?.managedToTxn) continue;
    for (const k of r.workManager.regionKeys) {
      const set = servedBy.get(k) ?? new Set<string>();
      set.add(r.scKey);
      servedBy.set(k, set);
    }
  }
  for (const [region, served] of servedBy) {
    if (!rows.some((r) => r.scKey === region)) continue;
    out.push('', `${region} RUNS AS A CICS TRANSACTION SERVER: WLM MANAGES THE REGION TO THE GOALS OF ${[...served].sort().join(', ')} (TRANSACTION MODE), NOT TO THIS CLASS'S OWN GOAL (WLM PLANNING p.120, p.122-123).`);
  }
  const rcRows = (iv.wlmRc ?? []).filter((r) => r.lparId === system).sort((a, b) => a.scKey.localeCompare(b.scKey));
  if (rcRows.length > 0) {
    out.push('', `REPORT BY: SYSTEM=${system}   (REPORT CLASSES; GOAL AND PI ONLY FOR HOMOGENEOUS CLASSES)`, '');
    out.push(...wlmHeader('REPORT'));
    for (const r of rcRows) out.push(wlmRow(r));
    out.push('', 'SERVICE CLASS PERIODS PER REPORT CLASS');
    for (const r of rcRows) out.push(`${padRight(r.serviceClass, 9)} ${(r.members ?? []).join(', ')}`);
  }
  for (const r of [...rows, ...rcRows]) if (r.workManager) out.push('', `${r.scKey}${r.reportClass ? ' (REPORT CLASS)' : ''}`, ...workManagerLines(r));
  return out.join('\n');
}

function workManagerLines(r: WlmRecord): string[] {
  const w = r.workManager!;
  const pct = (state: WorkManagerState) => {
    const v = workManagerStatePct(w, state);
    return padLeft(v === null ? '-' : v.toFixed(1), 7);
  };
  // RMF Report Analysis p.536–537 column order; CONV, DIST, LOCAL, SYSPL, REMOT and TIMER are not modelled.
  const cols = ['ACTIVE*', 'READY', 'IDLE', 'LOCK', 'I/O', 'CONV', 'PROD', 'MISC'];
  const vals = [pct('active'), pct('ready'), padLeft('-', 7), pct('lock'), pct('io'), padLeft('-', 7), pct('prod'), pct('misc')];
  return [
    'WORK MANAGER STATES: STATE SAMPLES BREAKDOWN (%) (ESTIMATED)',
    `${''.padEnd(10)}${''.padEnd(24)}${'-'.repeat(14)}WAITING FOR${'-'.repeat(15)}`,
    `${padRight('SUB  TYPE', 10)}${cols.map((c) => padLeft(c, 7)).join(' ')}`,
    `${padRight('CICS EXE', 10)}${vals.join(' ')}`,
    'CICS BTE (BEGIN-TO-END/TOR): NOT MODELLED; EXE RESPONSE-TIME COVERAGE NOT MODELLED',
    '* ACTIVE COMBINES SUB/APPL; IDLE TASK POPULATIONS NOT MODELLED. READY ESTIMATES CICS QR DISPATCH WAITS.',
    `RESOURCE USAGE AND USING/DELAY SAMPLES: REGION CLASSES ${w.regionKeys.join(', ')}`,
  ];
}

export function renderWlmDetail(iv: RmfInterval, scKey: string, system = '*PLEX'): string {
  const r = iv.wlm.find((x) => x.lparId === system && x.scKey === scKey) ?? iv.wlmRc?.find((x) => x.lparId === system && x.scKey === scKey);
  const out = header('WORKLOAD ACTIVITY', iv);
  if (!r) return [...out, `NO DATA FOR ${scKey} ON ${system}`].join('\n');
  out.push(
    r.reportClass
      ? `REPORT BY: REPORT CLASS=${r.serviceClass}  SERVICE CLASS PERIODS=${(r.members ?? []).join(',')}  SYSTEM=${system}`
      : `REPORT BY: SERVICE CLASS=${r.serviceClass}  PERIOD=${r.period}  IMPORTANCE=${r.importance ?? '-'}  SYSTEM=${system}`,
  );
  out.push(`GOAL: ${r.goalText}`);
  out.push('');
  out.push(`-TRANSACTIONS-   ENDED ${Math.round(r.ended)}   END/S ${r.endPerSec.toFixed(2)}   FAILED ${Math.round(r.failed)}`);
  out.push(`ACTUAL RESP ${r.avgRtSec === null ? '-' : r.avgRtSec.toFixed(4) + 's'}   QUEUED ${r.avgQueueSec == null ? '-' : r.avgQueueSec.toFixed(4) + 's'}   EX VEL% ${f(r.execVelocity, 1, 0)}   PERF INDX ${f(r.pi, 2, 0)}`);
  if (r.resourceSamples !== false) {
    out.push(`APPL% CP ${r.applCpPct.toFixed(1)}  IIPCP ${r.applIipcpPct.toFixed(1)}  IIP ${r.applIipPct.toFixed(1)}`);
    out.push(
      `USING% CPU ${r.usingPct.cpu.toFixed(1)} IIP ${r.usingPct.ziip.toFixed(1)} I/O ${r.usingPct.io.toFixed(1)}   ` +
        `DELAY% CPU ${r.delayPct.cpu.toFixed(1)} IIP ${r.delayPct.ziip.toFixed(1)} I/O ${r.delayPct.io.toFixed(1)} STO ${r.delayPct.storage.toFixed(1)} QMPL ${(r.delayPct.queue ?? 0).toFixed(1)} CAP ${r.delayPct.cap.toFixed(1)} UNK ${r.delayPct.other.toFixed(1)}`,
    );
  }
  if (r.workManager) out.push(...workManagerLines(r));
  // Region classes doing work for transactions classified elsewhere (RMF Report Analysis p.525, p.536).
  const served = r.reportClass ? [] : iv.wlm.filter((x) => x.lparId === system && x.workManager?.regionKeys.includes(r.scKey)).map((x) => x.serviceClass);
  if (served.length > 0) out.push('', `SERVICE CLASSES BEING SERVED: ${[...new Set(served)].sort().join(' ')}`);
  const total = r.buckets.reduce((a, b) => a + b, 0);
  if (total > 0 && r.goalText.includes('<')) {
    const goalSec = Number(/< ([\d.]+)s/.exec(r.goalText)?.[1] ?? 0);
    out.push('');
    out.push('            ----------RESPONSE TIME DISTRIBUTION----------');
    out.push('  ----TIME----    --NUMBER OF TRANSACTIONS--   -------PERCENT-------  0    20   40   60   80  100');
    out.push('  HH.MM.SS.TTT     CUM TOTAL     IN BUCKET      CUM TOTAL  IN BUCKET  |....|....|....|....|....|');
    let cum = 0;
    r.buckets.forEach((b, i) => {
      cum += b;
      const bound = BUCKET_BOUNDS[i]!;
      const label = bound === Infinity ? `> ${hms(4 * goalSec)}` : `${i === 0 ? '< ' : '<='}${hms(bound * goalSec)}`;
      const pctIn = (100 * b) / total;
      out.push(
        `${padRight(label, 16)}${padLeft(Math.round(cum), 12)}${padLeft(Math.round(b), 14)}${f((100 * cum) / total, 1, 13)}${f(pctIn, 1, 11)}  ${'>'.repeat(Math.round(pctIn / 4))}`,
      );
    });
  }
  return out.join('\n');
}

function hms(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${pad2(h)}.${pad2(m)}.${s.toFixed(3).padStart(6, '0')}`;
}

export function renderPartitionData(iv: RmfInterval): string {
  const out = header('PARTITION DATA REPORT', iv);
  for (const c of iv.cpcBusy) {
    out.push(`CPC ${c.cpcId}  ${padRight(c.pool, 4)} PHYSICAL BUSY ${c.physicalBusyPct.toFixed(1)}%`);
  }
  out.push('');
  // A member's capacity-group view is printed only when some image is in a group (RF-08): the group's unused
  // four-hour average (`AVAILABLE`, negative while the group caps the image) and the limit, flagged `*` when the
  // member joined under four hours ago. Images in no group keep the report byte-identical.
  // APPROX: real RMF prints GROUP NAME, LIMIT and AVAILABLE once, in the report header for the measured partition
  // (RMF Report Analysis 3.1 PDF p.400 (printed 360)); this report covers every image, so they are per-row columns.
  const grouped = iv.cpu.some((r) => r.group !== undefined);
  const groupHead = grouped ? ' ' + padRight('GROUP', 6) + ' ' + padLeft('LIMIT', 7) + ' ' + padLeft('AVAIL', 7) : '';
  // APPROX: the ABS CAP column's name and place; the real report's layout for absolute capping is an open question.
  out.push(`NAME      WGT  LCPS  POLARITY        PHYS ENG LPAR BUSY%  MVS BUSY%  LPAR MGMT%  PR/SM DLY%     WLM%  MSU AVG   R4HA   DEF CAP  ABS CAP${groupHead}  zIIP ENG`);
  for (const r of iv.cpu.filter((x) => x.logicalCps > 0)) {
    const grp = grouped
      ? [
          ' ' + padRight(r.group ?? '-', 6),
          padLeft(r.groupLimitMsu !== undefined ? `${r.groupLimitMsu}${r.groupLimitNew ? '*' : ''}` : '-', 7),
          padLeft(r.groupAvailableMsu !== undefined ? r.groupAvailableMsu.toFixed(0) : '-', 7),
        ].join(' ')
      : '';
    out.push(
      [
        padRight(r.lparId, 8),
        padLeft(r.weight, 4),
        padLeft(r.logicalCps, 5),
        ' ' + padRight(r.polarity, 14),
        f(r.physicalEngines, 2, 9),
        f(r.logicalBusyPct, 1, 10),
        f(r.mvsBusyPct, 1, 10),
        f(r.overheadPct, 2, 11),
        f(r.prsmDelayPct, 1, 11),
        f(r.wlmCappingPct ?? 0, 1, 8),
        f(r.msuAvg, 0, 8),
        f(r.r4ha, 0, 7),
        padLeft(r.definedCapacityMsu ?? '-', 8),
        padLeft(r.absoluteCapEngines != null ? r.absoluteCapEngines.toFixed(2) : '-', 8) + grp,
        f(r.ziipEngines, 2, 9),
      ].join(' '),
    );
  }
  const cfs = iv.cpu.filter((x) => x.logicalCps === 0 && x.icfEngines > 0);
  for (const r of cfs) out.push(`${padRight(r.lparId, 8)}  ICF ENGINES ${r.icfEngines.toFixed(2)}`);
  return out.join('\n');
}

/** CPU Activity report: one header line per CPC with the capacity-change reason
 *  (RMF Report Analysis p.391–392: NONE / POWERSAVE (initiated by the user) /
 *  MACHINE (cycle steering, initiated by the machine)). */
export function renderCpuActivity(iv: RmfInterval): string {
  const out = header('CPU ACTIVITY', iv);
  out.push('');
  for (const c of iv.cpcBusy.filter((x) => x.pool === 'CP')) {
    const reason = c.capacityReasonCode === undefined
      ? 'NONE'
      : c.capacityReasonCode === 1
        ? 'POWERSAVE (initiated by the user)'
        : 'MACHINE (cycle steering, initiated by the machine)';
    out.push(`CPC ${c.cpcId}  ${padRight(c.pool, 4)} CHANGE REASON=${reason}`);
  }
  return out.join('\n');
}

export function renderCfActivity(iv: RmfInterval): string {
  const out = header('COUPLING FACILITY ACTIVITY', iv);
  out.push('CF NAME   UTIL%    REQ/SEC   SYNC SERV(us)  ASYNC %   AVG SERV(us)');
  for (const c of iv.cf) {
    out.push(`${padRight(c.lparId, 8)} ${f(c.busyPct, 1, 6)} ${f(c.reqPerSec, 0, 10)} ${f(c.syncUs, 1, 14)} ${f(c.asyncPct, 1, 9)} ${f(c.serviceUs, 1, 14)}`);
  }
  if ((iv.cfStructures ?? []).length) {
    // Usage Summary lists every structure copy; synchronously duplexed pairs are marked PRIM/SEC (RMF Report Analysis p.365).
    // APPROX: CONTENTION % is a Monitor III CFACT field (delayed-request share for serialized LIST and LOCK
    // structures, p.85). The Postprocessor CF Activity report imitated here shows lock contention as request counts
    // instead (REQ TOTAL / REQ DEFERRED / -CONT / -FALSE CONT, p.373); the column is borrowed from CFACT for
    // readability. The sim maps the sysplex lock index to it and has no serialized LIST model, so only LOCK reports.
    out.push('', 'STRUCTURE SUMMARY');
    out.push('STRUCTURE NAME     TYPE   STATUS  CF        REQ/SEC   SYNC %   SYNC SERV(us)   AVG SERV(us)  CONTENTION %');
    const lockContention = iv.lockIndex === undefined ? null : Math.min(CF_LOCK_CONTENTION.capPct, CF_LOCK_CONTENTION.pctPerIndex * iv.lockIndex);
    for (const st of iv.cfStructures) {
      out.push(`${padRight(st.name, 18)} ${padRight(st.type, 6)} ${padRight(st.role ?? '', 7)} ${padRight(st.cfLparId, 8)} ${f(st.reqPerSec, 0, 8)} ${f(st.syncPct, 1, 8)} ${f(st.syncUs, 1, 15)} ${f(st.serviceUs, 1, 14)} ${f(st.type === 'LOCK' ? lockContention : null, 1, 14)}`);
    }
  }
  if ((iv.cfStructSystems ?? []).length) {
    // Structure Activity: per structure, one line per connected system (p.372–374). Service times include
    // the system's own link round trip.
    out.push('', 'STRUCTURE ACTIVITY');
    let last = '';
    for (const r of iv.cfStructSystems ?? []) {
      const head = `${r.name}|${r.role ?? ''}`;
      if (head !== last) {
        out.push(`STRUCTURE NAME = ${r.name}  TYPE = ${r.type}  STATUS = ACTIVE${r.role ? ` ${r.role}` : ''}  CF = ${r.cfLparId}`);
        out.push('  SYSTEM     REQ/SEC   SYNC %  ASYNC %  SYNC SERV(us)  ASYNC SERV(us)');
        last = head;
      }
      out.push(`  ${padRight(r.system, 8)} ${f(r.reqPerSec, 0, 9)} ${f(r.syncPct, 1, 8)} ${f(100 - r.syncPct, 1, 8)} ${f(r.syncUs, 1, 14)} ${f(r.asyncUs, 1, 15)}`);
    }
  }
  if ((iv.cfSystems ?? []).length) {
    // Subchannel Activity: one line per system attached to each CF; RMF estimates link distance from the
    // round trip at 10 us/km (p.376, p.378).
    out.push('', 'SUBCHANNEL ACTIVITY');
    out.push('CF       SYSTEM     REQ/SEC   SYNC SERV(us)  ASYNC %   AVG SERV(us)  EST DIST(km)');
    for (const s of iv.cfSystems ?? []) {
      out.push(`${padRight(s.cfLparId, 8)} ${padRight(s.system, 8)} ${f(s.reqPerSec, 0, 9)} ${f(s.syncUs, 1, 15)} ${f(s.asyncPct, 1, 9)} ${f(s.serviceUs, 1, 14)} ${f(s.distKm, 0, 13)}`);
    }
  }
  // The Postprocessor report does not print how long a gatherer sampled; the game shows it so a row averaged over a
  // stopped gatherer's up time is not read as a full interval (RF-12). A real operator sees the gap in the Data Index.
  const gaps = Object.entries(iv.cfGathererSec ?? {})
    .filter(([, sec]) => sec < iv.intervalSec - 1e-6)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (gaps.length) {
    out.push('', `MONITOR III GAPS: ${gaps.map(([system, sec]) => `${system} ${Math.round(sec)} S OF ${Math.round(iv.intervalSec)}`).join(', ')}`);
  }
  return out.join('\n');
}

export function renderDasdSummary(iv: RmfInterval): string {
  const d = iv.dasd;
  const out = [
    ...header('DIRECT ACCESS DEVICE ACTIVITY', iv),
    'DEVICE GROUP   ACTIVITY RATE   AVG RESP(ms)  IOSQ   PEND   DISC   CONN    SEQ RESP(ms)',
    `ALL VOLUMES    ${f(d.iops, 0, 13)}   ${f(d.rtRandomMs, 3, 10)} ${f(d.iosqMs, 3, 6)} ${f(d.pendMs, 3, 6)} ${f(d.discMs, 3, 6)} ${f(d.connMs, 3, 6)} ${f(d.rtSeqMs, 3, 13)}`,
  ];
  if ((iv.lcus ?? []).length) {
    out.push('', 'LOGICAL CONTROL UNIT SUMMARY (HyperPAV aliases are pooled per LCU)');
    out.push('LCU  CONTENTS               VOLS  ALIASES  ACTIVITY RATE  AVG RESP(ms)   IOSQ(ms)  DISC(ms)  ALIASES/HOT VOL');
    for (const l of iv.lcus) {
      out.push(`${padRight(l.id, 4)} ${padRight(l.label, 22)} ${f(l.volumes, 0, 4)} ${f(l.aliases, 0, 8)} ${f(l.iops, 0, 14)} ${f(l.rtMs, 3, 13)} ${f(l.iosqMs, 3, 10)} ${f(l.discMs, 3, 9)} ${f(l.aliasesPerHotVol, 2, 16)}`);
    }
  }
  return out.join('\n');
}

export const REPORT_KINDS = ['WLM_SUMMARY', 'WLM_DETAIL', 'PARTITION', 'CPU_ACTIVITY', 'CF', 'DASD'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** One interval report by kind; WLM_DETAIL defaults to ONLHI#1 and the WLM reports to the sysplex view. */
export function renderReport(iv: RmfInterval, kind: ReportKind, scKey = 'ONLHI#1', system = '*PLEX'): string {
  switch (kind) {
    case 'WLM_SUMMARY':
      return renderWlmSummary(iv, system);
    case 'WLM_DETAIL':
      return renderWlmDetail(iv, scKey, system);
    case 'PARTITION':
      return renderPartitionData(iv);
    case 'CPU_ACTIVITY':
      return renderCpuActivity(iv);
    case 'CF':
      return renderCfActivity(iv);
    case 'DASD':
      return renderDasdSummary(iv);
  }
}

/** SCRT-style sub-capacity report for a month (prices are the game's fictional ones). */
export function renderScrt(
  cost: CostState,
  products: readonly ProductDef[],
  month: 'current' | number,
  clockText: (tick: number) => string,
): string {
  const bill = month === 'current' ? null : cost.bills.find((b) => b.month === month);
  const lines = bill
    ? bill.lines
    : billLines(cost, products);
  const out = [
    '                         S U B - C A P A C I T Y   R E P O R T   (SCRT-style)',
    `REPORTING PERIOD: MONTH ${(bill ? bill.month : cost.month) + 1}${bill ? '' : ' (month to date)'}      PRICES: FICTIONAL GAME TIERS`,
    '',
    'PRODUCT          LPARS                         PEAK 4HRA MSU   PEAK HOUR (ENDING)        CHARGE',
  ];
  for (const l of lines) {
    const p = products.find((x) => x.id === l.product)!;
    out.push(`${padRight(p.name, 16)} ${padRight(p.lpars.join(','), 29)} ${f(l.peakMsu, 1, 13)}   ${padRight(l.peakMsu > 0 ? (l.peakLabel ?? clockText(l.peakTick)) : '-', 22)} ${f(l.cost, 0, 10)}`);
  }
  out.push('', `TOTAL ${f(lines.reduce((a, l) => a + l.cost, 0), 0, 82)}`, '', 'PEAK-HOUR CONTRIBUTION BY LPAR (R4HA, limited by defined capacity)');
  for (const l of lines) {
    const by = l.peakByLpar ?? {};
    const parts = Object.keys(by)
      .sort()
      .map((k) => `${k} ${f(by[k]!, 1, 0)}`)
      .join('  ');
    out.push(`${padRight(products.find((x) => x.id === l.product)!.name, 16)} ${parts || '-'}`);
  }
  if (lines.some((l) => l.msuHours !== undefined)) {
    out.push('', 'CONSUMPTION (TAILORED FIT PRICING; CHARGE ABOVE INCLUDES ANY SUB-CAPACITY PART OF THE MONTH)', 'PRODUCT          MSU-HOURS USED   BASELINE (PRORATED)   OVER BASELINE');
    for (const l of lines) {
      const used = l.msuHours ?? 0;
      const base = l.baselineMsuHours ?? 0;
      out.push(`${padRight(products.find((x) => x.id === l.product)!.name, 16)} ${f(used, 0, 14)}   ${f(base, 0, 19)}   ${f(Math.max(0, used - base), 0, 13)}`);
    }
  }
  return out.join('\n');
}
