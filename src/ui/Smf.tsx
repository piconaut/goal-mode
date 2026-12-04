import { useEffect, useState } from 'react';
import { CodexHints } from './CodexHint';
import { formatClock } from '../sim/core/clock';
import { nightClock, type BatchNight } from '../game/smf';
import { SMF_FEATURE } from '../game/tools';
import type { ViewModel } from '../game/view';
import type { SmfKind } from '../worker/protocol';
import { PinButton } from './Evidence';
import type { GameHandle } from './useGame';
import { AnalyticsLink, Empty } from './Empty';

const KINDS: { kind: SmfKind; label: string; help: string }[] = [
  { kind: 'DB2', label: 'Db2 accounting (101)', help: 'Per package: class 1 elapsed, CPU per transaction vs its healthy baseline, class 3 suspensions (lock, sync I/O, CF), and the rollback share of units of work (QWACABRT).' },
  { kind: 'DB2_STATS', label: 'Db2 statistics', help: 'Per member, during the selected hour. DBAT waited counts requests queued at MAXDBAT. Claim and drain counts cover the modeled object.' },
  { kind: 'DB2_BLOCKERS', label: 'Db2 blockers', help: 'Live DISPLAY BLOCKERS DETAIL view of the modeled object, and any batch job holding escalated table space locks. Workload IDs, holder counts and mean ages describe simulated cohorts.' },
  { kind: 'CICS', label: 'CICS monitoring (110)', help: 'Per transaction: CPU vs baseline, QR TCB wait (non-threadsafe code), MXT wait, dispatched but not on a CP (DISP−CPU), failed share. Per region: EDSA peak against EDSALIM, time short on storage (SOS) and transaction abends.' },
  { kind: 'BATCH', label: 'Batch (SMF 30)', help: 'Last night’s jobs: initiator queue time (grey) and elapsed (bar), critical jobs highlighted.' },
  { kind: 'SMF113', label: 'CPU MF (113)', help: 'Hardware counters per image: L1 misses, Relative Nest Intensity, cycles per instruction, LSPR category. Work on VM/VL engines loses cache affinity.' },
];

const f1 = (x: number) => (x >= 100 ? x.toFixed(0) : x.toFixed(1));
const ratio = (r: number | null) =>
  r === null ? <span className="muted">-</span> : <span className={r > 1.5 ? 'err' : r > 1.15 ? '' : 'muted'} style={r > 1.15 && r <= 1.5 ? { color: 'var(--warn)' } : undefined}>×{r.toFixed(2)}</span>;

/** SMF-based deep data (tier 2 tools). */
export function Smf({ v, game, openAnalytics }: { v: ViewModel; game: GameHandle; openAnalytics: () => void }) {
  const owned = KINDS.filter((k) => v.features.includes(SMF_FEATURE[k.kind]));
  const [kind, setKind] = useState<SmfKind | null>(null);
  const [hour, setHour] = useState('');
  const k = kind && owned.some((o) => o.kind === kind) ? kind : (owned[0]?.kind ?? null);
  const h = hour && v.smfHours.some((x) => x.key === hour) ? hour : (v.smfHours[0]?.key ?? '');
  const refresh = Math.floor(v.tickOfDay / (k === 'DB2_BLOCKERS' ? 3 : 30));
  useEffect(() => {
    if (k) game.send({ type: 'GET_SMF', kind: k, hour: h });
  }, [k, h, refresh, game.send]);
  if (owned.length === 0)
    return (
      <div className="panel">
        <h3>SMF analytics</h3>
        <Empty>
          Db2 accounting, CICS monitoring, batch job analytics and CPU MF counters are tier-2 tools on the <AnalyticsLink open={openAnalytics} />.
        </Empty>
      </div>
    );
  const d = game.smf && game.smf.kind === k ? game.smf : null;
  const showDrainWait = d?.kind === 'DB2' && d.rows.some((row) => row.drainLockMs !== undefined);
  const showDb2Contention = d?.kind === 'DB2_STATS' && d.rows.some((row) => row.contention);
  return (
    <div className="panel">
      <h3>
        SMF analytics
        <CodexHints ids={k === 'DB2' ? ['smf101'] : k === 'DB2_BLOCKERS' || k === 'DB2_STATS' ? ['db2-drains'] : k === 'CICS' ? ['smf110'] : k === 'SMF113' ? ['smf113'] : []} />
      </h3>
      <div className="form">
        {owned.map((o) => (
          <button key={o.kind} className={k === o.kind ? 'active' : ''} onClick={() => setKind(o.kind)}>
            {o.label}
          </button>
        ))}
        {k === 'DB2_BLOCKERS' && <button onClick={() => game.send({ type: 'GET_SMF', kind: k, hour: h })}>Refresh snapshot</button>}
        {(k === 'DB2' || k === 'CICS' || k === 'DB2_STATS') && (
          <select aria-label="Hour" value={h} onChange={(e) => setHour(e.target.value)}>
            {v.smfHours.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="help">{KINDS.find((x) => x.kind === k)?.help}</div>
      <div style={{ overflowX: 'auto' }}>
        {!d && <div className="muted">Loading…</div>}
        {d?.kind === 'DB2' &&
          (d.rows.length === 0 ? (
            <div className="muted">No Db2 work in this hour.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Package</th>
                  <th>Conn</th>
                  <th className="num">txn/s</th>
                  <th className="num">rollbacks</th>
                  <th className="num">class 1 ms</th>
                  <th className="num">CPU ms</th>
                  <th className="num">vs base</th>
                  <th className="num">lock ms</th>
                  {showDrainWait && <th className="num">drain lock ms</th>}
                  <th className="num">sync I/O ms</th>
                  <th className="num">CF ms</th>
                  <th className="num">not acct ms</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.workloadId}>
                    <td>
                      {r.package} <span className="muted">({r.workloadId})</span>
                    </td>
                    <td>{r.connType}</td>
                    <td className="num">{f1(r.txnPerSec)}</td>
                    <td className="num">
                      {r.rollbacks.toFixed(0)} <span className="muted">({r.rollbackPct.toFixed(1)}%)</span>
                      {r.rollbackPct > 0 && <PinButton game={game} req={{ source: 'DB2', hour: h, workloadId: r.workloadId, metric: 'ROLLBACK_PCT' }} label={`${r.package} rollback share`} />}
                    </td>
                    <td className="num">{f1(r.class1Ms)}</td>
                    <td className="num">{f1(r.cpuMs)}</td>
                    <td className="num">
                      {ratio(r.cpuVsBaseline)}
                      {r.cpuVsBaseline !== null && <PinButton game={game} req={{ source: 'DB2', hour: h, workloadId: r.workloadId, metric: 'CPU_VS_BASE' }} label={`${r.package} CPU vs baseline`} />}
                    </td>
                    <td className="num">
                      {f1(r.lockMs)}
                      <PinButton game={game} req={{ source: 'DB2', hour: h, workloadId: r.workloadId, metric: 'LOCK_WAIT' }} label={`${r.package} lock wait`} />
                    </td>
                    {showDrainWait && (
                      <td className="num">
                        {r.drainLockMs === undefined ? '—' : f1(r.drainLockMs)}
                        {r.drainLockMs !== undefined && <PinButton game={game} req={{ source: 'DB2', hour: h, workloadId: r.workloadId, metric: 'DB2_DRAIN_LOCK' }} label={`${r.package} drain-lock wait`} />}
                      </td>
                    )}
                    <td className="num">
                      {f1(r.syncIoMs)}
                      <PinButton game={game} req={{ source: 'DB2', hour: h, workloadId: r.workloadId, metric: 'SYNC_IO' }} label={`${r.package} sync I/O`} />
                    </td>
                    <td className="num">
                      {f1(r.cfMs)}
                      <PinButton game={game} req={{ source: 'DB2', hour: h, workloadId: r.workloadId, metric: 'CF_WAIT' }} label={`${r.package} CF time`} />
                    </td>
                    <td className="num">{f1(r.notAccountedMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {d?.kind === 'DB2_STATS' &&
          (d.rows.length === 0 ? (
            <div className="muted">No Db2 statistics for this hour.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Image</th>
                  <th>Db2 ssid</th>
                  <th className="num">rollbacks</th>
                  <th className="num">DBAT waited</th>
                  {showDb2Contention && <>
                    <th className="num">claims (failed)</th>
                    <th className="num">drains (failed)</th>
                    <th className="num">reader drain-lock wait (reader-s)</th>
                    <th className="num">utility claim-release wait (s)</th>
                  </>}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.lparId}>
                    <td>{r.lparId}</td>
                    <td>{r.ssid}</td>
                    <td className="num">{r.rollbacks.toFixed(0)}</td>
                    <td className="num">
                      {r.dbatQueued.toFixed(0)}
                      <PinButton game={game} req={{ source: 'DB2_STATS', hour: h, lparId: r.lparId, metric: 'DBAT_QUEUE' }} label={`${r.ssid} DBAT queue`} />
                    </td>
                    {r.contention ? <>
                      <td className="num">{f1(r.contention.claims)} ({f1(r.contention.failedClaims)})</td>
                      <td className="num">{r.contention.drains} ({r.contention.failedDrains})</td>
                      <td className="num">{f1(r.contention.drainLockWaitSec)}</td>
                      <td className="num">
                        {f1(r.contention.claimReleaseWaitSec)}
                        {r.contention.claimReleaseWaitSec > 0 && <PinButton game={game} req={{ source: 'DB2_STATS', hour: h, lparId: r.lparId, metric: 'DB2_CLAIM_RELEASE' }} label={`${r.ssid} utility claim-release wait`} />}
                      </td>
                    </> : showDb2Contention && <td colSpan={4} className="muted">—</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {d?.kind === 'DB2_BLOCKERS' && <>
          <div className="muted">{formatClock(d.tick)}</div>
          {d.view.drain && <p>{d.view.drain.name} · {d.view.drain.member} · {d.view.drain.object} · {
            d.view.drain.phase === 'WAITING' ? 'Waiting for claim release' : 'Drain held'
          } · {f1(d.view.drain.pendingReaders)} readers waiting for a drain lock</p>}
          {d.view.lockHolder && <p>Table space locks escalated · {d.view.lockHolder.object} · holder {d.view.lockHolder.job} (batch, {d.view.lockHolder.member ?? 'no member'} / {d.view.lockHolder.lparId}) · {d.view.lockHolder.backoutUntilTick !== undefined ? "Db2 is backing out the cancelled unit of work" : "online work waits for its commit"}</p>}
          {d.view.rows.length ? (
            <table>
              <thead><tr>
                <th>Member / image</th><th>Holder</th><th>Object</th><th>Held resource</th>
                <th className="num">Readers</th><th className="num">Mean age (s)</th>
                <th className="num">CPU shortfall</th><th className="num">CAP</th>
              </tr></thead>
              <tbody>{d.view.rows.map((r) => (
                <tr key={`${r.member}:${r.type}`}>
                  <td>{r.member} / {r.lparId}</td><td>{r.workloadId} ({r.isolation}) <span className="muted">{r.serviceClass}</span></td>
                  <td>{r.object}</td><td>{r.type}</td><td className="num">{f1(r.count)}</td>
                  <td className="num">{f1(r.ageSec)}
                    <PinButton game={game} req={{ source: 'DB2_BLOCKERS', member: r.member, holderType: r.type, tick: d.tick }} label={`${r.member} ${r.workloadId} ${r.type}`} />
                  </td>
                  <td className="num">{f1(r.cpuDelayPct)}%</td><td className="num">{f1(r.capPct)}%</td>
                </tr>
              ))}</tbody>
            </table>
          ) : !d.view.lockHolder && <div className="muted">No current tracked locks or claims.</div>}
        </>}
        {d?.kind === 'CICS' &&
          (d.rows.length === 0 ? (
            <div className="muted">No CICS work in this hour.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Tran</th>
                  <th className="num">txn/s</th>
                  <th className="num">resp ms</th>
                  <th className="num">CPU ms</th>
                  <th className="num">vs base</th>
                  <th className="num">QR wait ms</th>
                  <th className="num">MXT wait ms</th>
                  <th className="num" title="Dispatched but not on a CP (USRDISPT − USRCPUT): z/OS CPU queueing">DISP−CPU ms</th>
                  <th className="num">failed</th>
                  <th className="num">failed %</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.workloadId}>
                    <td>
                      {r.tranId}* <span className="muted">({r.workloadId})</span>
                    </td>
                    <td className="num">{f1(r.txnPerSec)}</td>
                    <td className="num">{f1(r.avgRtMs)}</td>
                    <td className="num">{f1(r.cpuMs)}</td>
                    <td className="num">
                      {ratio(r.cpuVsBaseline)}
                      {r.cpuVsBaseline !== null && <PinButton game={game} req={{ source: 'CICS', hour: h, workloadId: r.workloadId, metric: 'CPU_VS_BASE' }} label={`${r.tranId} CPU vs baseline`} />}
                    </td>
                    <td className="num">
                      {f1(r.qrWaitMs)}
                      <PinButton game={game} req={{ source: 'CICS', hour: h, workloadId: r.workloadId, metric: 'QR_WAIT' }} label={`${r.tranId} QR wait`} />
                    </td>
                    <td className="num">
                      {f1(r.mxtWaitMs)}
                      <PinButton game={game} req={{ source: 'CICS', hour: h, workloadId: r.workloadId, metric: 'MXT_WAIT' }} label={`${r.tranId} MXT wait`} />
                    </td>
                    <td className="num">{f1(r.dispMinusCpuMs)}</td>
                    <td className="num">{Math.round(r.failed)}</td>
                    <td className="num">
                      {f1(r.failedPct)}
                      <PinButton game={game} req={{ source: 'CICS', hour: h, workloadId: r.workloadId, metric: 'FAIL_PCT' }} label={`${r.tranId} failed %`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {d?.kind === 'CICS' && (d.storage?.length ?? 0) > 0 && (
          <>
            <h4>Per region (storage, dispatcher and transaction statistics)</h4>
            <table>
              <thead>
                <tr>
                  <th>Region</th>
                  <th className="num">EDSA peak MB</th>
                  <th className="num">EDSALIM MB</th>
                  <th className="num">SOS time</th>
                  <th className="num">QR dispatch/interval %</th>
                  <th className="num">Abends</th>
                </tr>
              </thead>
              <tbody>
                {d.storage.map((r) => (
                  <tr key={r.region}>
                    <td>{r.region}</td>
                    <td className="num">{r.peakMb.toFixed(0)}</td>
                    <td className="num">{r.limitMb}</td>
                    <td className={`num${r.sosSec > 0 ? ' bad' : ''}`}>
                      {r.sosSec > 0 ? `${(r.sosSec / 60).toFixed(0)} min (DFHSM0133)` : '0'}
                      <PinButton game={game} req={{ source: 'CICS_STORAGE', hour: h, region: r.region }} label={`${r.region} SOS time`} />
                    </td>
                    <td className="num">
                      {r.qrBusyPct === undefined ? '—' : <>
                        {f1(r.qrBusyPct)}
                        <PinButton game={game} req={{ source: 'CICS_STORAGE', hour: h, region: r.region, metric: 'QR_BUSY' }} label={`${r.region} QR dispatch/interval`} />
                      </>}
                    </td>
                    <td className={`num${(r.abends ?? 0) > 0 ? ' bad' : ''}`}>{Math.round(r.abends ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {d?.kind === 'BATCH' && (d.night ? <Gantt n={d.night} game={game} /> : <div className="muted">No batch has run yet.</div>)}
        {d?.kind === 'SMF113' && (
          <table>
            <thead>
              <tr>
                <th>Image</th>
                <th className="num">L1MP %</th>
                <th className="num">RNI</th>
                <th className="num">CPI</th>
                <th>LSPR category</th>
                <th className="num">on VM/VL %</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.lparId}>
                  <td>{r.lparId}</td>
                  <td className="num">{r.l1mpPct.toFixed(1)}</td>
                  <td className="num">{r.rni.toFixed(2)}</td>
                  <td className="num">{r.cpi.toFixed(2)}</td>
                  <td>{r.lspr}</td>
                  <td className="num">{(r.nonVhFrac * 100).toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const DELAY_LABEL = { cpu: 'CPU', io: 'I/O', lock: 'Lock', db2: 'Db2', swap: 'Swap', init: 'Initiator' } as const;
const DELAY_METRIC = { cpu: 'JOB_CPU', io: 'JOB_IO', lock: 'JOB_LOCK', db2: 'JOB_DB2', swap: 'JOB_SWAP', init: 'JOB_INIT' } as const;

function Gantt({ n, game }: { n: BatchNight; game: GameHandle }) {
  const [stream, setStream] = useState('');
  const streams = [...new Set(n.jobs.map((j) => j.stream))].sort();
  const jobs = n.jobs.filter((j) => !stream || j.stream === stream);
  if (jobs.length === 0) return <Empty>No jobs.</Empty>;
  const t0 = Math.min(...jobs.map((j) => j.queuedAtSec));
  const t1 = Math.max(...jobs.map((j) => j.endSec));
  const span = Math.max(60, t1 - t0);
  const x = (s: number) => `${(100 * (s - t0)) / span}%`;
  const w = (a: number, b: number) => `${Math.max(0.3, (100 * (b - a)) / span)}%`;
  return (
    <>
      <div className="form">
        <select aria-label="Stream" value={stream} onChange={(e) => setStream(e.target.value)}>
          <option value="">all streams ({n.jobs.length} jobs)</option>
          {streams.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="muted" style={{ fontSize: 12 }}>
          Night of day {n.day + 1}: {nightClock(n, t0)}–{nightClock(n, t1)}
          {n.criticalEnd ? ` · last critical job ${n.criticalEnd}` : ''}
        </span>
      </div>
      {n.critical && (
        <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
          Critical jobs' lost time (SMF 30):
          {(['cpu', 'io', 'lock', 'db2', 'swap', 'init'] as const).map((c) => {
            const metric = DELAY_METRIC[c];
            return (
              <span key={c} style={{ marginLeft: 10 }}>
                {DELAY_LABEL[c]} {n.critical!.delaySharePct ? n.critical!.delaySharePct[c].toFixed(0) : '–'}%
                {n.critical!.delaySharePct && <PinButton game={game} req={{ source: 'BATCH', day: n.day, metric }} label={`${DELAY_LABEL[c]} share of critical jobs' lost time`} />}
              </span>
            );
          })}
          <span style={{ marginLeft: 10 }}>
            ABENDs: {n.critical.abended.length}
            {n.critical.abended.length > 0 && <span className="muted"> ({n.critical.abended.map((a) => (n.critical!.failCodes?.[a] ? `${a} ${n.critical!.failCodes[a]}` : a)).join(', ')})</span>}
            <PinButton game={game} req={{ source: 'BATCH', day: n.day, metric: 'JOB_ABEND' }} label="critical job ABENDs" />
          </span>
        </div>
      )}
      <div className="gantt">
        {jobs.map((j) => (
          <div className="gantt-row" key={`${j.name}:${j.startSec}`} title={`${j.name} (${j.stream}) on ${j.lparId}: queued ${Math.round(j.queuedSec / 60)} min, ran ${nightClock(n, j.startSec)}–${nightClock(n, j.endSec)}, ${j.stretch.toFixed(2)}× slower than running alone`}>
            <span className="gantt-name">
              {j.name}
              {j.critical && <span className="tag bad"> C</span>}
            </span>
            <span className="gantt-track">
              <span className="gantt-queue" style={{ left: x(j.queuedAtSec), width: w(j.queuedAtSec, j.startSec) }} />
              <span className={`gantt-run ${j.critical ? 'crit' : ''}`} style={{ left: x(j.startSec), width: w(j.startSec, j.endSec) }} />
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
