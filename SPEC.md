# GOAL MODE — Design Specification

> *A z/OS workload performance & capacity management roguelike.*
> You are the newly hired capacity & performance lead at a mid-size bank. Keep the
> service level agreements green, the software bill down, and the CIO off your back,
> one simulated day at a time, while the business grows faster than your hardware.

Status: **design v0.1**, written before any code. Where this document and the code disagree, fix
whichever is wrong and record the decision in `PROGRESS.md`.

---

## 0. Table of contents

1. Vision & design pillars
2. The core loop
3. Time model
4. The simulated world (topology)
5. Simulation model (the engine)
   - 5.1 Tick pipeline
   - 5.2 Workload & arrival model
   - 5.3 Hardware & PR/SM
   - 5.4 z/OS dispatcher
   - 5.5 WLM: goals, PI, sampling, policy adjustment
   - 5.6 Dependencies & server address spaces
   - 5.7 I/O subsystem
   - 5.8 Storage (real memory, buffer pools)
   - 5.9 Coupling facility & data sharing
   - 5.10 Subsystem specifics (CICS, Db2/DDF, MQ, batch/JES2)
   - 5.11 Capping & software cost (R4HA, MLC, TFP)
   - 5.12 Measurement: SMF/RMF data generation
6. Player verbs (what you can change)
7. Economy & resources
8. Analytics: fog of war & the tool tree
9. Events, incidents, constraints (the roguelike deck)
10. Root-cause analysis mini-game
11. Progression: difficulty curve, run structure, meta-progression, game modes
12. Scoring, win & loss
13. Starting scenario: "Midwest Mutual" (the flawed starting topology)
14. UI / screens
15. Technical architecture
16. Balancing & validation
17. Model fidelity notes (what's real, what's simplified, what's invented)
18. References

---

## 1. Vision & design pillars

**Elevator pitch.** *FTL / Slay the Spire meets RMF.* Each run is a fiscal quarter at a bank.
Each played day is a 24-hour simulated production day that takes about 10 real minutes. The
online day peaks, the batch window runs overnight, and a regulatory deadline lands at 06:00.
Between days you read reports, diagnose, and change the WLM policy, the LPAR configuration and
the hardware plan. Workload grows, the deck of events gets nastier, and finance keeps adding
constraints. You lose when the business loses confidence in you.

### Pillars

1. **Authentic mechanics, honest abstractions.** The concepts are the real ones and they
   interact the way they do in real systems: service classes, importance, velocity and
   percentile goals, the performance index (PI), dispatching priorities, the 10-second policy
   adjustment, LPAR weights, HiperDispatch polarity, R4HA soft capping, zIIP offload, CF sync/async
   conversion, the CICS QR TCB limit, Db2 address-space placement. A z/OS performance analyst
   should nod along. Numbers are plausible but fictional and data-driven (see §17).
2. **Diagnosis is the gameplay.** The fun is *figuring out why*. Symptoms show up first
   ("mobile response degraded 10:40"). The cause is hidden in data you have to pull and read.
   The game rewards forming a hypothesis, testing it, and fixing the right thing.
3. **Trade-offs, not right answers.** Every lever has a cost: performance against software cost,
   protecting one workload against starving another, capacity now against budget later,
   measurement overhead against visibility, emergency change against change-board trust.
4. **Readable under pressure.** The real-time day needs glanceable signals (PI heat map,
   SLA tickers, R4HA gauge, batch critical-path countdown). Deep analysis happens while paused
   or between days.
5. **Teach by playing.** Every concept you touch unlocks a *Codex* entry that explains the real
   z/OS behaviour behind the mechanic. The game should leave players understanding WLM better
   than before.

### Non-goals

- Not a cycle-accurate emulator, and no real JCL, ISPF, or 3270 data stream. We *evoke* the
  green screen; we don't emulate it.
- No real IBM pricing, LSPR ratings or machine model numbers. Everything is fictional but
  proportionally plausible.
- Not multiplayer (v1).

---

## 2. The core loop

```
 ┌──────────── RUN (≈ one fiscal quarter, ~40 played days) ─────────────┐
 │                                                                      │
 │  ┌─ DAY ──────────────────────────────────────────────────────────┐  │
 │  │ 1. MORNING BRIEFING (paused, untimed)                          │  │
 │  │    • Debrief of yesterday's batch window (06:00 deadline)      │  │
 │  │    • Inbox: business requests, warnings, vendor offers         │  │
 │  │    • Calendar: known upcoming events (some are fogged)         │  │
 │  │    • Spend Engineer-Hours: analyse data, plan changes,         │  │
 │  │      take changes to the CAB (Change Advisory Board)           │  │
 │  │ 2. LIVE DAY (06:00 → 06:00, ≈10 min real time at 1×)           │  │
 │  │    • Watch dashboards; alerts fire; incidents unfold           │  │
 │  │    • Pause, change speed (½× … 8×)                             │  │
 │  │    • Emergency actions (cost trust and hours)                  │  │
 │  │ 3. END-OF-DAY REVIEW                                           │  │
 │  │    • SLA report card, MLC tracker, trust delta                 │  │
 │  │    • Optional RCA submissions for today's incidents            │  │
 │  │    • DRAFT: pick 1 of 3 opportunities (roguelike reward)       │  │
 │  └────────────────────────────────────────────────────────────────┘  │
 │  Month-end / quarter-end "boss days", audits, hardware deliveries    │
 └──────────────────────────────────────────────────────────────────────┘
 Meta: career XP → unlock scenarios, starting perks, codex, difficulty
```

**The day starts at 06:00**, just after the batch window closes, and ends at 06:00 the next
morning. So every day ends on a cliffhanger: will the critical batch path make the deadline?

---

## 3. Time model

| Concept | Value | Notes |
|---|---|---|
| Sim day | 86,400 sim-s | 06:00 → 06:00 |
| Real time per day at 1× | 600 s (10 min) | 144 sim-s per real second |
| Sim tick | **10 sim-s** | Same as WLM's policy adjustment interval. 8,640 ticks per day, 14.4 ticks per real second at 1× |
| WLM sampling | modelled analytically per tick (as if sampled every 250 ms) | Using/delay "samples" are derived fractions (§5.5) |
| R4HA update | every 5 sim-min | 48 five-minute values in the rolling 4 hours |
| RMF interval | 15 sim-min by default (configurable 5/10/15/30/60) | One SMF 70/72/74/78 record set per interval |
| Speed controls | pause, ½×, 1×, 2×, 4×, 8×, "skip to next alert" | *Ironman* difficulty disables pause during the live day |

The **sim core must be able to run a whole day headless in under 2 s** (balancing harness,
what-if forecasting, fast-forwarding weekends).

**Calendar.** A run starts on a Monday. Weekends are *auto-simulated* by default at high speed
with a summary (weekend maintenance and REORG batch, low online); the player can choose to play
them. *(Implemented: on a Saturday or Sunday the briefing offers "Auto-run the weekend day" next to "Play it", and
the speed bar has an Auto button; the worker then advances the day as fast as it can (~10 s in a browser) and the
end-of-day report card is the summary. The day is simulated in full, so seeds and goldens are unaffected.)* The calendar includes month-end (day 1 and the last business day), a quarter-end close
(the run's final week), paydays (1st/15th), and a seasonal peak if the scenario has one. Months are 30 days; day 0 is a Monday on the scenario's `monthDayAtStart` (default the 3rd; PRO-01).

**Growth compression.** Real organic growth is ~10–30%/year. In-game it is compressed so a
40-day run feels like ~18 months of growth. Mobile/API traffic grows fastest.

---

## 4. The simulated world (topology)

```
                         ┌─────────────── CPC A (Gen N-1, "M-series") ──────────────┐
                         │ Shared CP pool:  8 CPs @ capacity setting 6 (sub-capacity) │
                         │ Shared zIIP pool: 2 zIIPs (always full speed)            │
                         │ ICF: 2 (CF engines)            Memory: 768 GB            │
                         │                                                           │
  Sysplex PLEXP1         │  PROD1  w=500 LCP=6 zIIP=2   (CICS AORs, Db2 DB1A, MQ)  │
                         │  PROD2  w=350 LCP=6 zIIP=0+1r  (CICS AORs, Db2 DB1B, DDF) │
                         │  DEVT   w=100 LCP=4          (dev/test, TSO, test Db2)  │
                         │  SYSP   w=50  LCP=2          (sysprog sandbox)          │
                         │  CF01   dedicated ICF        (lock, GBP primary, XCF)  │
                         │  CF02   shared ICF  ← flaw   (GBP secondary, list)     │
                         └───────────────────────────────────────────────────────────┘
                                  │ FICON
                         ┌────────┴─────────┐
                         │ DASD subsystem    │  cache, HyperPAV aliases, base volumes
                         └───────────────────┘
```

Entities (all data-driven, defined in `content/scenarios/*`):

- **CPC (machine):** generation, capacity setting (sub-capacity level 4/5/6/7 per CP), engine
  counts per pool (CP, zIIP, ICF), memory, installed but inactive engines (CoD), temporary
  capacity records.
- **LPAR (image):** pool memberships, logical processors per pool, weight per pool, capping
  flags (initial capping / absolute cap), defined capacity (MSU), group-capacity membership,
  memory, reserved CPs/memory, HiperDispatch on/off.
- **z/OS system** (one per z/OS LPAR): IEAOPT-like settings (BLWLTRPCT, BLWLINTHD,
  IIPHONORPRIORITY, CCIMP), SMF/RMF settings, address spaces.
- **Sysplex:** the set of systems sharing one WLM service definition and one CF set.
- **CF image:** engines (dedicated/shared), weight, structures (lock, group buffer pools,
  list/XCF), dynamic dispatching/thin interrupts setting.
- **Subsystem instances:** CICS regions (TOR/AOR), Db2 members (MSTR, DBM1, DIST, IRLM),
  MQ queue managers (MSTR, CHIN), JES2, TCP/IP, VTAM, monitors.
- **Workloads:** business traffic sources mapped to subsystems via routing (§5.2).
- **DASD subsystem:** throughput capacity, cache size and hit model, base volumes, HyperPAV
  alias pool, optional zHyperLink.

---

## 5. Simulation model (the engine)

Design principle: **analytic/fluid model per tick, not discrete events per transaction.**
Thousands of transactions per second over 8,640 ticks per day means we model *rates*,
*utilisations* and *queueing approximations*. The outputs are the same quantities RMF reports:
using/delay percentages, response times, distributions, rates. Batch jobs are the exception;
they are tracked as discrete entities (§5.10.4), because the critical path is a story the player
follows job by job.

### 5.1 Tick pipeline (every 10 sim-s)

```
1. Clock & calendar          → time of day, day type, active events
2. Arrivals                  → λ per workload (§5.2)
3. Routing                   → λ split across LPARs/regions (sysplex distributor, CICSPlex SM)
4. Demand                    → CP-s, zIIP-s, I/O, CF requests, locks per service-class period
5. PR/SM                     → physical capacity delivered to each LPAR (§5.3)
6. Capping                   → defined/group capacity & absolute caps applied (§5.11)
7. z/OS dispatch (per LPAR)  → CPU granted & CPU delay per DP level (§5.4)
8. Dependencies              → server health → dependency delays (§5.6)
9. I/O, storage, CF          → I/O response, paging, CF service times (§5.7–5.9)
10. Response composition     → per-period response time, distribution, velocity, completions
11. Batch progression        → job steps progress, completions, critical path (§5.10.4)
12. WLM policy adjustment    → one receiver per system per tick (§5.5.4)
13. Measurement              → accumulate SMF/RMF interval counters (§5.12)
14. Game layer               → SLA accounting, alerts, event triggers, scoring
```

Every step is a **pure function** of (previous state, player inputs this tick, seeded RNG).

### 5.2 Workload & arrival model

For each workload *w*:

```
λ_w(t) = base_w
       × diurnal_w(hourOfDay)             // piecewise curve, see table
       × weekly_w(dayOfWeek)
       × calendar_w(date)                 // payday, month-end, holidays, seasonal peak
       × growth_w(day)                    // compounded: (1+g_w)^day
       × Π eventMultipliers(t)            // campaigns, outages elsewhere, retries
       × noise_w(t)                       // AR(1) log-normal noise, σ≈0.05–0.15, seeded
```

**Retry storms:** when a workload's response time passes its client timeout, a fraction of
failed requests are retried. Effective λ inflates, which makes it worse. This is the classic
positive-feedback collapse and is shown on the console as "RETRY STORM".

Starting workloads ("Midwest Mutual"); all values are content data:

| Workload | Subsystem path | Shape | Peak λ (day 1) | CPU/txn (CP-ms) | zIIP-eligible | I/O per txn | Growth/day | SLA |
|---|---|---|---|---|---|---|---|---|
| Retail banking (`RBANK`) | VTAM/TCP → CICS TOR → AOR → Db2 | 08–18 twin peaks (10:30, 14:00) | 900 tps | 2.4 | 0% | 5 | 0.3% | 95% < 250 ms |
| Card authorisation (`CARDAUTH`) | TCP → CICS → Db2 (data sharing) | 24×7, evening peak, holiday spikes | 700 tps | 1.1 | 0% | 2 | 0.4% | 99% < 100 ms |
| Mobile API (`MOBILE`) | TCP → z/OS Connect/DDF → Db2 | 07–23, lunch & evening peaks, campaign spikes | 500 tps | 3.8 | 55% | 4 | **1.5%** | 95% < 400 ms |
| Branch teller (`TELLER`) | VTAM → CICS | weekdays 09–17 | 250 tps | 3.0 | 0% | 6 | 0% | 90% < 500 ms |
| Payments/MQ (`PAYMQ`) | MQ CHIN → CICS/Db2 | bursts on the hour, 08–20 | 150 msg/s | 4.5 | 10% | 8 | 0.6% | avg < 1 s |
| BI / ad-hoc DDF (`ADHOC`) | DDF → Db2 | 09–18, heavy-tailed | 3 qps | 1,800 | 60% | 2,000 | 0.5% | best effort |
| TSO/ISPF devs (`TSO`) | TSO (DEVT mostly) | 08–19 weekdays | 120 users | – | 0% | – | 0% | internal |
| Nightly batch (`EOD`) | JES2 job network | 20:00 → must finish 06:00 | ~140 job nodes | §5.10.4 | 5–20% | heavy | 0.4% | critical path by 06:00 |
| System overhead | SYSTEM/SYSSTC | flat + per-workload % | – | – | – | – | – | – |

Each workload has a **response-time dispersion** σ (log-normal shape) and a **client timeout**.

### 5.3 Hardware & PR/SM

#### 5.3.1 Capacity units

- **Per-CP capacity** `cpMSU(gen, capSetting)`: a fictional table, e.g. Gen N full speed
  (setting 7) = 250 MSU/CP, setting 6 ≈ 0.68×, 5 ≈ 0.46×, 4 ≈ 0.26×. Sub-capacity CPs are
  *slower engines*: per-txn CPU *time* goes up, which matters for response times. That is the
  "short/slow engine" effect a player should feel.
- **zIIPs always run at full speed**, whatever the CP capacity setting (true on real
  hardware, and a key reason zIIP offload is attractive).
- **MP effect:** `capacity(n) = n × cpMSU × mpFactor(n)`, with `mpFactor(n) = 1 − k·ln(n)`,
  k≈0.04 (content-tunable, LSPR-like diminishing returns).
- **Workload nest intensity (RNI-like):** each LPAR has an effective RNI class
  (LOW/AVERAGE/HIGH). It is driven by workload mix and cache pressure (more LPARs busy on the
  same chip and more VL engines raise effective RNI). It scales CPU/txn by ±10%. With SMF 113
  analytics the player can see RNI and L1MP, using IBM's L1MP/RNI decision table to classify
  the workload ([IBM: Relating production workloads to LSPR](https://www.ibm.com/support/pages/relating-production-workloads-lspr-workloads)).

#### 5.3.2 Weights & entitlement

For each shared pool *p* (CP, zIIP, ICF):

```
entitlement_L (in engines) = weight_L / Σ weight(active LPARs in pool) × physicalEngines_p
```

- Weights matter only under contention. Unused entitlement is redistributed ("white space")
  to LPARs with demand and spare logical processors, in proportion to weight.
- An LPAR can never use more than `logicalCPs_L` engines' worth.
- Actual dispatch on each image is limited to its jointly allocated CP and zIIP grants. After the
  initial pool allocation, a side-effect-free dispatch probe requests CP help for unserved eligible
  work; PR/SM then reserves that help before execution. Execution grants and queueing service capacity
  are separate: queueing uses available capacity, so requesting a fraction of an idle CPC does not imply
  saturation. WLM priority trials use the same grant bounds and service capacity as current dispatch.
- **Initial capping** (hard cap to weight share) and **absolute capping** (cap in engines × 100)
  are supported.

#### 5.3.3 HiperDispatch polarity

With HiperDispatch on, PR/SM assigns vertical polarity from entitlement *E*. We implement the
published rule set (Watson & Walker, *Tuning Letter* 2022 No. 1, reprint on LPAR weights):

| Entitlement E | Polarity |
|---|---|
| 0 < E < 1 | 1 × VM (remaining logicals VL) |
| 1 ≤ E < 1.5 | 2 × VM (remaining logicals VL) |
| 1.5 ≤ E < 2 | 1 × VH + 1 × VM |
| E ≥ 2, frac(E) < 0.5 | (⌊E⌋−1) × VH + 2 × VM |
| E ≥ 2, frac(E) ≥ 0.5 | ⌊E⌋ × VH + 1 × VM |
| Remaining logicals | VL (parked unless white space exists) |

The published table starts at "E < 1.5 → 2 VM"; the second VM there keeps each VM at least half an
engine of share. Below one engine the whole share sits on a single VM, the rest VL (confirmed by
the user, 2026-10-21, PR #9).

While a soft cap holds an LPAR (§5.11.1), polarity is computed from min(E, capped engines): the cap works
through a phantom weight that lowers the LPAR's share, so it may get fewer VH/VM logicals (*MVS Planning:
WLM* 3.1 p.46).

Effects:
- **VH** engines get near-dedicated cache affinity: efficiency 1.00.
- **VM** engines share their physical engine: efficiency ~0.96.
- **VL** engines are *parked* when there is no white space; unparked VL work runs at
  efficiency ~0.85–0.90 (cache misses, higher RNI) and is the first capacity to vanish when
  the CPC gets busy.
- *Teaching moment:* changing a weight by 1 can flip a VM to a VH. The HMC screen shows
  resulting polarity live as the player edits.

#### 5.3.4 PR/SM overhead & logical:physical ratio

```
overheadFrac = base(0.01)
             + 0.006 × max(0, LtoP − 1.0)        // per pool, logical:physical ratio
             + 0.004 × (#unparked VL engines)
```

- IBM's common rule of thumb is to stay at or below **2:1 logical:physical**
  ([IBM z/VM performance tips: managing PR/SM overhead](https://www.vm.ibm.com/perf/tips/prsmovhd.html)).
  Above 2:1, overhead and dispatch elongation rise steeply (multiply the term by 3).
- Overhead is shown in the RMF Partition Data report as LPAR management time, split between
  time charged to LPARs and *PHYSICAL* time not chargeable to any LPAR.
- **Short-engine effect:** an LPAR with a small entitlement per logical CP (e.g. 0.3 of an
  engine per LCP) suffers dispatch latency, because a logical CP can be ready while not
  dispatched on a physical engine. This adds a "PR/SM delay" component to CPU delay that WLM
  *cannot fix* (WLM manages priorities inside the image, not engine access).

### 5.4 z/OS dispatcher (per LPAR, per pool)

Capacity available to the image this tick: `C = delivered physical engine-seconds × efficiency
− overhead`. Priority-ordered allocation:

```
DP 255  SYSTEM          (fixed)
DP 254  SYSSTC*         (fixed)
DP 253–249  reserved (real z/OS); the sim dispatches blocked-workload promotion at 253 and a resource group's
            minimum share at 249 (APPROX: IBM does not say where either runs), both above all goal work
DP 248  "small consumer" (real z/OS; not modelled: no period is ever one)
DP 247–203  managed periods (WLM-assigned, importance 1–5); goal periods only on 246, 244, …: the canonical ladder
DP 202  unused (the sim puts a discretionary minimum here while outside goal work misses its goal)
DP 196  every discretionary period (real z/OS: 201–192 by mean-time-to-wait; not modelled)
DP 191  quiesced work
```
(The table "as of z/OS 1.8", SG24-6472 p.65 and Enrico slide 49; SG24-7621 §3.13–3.14 gives the older one, 253 small
consumer and 252–208 managed. docs/research.md "Dispatch priorities".) Real WLM gives small consumers a high priority
and leaves them out of priority assessment, and spreads discretionary work over 201–192 by mean time to wait,
I/O-bound work higher ([`docs/research.md`](docs/research.md) "Small consumers … mean-time-to-wait"). The sim does
neither: every discretionary period runs at 196 (C4), and no period is a small consumer. The effect is small: work at
one level shares by ready units, which already favours work that wants little CPU (docs/archive/wlm-audit-2026-11.md W13).

**The ladder** (docs/wlm-design.md §5.6, `src/sim/wlm/ladder.ts`). An image's goal periods form an order of levels;
DPs are a function of it. Level *i* from the top is dispatched at `MANAGED_MAX − 1 − 2i` (246, 244, …), so an
unoccupied priority lies between occupied ones and `MANAGED_MAX` (247) is never occupied: "after a dispatching
priority change, service class periods may be remapped … such that there is an unoccupied priority between each
occupied priority" (WLM Services p.139, priority unbunching). Policy adjustment ends every interval with the ladder
renumbered this way (a run saved mid-interval keeps the order it was saved with). A period seen for the first time joins the
level of the lowest period of its importance, else a new level directly below the lowest level that holds a more
important period (the top if there is none); a new image's first ladder is one level per importance present. APPROX:
more than 22 levels (no shipped policy has 22 active goal periods on an image) merge from the bottom.

Algorithm per pool:
1. Group demand by DP level, from high to low.
2. At each level, `avail = C − consumedByHigherLevels`. Periods sharing a level split the
   available capacity **by ready units, max-min fair**: z/OS dispatches equal-DP work from one queue, a turn per
   ready unit, so each period gets `min(demand, units × L)` for one fair level `L`, and what light work leaves goes
   to the rest. Units: an address space's TCBs/SRBs (`content/subsys.ts` `DISPATCH_UNITS`, at least one), one per
   running batch job, and for transactions one per engine of new arrivals. A backlog adds demand but no units
   (APPROX: unserved work waits in subsystem queues), so a backlogged class cannot crowd out light work at its DP.
   A period's grant is split among its slices the same way (the level is solved on period totals, APPROX).
3. **CPU queueing delay** even when demand is fully granted: use an **Erlang-C (M/M/c)**
   approximation with `c = online logical engines (unparked)` and `ρ = utilisation by work at
   ≥ this DP`. Delay ratio `Wq/S = ErlangC(c, ρ·c) / (c·(1−ρ))`, with ρ clamped to 0.995 and
   overflow carried as backlog. This yields the real behaviour: a 2-way at 90% hurts far more
   than a 12-way at 90%.
4. **zIIP-eligible demand** goes to the zIIP pool first. If zIIPs are saturated and
   `IIPHONORPRIORITY=YES`, overflow is allowed onto CPs at the work's DP, after a "needs help"
   latency penalty. It is reported as IIPCP ("zIIP-eligible on CP"). Discretionary work
   gets no zIIP help ([IBM Db2 12: configuring zIIPs](https://www.ibm.com/docs/SSEPEK_12.0.0/perf/src/tpc/db2z_ibmziip.html)).
   Honor Priority NO normally blocks the service class's overflow. For transaction-managed CICS
   regions, any participating transaction class at DEFAULT permits the region's work to overflow;
   only all NO blocks it (WLM Planning 3.1 p.121–122). APPROX: all CICS transactions on one image
   share its AORs, so if any AOR is TRANSACTION this mix governs all its CICS transaction slices;
   TRANSACTION AOR/TOR address-space CPU uses the same mix. Only CICS classes with arrivals,
   current CPU demand or queued CP/zIIP work on that image participate. With none, the address
   space uses its own class again. REGION/BOTH address spaces and DDF enclaves retain their own
   settings; discretionary periods remain ineligible and system `IIPHONORPRIORITY=NO` overrides
   the mix. CICS and DDF slices sharing a service class keep separate overflow permissions but
   one service-class goal/report row. No per-region transaction assignment is modelled.
   If the LPAR has no zIIPs, *all* eligible work runs on CP. That costs MSU and software
   dollars, a planted flaw in the starting scenario. IIPCP is reported only where a zIIP is defined
   to the image, online or reserved; with none, the eligible time on CPs is plain CP work and APPL% IIPCP
   is 0 (*Init & Tuning* 3.1 p.431; PROJECTCPU defaults NO, p.434). PROD2's reserved-only zIIP keeps its
   IIPCP reporting for planning (p.431).
5. **Blocked workload support:** periods that got 0 CPU for longer than `BLWLINTHD` (default
   20 s) get a trickle of promotion, capped at `BLWLTRPCT` (default 0.5%) of LPAR capacity.
   This matters for priority inversion (§5.6). It does not apply to zIIPs
   ([IBM WSC: blocked workload support](https://www.ibm.com/support/pages/system/files/inline-files/blocked_v3.pdf)).
6. **Resource group caps/minimums** (§5.5.6) and **discretionary capping** (§5.5.5) are applied
   as constraints during allocation.
7. **CPU Critical** periods: lower-importance work may never be assigned a DP ≥ theirs. It does
   *not* protect them from equal or higher importance work. When the DPs break it (a policy activation
   that newly sets CPU Critical keeps the old DPs), policy adjustment first lowers the less important
   periods below the protected DP, then assesses receivers as usual.

Outputs per period: `cpuUsingFrac`, `cpuDelayFrac` (split into *dispatch delay* and *PR/SM
delay*), `ziipUsing`, `ziipDelay`, `iipcp`, `cappingDelay`.

### 5.5 WLM: goals, PI, sampling, policy adjustment

#### 5.5.1 Service definition model

- **Service definition** → policies (one active, plus overrides) → **workloads** (reporting
  groups) → **service classes** → **periods** (goal, importance, duration in service units).
- Goal types: **average response time**, **percentile response time** (percentile 1–99),
  **execution velocity** (1–99), **discretionary**. Discretionary is allowed only in the last
  period.
- Importance 1 (highest) to 5.
- Attributes: CPU Critical, Storage Critical, Honor Priority (zIIP overflow), resource group,
  I/O priority group.
- **Classification rules** per subsystem type (CICS, DDF, JES, STC, TSO, MQ, OMVS) with
  qualifiers: TN (transaction/job name), UI (userid), CI (correlation ID), PK (package),
  PN (plan), TC (job class), SPM, SY (system), nested rules. Default class per subsystem.
  Patterns use WLM syntax: `%` masks one character (trailing `%` may match none), `*` is a
  wildcard only last or alone and a literal elsewhere (WLM Planning p.104).
  Anything unmatched in a non-STC subsystem goes to **SYSOTHER** (discretionary). The classification
  editor shows every supported subsystem, including empty panels with their defaults, so the first
  rule can be prepared before new work arrives.
- **Report classes** (pure reporting, cost nothing) — required for granular RMF views.
- CICS/IMS region management: "Manage Region Using Goals Of TRANSACTION | REGION | BOTH" on each STC/JES
  classification rule (inherited by sub-rules; WLM Planning p.122, p.211). TRANSACTION regions are transaction
  servers. They and the CICS transactions they serve are dispatched at the DP of a **server period** (`$SRMS001`, one
  per system, APPROX; IBM forms one dynamic internal service class period per set of regions serving the same
  classes, SG24-6472-03 p.86–88). The served transaction classes are its goal receivers and donors and it is their
  resource receiver or donor (WLM Services p.138): a served class as receiver raises the server period, every class it
  serves moves with it (the free ride, SG24-6472-03 p.62–63), and as a donor it counts as meeting its goal only while
  all of them do. Served classes report the server period's DP. The region class is ignored for its server regions
  (SG24-6472-03 p.89); a region class with no other member on the image (each such class) has no PI, is neither
  receiver nor donor, gives new work no level to be placed at, and reports the server period's DP. REGION and BOTH regions run
  at their class's DP. REGION
  regions don't report their transactions' response times to any service class, only to report classes, so WLM
  can't manage those classes; BOTH (meant for TORs) keeps tracking them (WLM Planning p.123). A transaction's
  wait for TRANSACTION regions counts as its CPU delay, so a starved region makes its transaction class a CPU
  receiver (SG24-7621 p.81, p.126); a wait for REGION/BOTH regions stays a dependency (OTHER) delay.
  **Not a player lever** (user decision 2026-11-05, game simplicity): the sim models all three, but the policy
  editor and play CLI refuse setting a rule's mode (clearing one back to the default is allowed, since TRANSACTION is
  the only mode a player can reach); every scenario ships with all regions at TRANSACTION. The realism lab and tests still drive REGION/BOTH.
- CICS transaction classes (any class a CICS rule or the CICS default points at) take one period with a
  response-time goal. The editor warns on velocity, discretionary or multi-period goals ("not supported",
  WLM Planning ch. 9–10) and refuses a resource group on such a class, the one case IBM documents the ISPF
  application rejecting. The sim does not change how it manages such work.

Built-ins (cannot be edited): **SYSTEM** (DP 255), **SYSSTC** (DP 254), **SYSOTHER**.
System-critical address spaces (*MASTER*, WLM, XCFAS, GRS, CONSOLE, SMF, CATALOG, …) are forced
into SYSTEM regardless of rules, as z/OS does
(SG24-7621 §3.13).

#### 5.5.2 Using/delay states & velocity

Per tick, per period, we derive "sample" fractions as if sampled every 250 ms:

- **Using:** CPU, zIIP, I/O (I/O in velocity only if I/O priority management on).
- **Delay:** CPU, zIIP, I/O (in velocity only if on), paging/storage, capping, MPL/swap, queue (initiator/thread wait).
  I/O samples are reported either way (WLM Planning p.115).
- **Idle / unknown:** excluded from velocity.

Address-space processor delay uses offered processor demand times the queue ratio plus unmet demand, bounded
by the ready units left after using, I/O, storage and CAP states (WT-16; RMF Report Analysis 3.1 p.539–540).
APPROX: unserved eligible work joins the CP demand estimate only when it may overflow (or no zIIP is online),
otherwise the zIIP estimate; it is not counted in both. This keeps starved units visible: better service at fixed
demand and queue estimates cannot worsen velocity. Transaction queue/response-time estimates are unchanged.

```
EXEC VELOCITY % = USING / (USING + DELAY) × 100        (SG24-7621)
```

Velocity is notoriously sensitive to engine count, which is realistic and a trap. Db2's
guidance gives achievable velocity for its address spaces by CP count: 1–5 CPs → 50–70,
6–15 → 60–80, >15 → 70–90 ([IBM Db2 12: velocity goals](https://www.ibm.com/docs/en/SSEPEK_12.0.0/perf/src/tpc/db2z_determinevelocitygoals.html)).
The sim reproduces this: on small LPARs, high velocity goals are unachievable however much
priority they get.

#### 5.5.3 Performance Index

| Goal | PI |
|---|---|
| Average RT | actual avg RT / goal |
| Percentile RT | (bucket RT at which the goal percentile is reached) / goal RT; clamped to **[0.5, 4.0]** (reported). Policy adjustment projections extend it past 4.0 from the mean RT (log-normal, `PCT_PROJECTION_SIGMA`, APPROX) |
| Velocity | goal velocity / actual velocity |
| Discretionary | fixed **0.81** |

**Percentile buckets** exactly as WLM/RMF: 14 buckets with bounds at 50%, 60%, 70%, 80%, 90%,
100%, 110%, 120%, 130%, 140%, 150%, 200%, 400% of goal, and >400%
(SG24-7621 §3.10; bucket boundaries confirmed against
[Colin Paice's walkthrough of RMF WLM reports](https://colinpaice.blog/2021/06/27/one-minute-mvs-performance-work-load-manager-looking-at-wlm-reports/)).
For fluid transactions we fill buckets from the log-normal response distribution, Φ((ln b − μ)/σ), times
completions. A completed batch job contributes one observation to the bucket containing its queue-plus-elapsed
response time, in the service-class period it ran in when it ended (WLM Planning 3.1 p.71; WT-12).
Its assigned report class receives the same completion, response-time sum and bucket observation (p.113).

PI is tracked **locally** (per system) and as a **sysplex PI**, computed from the systems' accumulators summed
(completions, response-time sums, buckets, using and delay samples), then one PI (`sysplexPis`), not as an average of
local PIs ([`docs/research.md`](docs/research.md) "The sysplex PI is the primary criterion…"). The PI window is one
exponential decay, 0.85 per tick (`ACC_DECAY`, an effective window of 1 ÷ (1 − 0.85) ≈ 6.7 ticks, about 67 s).
Average and percentile measured PIs are absent once the decayed completion count is at most 1e-9; this numerical
cutoff is part of the sim's fixed-window approximation, not an IBM lifetime rule. The window
does not lengthen when completions are sparse (real WLM keeps history rows of growing length; practitioner source,
[`docs/research.md`](docs/research.md) "Net value at a high level…"). Fluid transactions never show small-sample
variability: completions are fractional and every tick spreads a full distribution over the buckets, so a period
with one completion a minute has a smooth PI where real WLM's would vary ([`docs/research.md`](docs/research.md)
"Work with a response-time goal should have at least three completions…"; docs/archive/wlm-audit-2026-11.md W14). Not modelled,
by design of the fluid model.

#### 5.5.4 Policy adjustment (every tick = 10 s, per system)

Modelled on SG24-7621 §3.12–3.15 and the WLM patents. Two kinds of PI, each with one job (docs/wlm-design.md §5.2):

| PI | Computed from | Used for |
|---|---|---|
| management PI: local | this image's accumulator, without transaction-server regions' samples (`goalPi`) | receiver list (second), donor "happy" test (the worse of local and plex, §5.5.4 "Donor order"), "missing its goal", resource-group minimum, discretionary capping |
| management PI: sysplex | all images' accumulators summed, then one PI (`sysplexPis`) | receiver list (first), "missing its goal", the WLM Activity log's `PI=` |
| projected PI | the dispatcher model on the projection input (sustained demand, below), percentile goals through `projectedPercentilePi` (past 4.0 from the mean RT), velocity capped at 10 × goal by the content coefficient `VELOCITY_FLOOR` (`src/content/wlm/tuning.ts`): `base` at the current DPs, `after` at a trial's | every test a trial is judged on: receiver value, donor harm, net value |

No test mixes them. A candidate whose `base` is already ≤ 1 (or unknown) is recovering by itself: it is traced
`RECOVERING`, gets no trials and uses no projection budget.

**Counting checks (PR-20, reporting only).** A candidate checked on an adjustment without a trial search is a
candidate check, not an assessment: `NOT_FIXABLE` (no CPU or zIIP delay reaches the bottleneck fraction) and
`RECOVERING` both set no skip clock and run no projections. `inspect … wlm-stats --streaks` reports runs of 30+
consecutive such checks on one period of one image, with the bottleneck, first/last check and count; the outcome and
bottleneck must stay the same and the period must be present in each image's adjustment. These streaks are separate
from the 30-assessment episodes, which count only trial-search assessments. A skip-clock retry is an adjustment where
the candidate is listed but not assessed; the player's no-action note every 30 ticks is one log entry, not one check
or a deduplication. None of this changes skip clocks or bottleneck selection.

Real WLM uses the sysplex PI as the primary criterion
for receivers, donors and assessing a change ([`docs/research.md`](docs/research.md) "The sysplex PI is the primary
criterion…"); the sim chooses receivers on it and judges a change on projections, as WLM Services p.144 describes.

**Sustained demand** (`projectionInput`, `src/sim/wlm/projection.ts`). Real WLM assesses a priority change from each
period's maximum and achievable demand, taken from sampled history (WLM Services p.144). The sim projects with this
tick's evaluation input, adjusted so one quiet tick or one burst does not decide: a period whose arriving demand this tick is under its smoothed demand (`ScpAcc.demandCp`, `demandZi`) is lifted to it, at most `demandUpliftMax` times (never lowered: a rising load is believed at once), and a transaction backlog adds at most `backlogBoostFrac` of the slice's sustained demand instead of draining whole in one interval. Both were measured apart (docs/archive/wlm-audit-2026-11.md §9.5): without the uplift Midwest's moves undone within two minutes go from 0 to 17; without the bound Harbourline's go from 4 to 12. Caps, I/O,
paging, promotion, capacity and transaction timeouts stay as this tick (a projection without the timeout gives a
response-time PI no upper scale; docs/wlm-design.md §5.4). APPROX. Running batch jobs
(`SliceSpec.fixedDemand`) are exact: never lifted, and left out of the sustained demand they would be compared with.
The bound can hide a runaway's backlog, so a receiver whose transaction backlog the bound cut and whose management PI
is over `projectionTrustMax` (4) times its `base` is not raised (`PROJECTION_DISAGREES`; donor moves are still tried;
a percentile PI stops at 4.0 and never trips it; docs/wlm-design.md §5.4). The same bound can hide what a runaway's backlog
would take from whatever ends up below it, so no trial puts a holder below a period that is missing its goal with a
backlog the bound cut, unless it was below it already (`PROJECTION_DISAGREES`, no projection spent; WT-09, §9.12).

```
for importance in 1..5:
    candidates = periods at this importance with sysplex PI > 1 (worst PI first),
                 then remaining periods with local PI > 1 (worst PI first)
                 // APPROX: no receiver that meets its goal (IBM's last case, SG24-6472 p.63)
    for receiver in candidates:
        if receiver's skip clock has not expired and > skipClockMinMissing (5) goal periods on the image
           miss their goals: record SKIP_CLOCK & continue          // z/OS 1.11 exception: few missing, no clock
        if managed delay (CPU, zIIP, I/O in velocity, storage, queue) < needsHelpDelayFrac of samples
           (the goal PI's samples: transaction-server regions left out):
            record NO_MANAGED_DELAY & continue                                    // nothing a priority can help
        bottlenecks = CPU and zIIP, largest delay first, each ≥ bottleneckMinFrac of the managed delay
                      (waits for locks, servers, the CF and capping are not managed delays; docs/wlm-design.md §5.7)
        if none: record NOT_FIXABLE (largest managed delay: I/O, storage, queue) & continue
        base = projected PIs at the current DPs (one evaluation, made when first needed)
        if base[receiver] ≤ 1 or unknown: record RECOVERING & continue      // no trials, no budget
        if the interval's projection budget is spent: record BUDGET & stop  // no clock: next search starts here
        for each bottleneck in turn, until one is accepted:
        build an atomic plan on a copy of the ladder (docs/wlm-design.md §5.3):
            propose one receiver step; a named net-value blocker may be carried to its level
            continue safe receiver steps until blocked, then try donors; a retained donor opens another receiver stage
            a failed join may be assessed with the following split as one two-step proposal (APPROX)
            judge every proposal's net value against the original base, including every batch-recovery round
            keep safe intermediate proposals even without sufficient receiver value; donors must improve on the partial plan
            cap retained UP/CARRY/DONOR moves at maxPlanSteps (6); charge only real projections to the interval budget
            commit all moves together only with receiver value ≥ max(10% of (base − 1), 0.05)
            otherwise discard the complete plan; budget exhaustion preserves WT-05's clocks and resume cursor
        every action rejected: if > skipClockMinMissing goal periods miss their goals:
            skip clock = now + rejectedSkipTicks + 1    // first tick it may be assessed again
            next receiver
    // at most ONE receiver helped per interval per system
```

- **Moves and plans on the ladder** (WT-06/WT-08). A receiver shares the next level or splits above its mates;
  a donor joins the receiver's level or splits below it. A secondary receiver may be carried with a raise. The
  complete plan is judged on one original PI basis, and is applied atomically or rolled back (SG24-6472-03,
  March 2008, PDF p.67–68; WLM Services p.137–138). APPROX: one named carry per raise, a bounded join-and-split
  repair, six retained moves, and summed equal-importance harm. Donor order is fixed at the original ladder but
  donors now below the receiver are skipped. More-important missing work is not passed, and a more-important
  period meeting its goal may never cross PI 1.0, even within harmEps. Zero-gain safe receiver steps can be
  retained, but an accepted whole plan must meet receiver value. Logs list UP/CARRY/DONOR with canonical DPs;
  an `(above X)` anchor explains splits whose mover keeps its number while old mates move down. Traces show
  each proposal's base → after, structured blocker and RETAINED/ACCEPTED distinction. CPU protection, the
  missing-goal rule and the trust limit use no projection budget; every retry that does project costs one.
  Each newly started skip clock logs the failed plan's reason once, including between periodic no-action log
  points; safe partial plans with insufficient final receiver value say "gain too small". Monitor III and
  `inspect --moves` describe the entire committed plan.
- **Skip clock and the delay test.** A receiver whose every action was rejected skips the next `rejectedSkipTicks`
  (3) adjustment cycles and is reassessed on the fourth; the clock stores the first tick it may be assessed again. A
  helped receiver gets no clock and can be helped again 10 s later (WLM Services p.145, p.148–149; the length is
  IBM's 3 policy adjustment cycles, Sinram, SHARE 2010 session 7777 p.11, one value on every difficulty). The clock is not honoured while at most `skipClockMinMissing` (5) goal
  periods on the image miss their goals (the z/OS 1.11 exception, same source; APPROX: the count is per image, as
  policy adjustment is, because IBM does not say whether it is per system or across the sysplex). A period whose
  managed delay is under `needsHelpDelayFrac` (2 %) of its samples is not assessed (WLM
  Services p.144: no delay samples for a resource SRM manages, no help; a fluid model never has exactly none). The
  samples are the ones the goal PI is taken from: a transaction-server region's are left out, as they are managed to
  the goals of the transactions it serves (WLM Planning p.122), and so is its capping delay. The
  clock lives in `ScpState.skipUntilTick` and the log's no-action note ends `next look hh:mm:ss`. A clock set because
  the trust limit rejected every raise skips its next 3 cycles (30 s) and reassesses on the fourth even if the other
  image's PI improves sooner.
- **Projection budget.** Each projection re-runs §5.4, so the search makes at most `maxProjectionsPerInterval` (12)
  per image per interval, over all importances (the tick budget, I16). Rejections that need no projection (CPU
  protection, the missing-goal rule, the trust limit) cost none, and neither does a `RECOVERING` candidate.
  This counts proposal projections, not evaluator calls: the shared base and a proposal's internal batch-recovery
  rounds are outside that count, preserving WT-05's accounting. When the proposal budget
  is spent the search stops (`BUDGET`) with no clock, and the next interval's search starts at the receiver it
  stopped on (`ScpState.resumeSearch`), then wraps to the top; when the skip clock is not honoured (RF-03) it starts
  after that receiver, which would otherwise spend the budget again every interval. A search that restarted at the top every interval
  could cycle through hopeless receivers forever, their clocks expiring just as the last were reached, and never get
  to the ones behind them. The cursor stays put when a move is accepted and is cleared when a search reaches the
  end of the list. A receiver that had the whole budget and still ran out is clocked like a rejected one when the
  clock is honoured; at five or fewer missing periods it starts no clock and the search resumes after it (RF-03),
  or it would keep everyone behind it out (I12). Real WLM examines every candidate at an importance before moving down (SG24-7621 p.105–106);
  with skip clocks the budget rarely binds.
- **Donor order** (WT-07). Goal periods at or above the receiver using at least `donorMinEngines` (0.01) of the
  bottleneck's processor: smoothed CP + IIPCP for CPU, smoothed zIIP engines for zIIP (`acc × (1 − accDecay)`).
  Happy periods (`max(local PI, sysplex PI) < 1`) first, lowest PI first, importance ignored; then the rest from
  importance 5 up, lowest PI first. A period missing its goal and more important than the receiver is excluded.
  Ties use the period key; at most `donorsPerReceiver` (3) are tried. A happy more important donor still must pass
  CPU protection and the projected harm check. Discretionary work is below the managed ladder and cannot donate
  through a DP move. Sources: WLM Services p.138 and p.147, SG24-6472-03 (March 2008) p.59–60; resource use,
  SG24-7621 p.105. APPROX: exponential use history, threshold and donor limit; a period with no PI yet counts as
  missing its goal (last at its importance, never when more important; one rule, `managementWorstPi`, also used
  below). Happiness takes the worse of the local and sysplex PI although IBM names the sysplex PI the primary
  criterion (WLM Services p.138): the local PI "is always used and not overruled by the sysplex PI", and a period
  happy across the plex but missing locally is a receiver (SG24-6472-03 p.54–55), so it is not a happy donor; a
  donation is also judged on this image's projection. A plex-first revision tried for PR-19 (local PI as the
  tie-break) gave two DDFPRD#1 reversals within two minutes on the Midwest one-day run, where RF-03 allows one
  (`tests/sim/wlm-realism.test.ts`; without the tie-break it gave one, as the worse-of does; 2026-11-17). The pool is holders: a server period (WT-09) is one donor for the CICS classes it serves,
  judged by the worst of their PIs and the most important of them.
- **Missing goals are not passed.** A less important receiver never moves to or above more important work that is
  missing its goal (or has no PI yet) and uses at least `donorMinEngines` of processor, whatever the projection says: a period at the
  floor of the queueing model shows no further projected harm (the 1994 patent p.19, FIG. 8; Enrico slide 52;
  neither is product documentation). On a capped image where the important work misses for hours this freezes WLM
  below it, and the log says why (`harms ONLHI#1, more important`); user decision 2026-11-10, docs/wlm-design.md §5.3 (the missing-goal rule).
- **Non-WLM-fixable bottlenecks** (lock contention, a starved dependency server, PR/SM delay,
  soft-cap delay) cannot be fixed by WLM. It flails, and RMF shows the receiver unhappy with
  little CPU delay (for CICS: little READY in its work manager breakdown, healthy serving AORs in SYSWKM), and the WLM
  log reads `mostly waiting, CPU delay n %: not WLM-fixable` when waits are most of its samples (WT-10).
  *This is the key diagnostic pattern the player learns.* LPAR capping (soft or
  absolute) is the exception: it shows as CPU delay, with Partition Data WLM% (soft capping) or the
  ABS CAP flag as the clue; WLMGL CAP delay is resource-group and discretionary capping only
  (*RMF Report Analysis* p.401, p.540).
- Other WLM actions at lower cadence: start/stop **WLM-managed initiators** (batch queue delay),
  adjust **MPL**, **storage protection**, **I/O priority**. Server address-space priority via topology is part of
  policy adjustment itself (the server period above, WT-09).
- A *WLM Activity* log (unlocked by Monitor III) shows each decision:
  `10:41:20 SYS1 RCVR=DDFMOB P1 PI=1.84 BTLNK=CPU DONOR=BATCHPRD DP F3→F1`. A served CICS class names the period that
  moves: `RCVR=ONLMED#1 (regions $SRMS001) PI=… BTLNK=CPU UP $SRMS001 DP F2→F4` (the log is the game's SMF 99 view;
  in z/OS the internal periods are visible only there, SG24-6472-03 p.86).
  With no move taken it names the first move it tried and why it failed, so "why didn't WLM raise it?" is answered
  from the log alone: `… ONLCARD#1 PI=4.00 BTLNK=CPU no action with net value (ONLCARD#1 DP F4→F6 rejected: harms
  DDFMOB#1, equal importance)`. On WLMGL and SYSWKM a CICS region managed to the transactions' goals (Manage Region
  Using Goals Of = TRANSACTION) is marked as managed that way: its own service class's goal is not used, while under
  REGION or BOTH the region is managed to its own class's goal and nothing is said (WLM Planning p.120, p.122–123).

#### 5.5.5 Discretionary goal management

Happy periods may be internally capped to give discretionary work cycles, only if *all* hold
(SG24-7621 §4.22): not currently receiver/donor; not in a resource group; not a small consumer;
velocity goal ≤ 30 **or** RT goal > 1 min; projected PI < 0.7; not a significant recent
receiver candidate.

#### 5.5.6 Resource groups

- **Type 1:** service units/second, sysplex scope. **Type 2:** % of LPAR share, system scope
  (LPAR share = min(weight share, LP cap, defined capacity)). **Type 3:** CPs × 100, system
  scope. The editor converts a type 1 limit to MSU (277.8 SU/s per MSU) and to CPs at each CPC's
  speed (`suPerCpuSecOf`); type 4 (MSU) is not modelled.
- **Maximum** is always enforced (cap). **Minimum** is honoured only while the group's work
  misses goals, even if that hurts more important work (SG24-7621 §4.16–4.19).
- **Minimum service check (WT-11):** the group's smoothed CP consumption (including IIPCP, excluding zIIP) must
  be below its resolved minimum. Goal members require local PI > 1; a discretionary member requires CPU delay.
  Its minimum share runs at 249 before goal work meeting its goals, or at 202 below goal work while any goal
  period outside the group has local PI > 1 (SG24-6472-03 p.63, cases 1–3; WLM Planning 3.1 p.57–59).
  APPROX: dispatch shares implement the receiver order, and current local PI gates discretionary priority rather
  than a projection of whether the new allocation would make other work miss its goal.
- Capped work is non-dispatchable during sleeping slices (*WLM Planning* 3.1 p.60 notes 4–5).
  PR/SM planning and z/OS dispatch share one cap calculation, including queued work. The fluid model
  applies the CP awake fraction to zIIP-eligible demand too; without online zIIPs, eligible work counts
  toward the CP maximum. Overflow from saturated online zIIPs also stays within that CP budget
  (APPROX: unused overflow grants wait for the next tick rather than reallocating capacity).
  Type 1's sysplex demand split includes backlog. Discretionary caps use the same path.
  LPAR busy and physical busy count dispatched cycles, including modeled overhead, rather than unused
  capacity offered by PR/SM (*RMF Report Analysis* 3.1 PDF p.389 (printed 349), PDF p.98 (printed 58)); MSU
  consumption is that dispatch less the LPAR management share, the effective dispatch time RMF's MSU ACT uses
  (PDF p.401 (printed 361), PDF p.98 (printed 58)); MVS busy excludes sleeping demand.
  APPROX: continuous awake fractions, without the real 1/256 slice granularity or recovery-boost exceptions.
- Max 32 per definition; one per service class.
- **Region groups cap their transactions.** CICS transaction CPU is consumed in the AORs, so a group on the AOR
  class caps the transactions (*WLM Planning* p.60 note 1). A workload's `hostRole` names its host region role; its
  transaction slices are members in proportion to the CPU share of their LPAR's host regions in the group (APPROX:
  ignores CPSM routing away from capped AORs). The cap is the one effect: no `depDelay` from the host role. A cap on
  a server region (TOR, Db2, MQ) lowers its health (`got / (want + cut)`), so dependents slow (§5.6).

### 5.6 Dependencies & server address spaces

Every unit of business work flows through a **dependency chain** of server address spaces. Each
server has a health score per tick:

```
health_s = clamp( granted_s / demand_s , 0, 1 )         // CPU-starvation health; demand includes CPU a WLM cap withheld
         × availability_s                                // 0 if down
         × internalLimit_s                               // e.g. thread/MXT/QR saturation
```

Dependents pay a **dependency delay** per request:

```
depDelay = Σ_over_servers  baseLatency_s × ( 1/max(health_s, ε) − 1 ) × criticality_s
```

The delay shows in RMF as *unknown/other* delay or elongated queue time, not as CPU delay
of the transaction class. That makes it hard to spot and very realistic.

Below a starvation threshold the form above stops applying, because the delay is no longer the whole story: a
server whose own cap withheld its CPU and which was granted a tiny share of its demand is not merely slow, it
carries almost nothing. With any of a workload's server roles capped (`sliceCut` > 0) and below
`SERVER_STARVATION.healthBelow` (a content coefficient, FICTIONAL) on the previous tick, the workload completes at
that role's granted share:

```
share = min( health_s ) over its server roles below the threshold
completions = share × arrivals          // the rest times out in the dependent's own limits (MXT, DBAT, slot queues)
CPU demand  = share × the offered cost  // their CPU follows completions: a timed-out request does not run
```

APPROX: the dependent's queue is fluid, so the waiting part is a timeout fraction rather than a per-request queue,
and a timed-out request's CPU is not charged; only roles recorded on the dependent's own image are seen, so work
served from another image keeps the latency form. An image-wide CP shortage is not a capped role and keeps the bounded
delay, because it takes the dependents' own CPU with it, and neither is a role starved only by a lowered importance or
by competition: the rule models a server whose own cap (resource group, discretionary cap) withheld its CPU. Only the
CPU demand follows completions: I/O, the Db2 rate and the MXT/DBAT slot queues still see the arrivals, so the surviving
fraction's response time is dominated by the queue it piles up in (the entry's "times out there") rather than by the
bounded dependency delay, and RMF still reports the arrivals' I/O. Above the threshold the bounded delay is unchanged.

**Dependency graph (starting scenario):**

```
        ┌──────────── everything ─────────────┐
        │ *MASTER* XCFAS GRS CONSOLE SMF WLM   │  (forced SYSTEM)
        │ JES2 VTAM TCPIP RRS LLA VLF SMS      │  (SYSSTC by default)
        └──────────────────────────────────────┘
               ▲                  ▲
   CICS txns → CICS TOR → CICS AOR → Db2 (DBM1, MSTR, IRLM) → CF lock/GBP
   DDF txns  → TCPIP → Db2 DIST → DBM1, MSTR, IRLM → CF
   MQ msgs   → MQ CHIN → MQ MSTR → CICS bridge → Db2
   Batch     → JES2 initiators → Db2 (batch threads) / DFSMS / catalog
   All Db2   → IRLM (locks), DBM1 (BP & I/O), MSTR (logging; log write I/O)
```

**Canonical traps** (all real; the game teaches each one):
- IRLM not in SYSSTC → lock-wait spikes for *every* Db2 user.
- MSTR/DBM1/DIST in a low-importance velocity class → DDF and CICS degrade while their own
  classes show little CPU delay (priority inversion). IBM recommends one high-importance
  (typically importance 1) velocity class for MSTR/DBM1/DIST/WLM-SPAS, and IRLM, TCP/IP and VTAM
  in SYSSTC ([IBM Db2 12: velocity goals](https://www.ibm.com/docs/en/SSEPEK_12.0.0/perf/src/tpc/db2z_determinevelocitygoals.html)).
- A CPU-heavy task wrongly placed in SYSSTC → starves *all* managed work (there is no goal
  above it).
- A low-importance batch job holding an ENQ/lock needed by online work → blocked-workload
  promotion trickles help; ERV and BLWLINTHD tuning (IEAOPT) are levers.
- TCP/IP starved → everything network-facing collapses at once.

### 5.7 I/O subsystem

DASD response time, per RMF's standard decomposition: **IOSQ + PEND + DISC + CONN**.

- **IOSQ** (queued in z/OS for the device): M/M/c on device-level concurrency, with
  `c = 1 + HyperPAV aliases available`. Alias pool shortage → IOSQ rises. Ideally ≈ 0.
- **PEND** (channel/director/host adapter path): grows with FICON/port utilisation.
- **DISC** (cache miss/back-end): `missRate × backendLatency`, back-end utilisation inflating.
- **CONN** (data transfer): bytes / channel speed.
- WLM **I/O priority** orders IOSQ queues (small effect, real).
- **zHyperLink** (unlockable): synchronous reads for Db2 at very low latency for eligible
  I/O, at a CPU cost (sync I/O spins).
- Db2 **log write** latency is MSTR-critical: slow log I/O raises commit time for all
  updating work.

### 5.8 Storage

- **Real memory per LPAR** against working-set demand (sum of address spaces + Db2 buffer pools +
  CICS DSAs + system). If overcommitted, paging delay feeds into "storage delay" samples, and
  **Storage Critical** classes are protected first: they page nothing, and the frames they keep come from
  unprotected work, more from less important work, so the image's paging doesn't shrink.
- **Db2 buffer-pool hit ratio** follows a working-set curve:
  `hit = 1 − missBase × (BPsize / workingSet)^(−α)`, so more memory means fewer I/Os per
  transaction (and less CPU, since I/O has a CPU cost). Buying memory and resizing BPs is a
  powerful, realistic optimisation.
- **CICS short-on-storage (SOS)** event: when a region's EDSA (EDSALIM) cannot hold its in-flight tasks, CICS defers attaches and the work queues for task slots (see §17).

### 5.9 Coupling facility & data sharing

- Per CF image: CF CPU utilisation from request rate × service cost per request type.
- **Guideline: keep each CF below ~50% busy**, leaving white space so the other CF can absorb
  rebuilt structures ([IBM: Parallel Sysplex performance topics](https://es.slideshare.net/slideshow/parallel-sysplex-performance-topics/7674725)).
- **Sync service time** grows with CF utilisation. On **shared CF engines**, sync service time
  can stretch from microseconds to milliseconds, and z/OS's heuristic converts requests to
  **async**. Async requests are slower and cost more z/OS CPU
  ([IBM: sync/async heuristic](https://www.ibm.com/support/pages/system/files/inline-files/Sync_Async_Heuristic.pdf);
  [IBM docs: sync→async conversion](https://www.ibm.com/support/knowledgecenter/en/SSLTBW_2.2.0/com.ibm.zos.v2r2.ieaf100/huer.htm)).
- **Link distance:** each connected system sees its own service: the structure's sync time plus a
  10 µs/km round trip to its CF (to both copies when duplexed), then the sync→async heuristic on that
  system's own sync time. CPCs carry a `siteKm` (Harbourline's CPC2 is 15 km out). CF Activity follows
  the Postprocessor layout: a STRUCTURE SUMMARY listing every structure copy with duplexed pairs marked
  PRIM/SEC (*RMF Report Analysis* p.365), STRUCTURE ACTIVITY per structure copy × connected system
  (requests, sync/async %, sync and async service, p.372–374) and SUBCHANNEL ACTIVITY per CF × system
  with the estimated distance to that CF (p.376, p.378). A duplexed request also drives the secondary
  (writes only for a GBP), so the secondary's CF shows that traffic; both copies report the duplexed
  request's elapsed time (APPROX: real RMF times each copy's operation separately).
- **Dynamic CF dispatching / thin interrupts** on a shared CF improves response consistency
  (player toggle).
- Sync requests **spin on the z/OS CP**, so slow CF responses *burn z/OS CPU*. That is a hidden
  MSU cost the player discovers with CF Activity reports.
- **Lock structure:** global lock contention rises with update intensity and with batch overlapping
  online. STRUCTURE SUMMARY shows it as CONTENTION % on the lock structure, from the same sysplex
  lock index that drives Db2 lock wait (RMF Report Analysis p.85; FICTIONAL mapping: 5 % per index
  unit, capped at 90 %). APPROX: the column is Monitor III CFACT's; the real Postprocessor CF Activity report shows
  lock contention as request counts (-CONT / -FALSE CONT, p.373). Serialized LIST structures report none, and false contention (hash
  collisions) is not modelled.
- **Structure duplexing** (opt-in resilience) doubles some traffic and adds cost.
- CF link failure event: CF requests reroute or slow down. Losing a CF forces a structure
  rebuild on the surviving CF, which needs white space.

### 5.10 Subsystem specifics

#### 5.10.1 CICS

- **TOR → AOR routing** via CICSPlex SM: round-robin, by weight, or WLM goal-based (unlock).
- **QR TCB limit:** non-threadsafe work in a region serialises on one QR TCB, which can use
  at most **one engine's worth of CPU**. A busy AOR whose QR TCB nears 100% of one engine gets
  sharply rising internal queueing, *however idle the LPAR is*
  ([IBM CICS threadsafe white paper](https://public.dhe.ibm.com/software/uk/itsolutions/leveragingmiddleware/new-face-of-cics/cics-threadsafe-whitepaper.pdf)).
  Fixes: add AORs (memory and a change), or invest in a "threadsafe conversion" project
  (multi-day, cuts QR dependence; TCB switching costs vanish too).
- **MXT** (max tasks, 10–2000): above it, tasks queue (queue delay). Throughput is bounded by MXT ÷ hold time; the
  excess queues across ticks without bound and times out (FICTIONAL 60 s); M/M/c wait below the limit (*CICS Performance* p.89).
- **Region management** under WLM: TRANSACTION vs REGION goals (§5.5.4).
- **CICS SMF 110 monitoring** (analytics unlock) gives per-transaction CPU and wait breakdowns
  but adds ~3–5% CPU per transaction (tunable).

#### 5.10.2 Db2 & DDF

- Address spaces: MSTR, DBM1, DIST, IRLM (§5.6 placement).
- **DDF enclaves:** each DDF request is an enclave classified under subsystem type DDF. A
  **multi-period** class is typical: period 1 short RT goal (e.g. duration 2,000 SU), period 2
  velocity, period 3 discretionary. Long ad-hoc queries age into later periods, which is the
  point.
- **Thread limits** (MAXDBAT, CONDBAT): exceeding them queues DDF requests (queue delay). Same slot-queue model as MXT;
  queued connections time out after a MAXCONQW-like 120 s (*Db2 13 Installation* p.212–213).
- **Access-path regression** event: after a REBIND, one package's CPU/txn jumps ×3–×10.
  Diagnosable only via Db2 accounting (SMF 101) with the package (PK) breakdown, or by
  noticing CPU/txn (service per transaction) jump for that class in RMF.
- **Data sharing:** inter-system lock contention and GBP traffic through the CF (§5.9).
- **DDF read holders and utility drains (PT-51):** Midwest BI first accesses an authored settlement partition
  after DBAT admission. DB1A and DB1B share that partition. The authored BI client pool limits outstanding
  queries. One fluid cohort per member tracks unfinished CP and zIIP work and mean holder age.
  Unfinished service carries forward in the same service-class
  period. Existing owners consume each pool's grant first within their period. Commits and timeouts release
  holdings. Cancelling the runaway BI query releases the modeled active cohort. The next tick adds lock wait to
  authored conflicting writes on that partition. CS has a small
  cursor-lock footprint, RR a larger footprint through commit, and UR has read claims with zero modeled
  data-lock pressure. Existing batch/event lock contention still uses the sysplex index.
- **Settlement REORG:** weekdays at 14:50, Db2 takes a drain lock and waits for current readers to release
  their claims. The tracked readers cannot start another read claim in the targeted class during the drain.
  An all-class drain waits for CS, RR and UR readers. A writers-only drain permits those readers to continue.
  Both kinds stop new write claims. For a settlement posting, estimate the wait as the time to the claim-release
  deadline plus the tick-rounded run window while the drain is waiting, then use the remaining run time once
  it is granted. A wait past the resource timeout fails the posting. A drain also waits for a posting claim
  already held, so a slow posting delays it. The drain ends on completion or timeout, after which new claims can proceed. Pre-attachment
  DBAT waits hold no locks or claims. The authored drain times and footprint coefficients are fictional.
  SHRLEVEL CHANGE allows read-write access during unload and reload, a brief read-only last log iteration and
  no access during the switch, and that last iteration plus switch is this drain; `DRAIN WRITERS` stops the
  write class there and `DRAIN ALL` stops readers too. (Db2 13 Utility Guide and Reference PDF p.628 (printed
  606), PDF p.634 (printed 612), PDF p.589 (printed 567).)
- **Clues:** Db2 accounting shows transaction-lock wait and drain-lock wait separately. Hourly statistics
  show per-member request/failure counts and separate reader drain-lock and utility claim-release wait totals.
  The live Db2 blockers view identifies the holder, member, object, lock or claim, average cohort age and its
  CPU shortfall/CAP. Correlate the pin with the affected SMF 101 row and the holder's RMF service class.
  Restore BI CPU service or move BI toward available capacity. When DDF holds dominate the lock wait and
  no incident card explains it, the RCA trigger is POLICY. [IBM research](docs/research.md#db2-locks-claims-and-drains)
- **Db2 accounting** class 1/2/3 times (unlock): in-Db2 elapsed, CPU, and suspensions (lock,
  I/O, log, other) for diagnosis.

#### 5.10.3 MQ

- CHIN dispatchers and adapters; queue depth builds when consumers (CICS bridge) lag. The
  PAYMQ SLA measures end-to-end message latency. Deep queues raise memory and paging.

#### 5.10.4 Batch (JES2) — discrete model

- The **nightly job network** is a DAG of ~100–200 nodes (content data, procedurally
  perturbed per run). Each job has: CP-seconds, zIIP fraction, I/O operations, Db2 updates
  (lock intensity), earliest start (time or predecessor), job class, critical flag, and
  restartability.
- Job progress per tick = min(CPU granted rate, I/O completion rate, lock-wait factor).
- On images without logical zIIPs, running jobs retain their unpaced CP and zIIP-eligible ready demand,
  both dispatched on CPs. On separate pools, CP and zIIP demand is cross-paced by the prior tick's
  starvation (APPROX); job progress still reflects the CPU actually granted.
- WLM trials on separate pools also evaluate demand that restored CPU service enables. Starting from
  the measured demand and demand already enabled by this tick's grants, recompute each job's
  cross-pacing from projected grants and retain any larger
  native or eligible demand. Repeat until the envelope settles; every intermediate distribution must
  pass receiver value and donor checks. Reject an unsettled trial at `BATCH_PROJECTION`'s work limit.
  APPROX: this is a conservative CPU-demand envelope, not IBM's algorithm or a full future simulation;
  I/O rates, transaction backlogs, pool capacities and caps remain at the measured snapshot.
- **Response-time goals:** a completed job contributes one completion, its queue plus elapsed time (the same
  clock as the RMF job-end record), and one exact goal-relative bucket observation to its ending period. Average
  and percentile PIs disappear once the decayed completion count is at most 1e-9 (within 25 minutes after a lone
  job). The editor warns on JES classes with average/percentile goals: at least three job completions per 20 minutes are
  recommended (WLM Planning 3.1 p.71). No such completions are synthesized for started tasks, including temporary ones.
  **Priority projection (W11 fixed, WT-12):** base and trial PIs scale the measured PI by the projected execution-speed
  change of the elapsed part, `PI' = PI × (Q̄ + Ē × v_ref / v') / (Q̄ + Ē)`, with `Q̄`/`Ē` the decayed mean queue and
  execution times of the completions and `v_ref`/`v'` the measured/current-DP execution velocities (no server or
  queue-delay samples; 0.1 % floor). A DP move changes only `Ē`. A null measured PI (completions expired) or no
  running job gives a null PI and no move. PCT goals use the same factor on the percentile PI, with the means for the
  split; donors use the same formula. The batch path is used only while the period still has address-space work
  (`kind: 'AS'`); a decayed queue split from an old job does not override the transaction projection when the class
  now serves transactions. APPROX: no book gives the formula, response times cover whole job lives, and a
  mixed period takes the factor from all its samples (docs/wlm-design.md §5.8; `tests/sim/batchRt.test.ts`).
- **Initiators:** JES-managed (fixed count per class) or **WLM-managed** (`MODE=WLM`; WLM
  starts initiators per service class from queue delay, importance and capacity). Too few
  initiators → queue delay. Too many → thrash and lock contention.
- **Critical path** computed live (longest remaining path to the 06:00 deadline). The console
  shows a Gantt chart and projected finish time with confidence bands (the band is narrow
  only with the forecasting tool unlocked).
- **Overrun into the online day** → lock contention with RBANK/CARDAUTH → online SLA damage.
  Classic and painful.
- **Job abends** (events): a job fails and must be restarted; restart costs Engineer-Hours
  unless the automation tool is unlocked.
- Month-end adds ~30% more jobs; quarter-end adds a regulatory reporting stream with a 05:00
  deadline.

#### 5.10.5 TSO

- Two-period class (short first period, velocity second). Mostly on DEVT. Dev complaints are a
  minor "trust with IT staff" factor.

### 5.11 Capping & software cost

#### 5.11.1 R4HA & soft capping

- Every 5 sim-min, compute each LPAR's MSU consumption from its effective CP dispatch time: the physical CP
  dispatch less the LPAR management share, which is the basis RMF's MSU ACT uses (*RMF Report Analysis* 3.1 PDF
  p.401 (printed 361), PDF p.98 (printed 58)). The header MSU, Partition Data MSU AVG, Monitor III CPC MSU Act, the
  R4HA, soft capping and the bill all read that one rate, so they cannot disagree (RF-05). LPAR BUSY and physical
  busy keep the total dispatch time. A defined capacity of C MSU is a limit on effective dispatch (C ÷ MSU per CP
  engines); because the PR/SM cap acts on delivered engines, it is expressed as that limit ÷ (1 − the base PR/SM
  overhead). The exact share for a tick is known only after allocation, so while the cap is applied the rate can sit
  up to the rest of the overhead below the limit but never above it (APPROX). Each LPAR keeps 48 five-minute values;
  the **R4HA** is their average (WLM samples every 10 s and keeps the 5-minute values)
  ([value-4it: z/OS soft capping](https://www.value-4it.com/wp/?p=165)).
- **Defined Capacity (DC)** per LPAR: when R4HA > DC, the LPAR is soft-capped to DC until R4HA
  falls back under. Spikes above DC are allowed while the average is under it
  (SG24-7621 §4.20). When DC is below the LPAR's weight-based share, enforcement uses a capping
  *pattern* (on/off), which produces bursty "capping delay". When DC is above weight share, a
  *phantom weight* is used ([IBM docs: group capacity](https://www.ibm.com/support/knowledgecenter/SSLTBW_2.1.0/com.ibm.zos.v2r1.ieaw100/grcap.htm)).
- **Group capacity:** an LPAR group with one MSU limit. Each member's share of the group under
  capping is proportional to weight. Unused share is redistributed to members with demand, and
  no member exceeds its own DC (SG24-7621 §4.21). Each member keeps its own view of the group's
  four-hour average — the group's slots since that member joined, zero-filled before — so a member
  added to an existing group sees more unused capacity and may cap later than the others. A changed
  group limit restarts every member's window, so the limit can be exceeded for the first four hours
  after a definition or a capacity change. Partition Data and the Monitor III CPC header print
  `AVAILABLE = limit − view` (negative while the group caps the member) and flag the LIMIT with `*`
  for four hours after the member joined. APPROX: IBM documents the different view, not the arithmetic.
- Capping is shown as **capping delay** in WLM samples. WLM cannot fix it; the PI reflects
  it.
- An IPL resets the rolling average with a "start-up credit" (initial window). It's a small but
  real detail; future scope.

#### 5.11.2 Monthly License Charge (MLC)

- Products: z/OS (all z/OS LPARs), Db2 (PROD1, PROD2, DEVT), CICS (PROD1, PROD2, DEVT),
  MQ (PROD1, PROD2).
- **Per product, per month, the bill uses the peak hour of the summed R4HA across the LPARs
  where the product runs** ("peak of the sums", not "sum of the peaks"). Where DC/GC applies,
  the hourly value is the lower of the R4HA and the cap
  ([IntelliMagic: MLC capping 101](https://www.intellimagic.com/?p=7302);
  [Planet Mainframe: sub-capacity pricing and capping 101](https://planetmainframe.com/?p=1640)).
- Price per MSU is **tiered and decreasing** (fictional curve in content). The game produces a
  monthly **"SCRT-style" report**: peak hour per product, contributing LPARs, and cost.
- **Peak-shaving** is therefore a real strategy: move batch off the online peak, soft-cap
  DEVT, offload to zIIP (zIIP MSU are not counted toward MLC), cut CPU/txn.
- **Tailored Fit Pricing (TFP)** offer (mid-run event): switch to consumption pricing
  (pay per total MSU-hours with a committed baseline). Capping becomes pointless, total
  efficiency becomes everything, and peaks no longer matter. The incentive shift is real and a
  strategic choice. Implemented as an IBM offer at the end of day 10, open 4 days, signed in the
  Finance tab during the briefing (2 h): baseline = month-to-date average product MSU × 720 h
  × 1.03, priced at 97% of the sub-capacity bill at the current peak; growth above it at 50% of
  the price; unused baseline is lost (APPROX: real contracts roll it over). The rest of the
  signing month stays sub-capacity, prorated (`content/pricing.ts` TFP_OFFER, `game/tfp.ts`).
  The offer shows, per product, the peak and its sub-capacity $/MSU, the baseline MSU-hours and
  $/MSU-hour, and the month's **actually consumed** MSU-hours (CP MSU integrated over time, not
  the DC-limited R4HA samples), with a run-rate projection; those numbers are the quote snapshot
  and the terms never move after it.

#### 5.11.3 Hardware economics (fictional prices)

| Item | Lead time | Cost model |
|---|---|---|
| **On/Off CoD** temporary CP/zIIP | immediate (activation in minutes); early deactivation at the next 06:00 (APPROX) | per engine-day, plus its MLC impact |
| **CBU** (capacity backup) | immediate, disaster events only | test/activation limited per year |
| Permanent upgrade (**MCU**: add engines or raise capacity setting) | 3–5 days | capex |
| Add zIIPs / ICFs | 3–5 days | capex (zIIPs cheap relative to CPs) |
| Memory upgrade | 3 days; LPAR use needs reserved storage or IPL | capex |
| New-generation CPC | 15–25 days + a migration-weekend event | big capex; +10–15% per-engine capacity, new caches |
| DASD alias / cache upgrade | 2 days | capex |

Engine, memory, capacity-setting and generation items are bought for one CPC (picker when the estate has more
than one; default the first). A capacity step at setting 7 or a new generation on an M2 is refused, not sold.

Rule from IBM: capacity provisioning should not be used with hard-capped LPARs
([IBM z/OS Capacity Provisioning](https://www-03.ibm.com/systems/z/os/zos/features/cpm)).

Real On/Off CoD capacity stays active until it is deactivated, exhausted or the record expires, and is charged on a
24-hour basis; manual deactivation removes the processors (SG24-8579-00, July 2025, PDF p.370, p.372). The game's
lease is a fixed three days and early deactivation takes effect at the next 06:00 — both APPROX versus real
operator-controlled deactivation.

### 5.12 Measurement: SMF/RMF data generation

Each RMF interval writes a snapshot of interval accumulators. Record families (names are real;
contents simplified):

| Record | Report | Content in game |
|---|---|---|
| SMF 70.1 | **CPU Activity** (CHANGE REASON), Partition Data | Per-LPAR physical busy, LPAR BUSY and MVS BUSY, weights, LCPs, polarity, effective/total dispatch, LPAR mgmt overhead, capping %, R4HA |
| SMF 72.3 | **Workload Activity (WLMGL)** | Per service/report class period: transactions (AVG, MPL, ENDED, END/S), ACTUAL/EXECUTION/QUEUED time, APPL% CP/IIPCP/IIP, service units, using/delay %, EX VEL, PI, RT distribution buckets, PROMOTED (BLK/ENQ/LCK) |
| SMF 74.1 | DASD Activity | Per volume/LCU: rate, IOSQ/PEND/DISC/CONN, alias use |
| SMF 74.4 | **CF Activity** | CF util, per-structure rates, sync/async service times, conversion %, contention |
| SMF 74.5/.8 | Cache | Hit ratios (unlock) |
| SMF 78.3 | I/O queuing | Channel/LCU queues |
| SMF 113 | HIS counters (unlock) | CPI, RNI, L1MP per LPAR |
| SMF 101 | Db2 accounting (unlock) | Class 1/2/3 times per plan/package, and commits/rollbacks (QWACCOMM/QWACABRT) |
| SMF 110 | CICS monitoring (unlock) | Per-transaction CPU, wait-type breakdown |
| SMF 30 | Job/step accounting | Batch job elapsed/CPU, initiator queue time |

- **CICS reporting:** transaction service/report classes retain completions, response times, PI and
  response-time buckets, with work manager states instead of resource using/delay samples. Resource
  usage (APPL) and state samples are attributed to the AOR service/report classes on the same image.
  Mixed classes retain resource samples from their non-CICS work. Monitor III and its evidence history
  use the same attribution; CPU-delay evidence on a region class can support its hosted CICS incidents.
  WLM's internal management measurements and dispatch decisions are independent of this reporting projection.
  Implementation (`sim/wlm/reporting.ts`): each CICS transaction tick carries the samples RMF reports elsewhere
  (`moved`) and its work manager states; the image's tick names the AOR targets (`cics`). RMF accumulation and
  Monitor III apply the move (`reportedTicks`, `reportedAccs` over WLM's decayed accumulator, which keeps a decayed
  `moved`); WLM manages from the unmoved ticks.
  APPROX: transaction resources split equally across AORs; work manager concurrency is estimated from
  existing response-time parts and normalized as estimated EXE state percentages. ACTIVE combines SUB/APPL
  and includes BCP processor waits; READY estimates the CICS dispatchable queue from QR contention.
  Monitor III SYSWKM (Report Analysis p.204–207): per CICS transaction class, the breakdown and the AORs serving it
  (jobname, management mode, region class, Service %, velocity, Proc/I/O-Usg, Capp; Quies 0, not modelled); AOR
  figures are WLM's own per-system CICS samples, equal for AORs on one system (APPROX); pins go to the region class row.
  WLMGL detail on a region class lists SERVICE CLASSES BEING SERVED (p.525).
  WAITING FOR states follow the RMF columns (Report Analysis p.536): I/O; Db2 lock waits LOCK; waits for
  Db2, MQ or a slow server and Db2's CF requests PROD; the rest MISC. CONV, DIST, LOCAL, SYSPL, REMOT and TIMER
  are not modelled. Event clues read CICS CPU from the region class (STCHI) against CICS END/S, or from CICS monitoring. These are analytic estimates,
  not CICS notification data; the projection assumes transactions routed to AORs. No TOR timeline or idle task population is modeled: BTE (begin-to-end),
  EXE response-time coverage and IDLE are unavailable, not zero measurements. MXT admission wait stays
  outside WLM in the existing model. REGION-only suppresses service-class RT and the state breakdown per WLM p.123 (report classes keep both);
  retaining reporting-only state estimates is a model choice independent of RT tracking.
  Execution Velocity Actual is N/A whenever subsystem state data is available, including mixed classes
  and BOTH mode (RMF p.237). The optional IWM4RPT/IWM4MNTF transaction processor accounting path
  (TRANS-APPL%, RMF p.531) is not modeled; the region attribution here covers ordinary resource samples.
  Sources: WLM Planning 3.1 p.113, p.123; RMF Report Analysis p.237, p.524, p.531, p.536–537;
  CICS TS 6 Monitoring CICS p.55 and p.58.
- **SMF overhead:** each enabled record family adds a small CPU cost (very small for 70–79,
  noticeable for 101 class 3 and 110 detail).
- **Report rendering:** a faithful *Postprocessor-style* monospace text layout (with a chart
  toggle), so the reports feel like the real thing.

---

## 6. Player verbs (what you can change)

The **Change Calendar** handles planned and emergency changes. Each has an Engineer-Hours cost, an activation
point (now, next policy activation, next IPL, after a hardware lead time) and a CAB risk. The Operations panel runs
live operator commands directly, with their own hands-on hours and operational costs.

| Area | Verb | Activation | Hours | Notes |
|---|---|---|---|---|
| WLM | Edit service classes, periods, goals, importance, CPU/Storage Critical | on policy activation (dynamic) | 0.5–2 | Validate → Install → Activate, as in the ISPF WLM application |
| WLM | Edit classification rules, report classes | on activation | 0.5 | Misclassification is the most common real problem |
| WLM | Resource groups | on activation | 0.5 | |
| WLM | Policy overrides (e.g. a "NIGHT" or "MONTHEND" policy) | scheduled activation | 1 | Schedulable switch at given times |
| z/OS | `RESET jobname,SRVCLASS=x` | immediate | 0.25 | Live emergency verb |
| z/OS | Cancel a running batch job, started task or TSO user | immediate | 0.5 | Jobs ABEND and lose work. Started tasks restart through site automation. TSO logoff costs developer time and trust. |
| z/OS | IEAOPT parms (BLWLINTHD, BLWLTRPCT, IIPHONORPRIORITY, ERV) | immediate (SET OPT) | 0.5 | |
| z/OS | SMF/RMF interval and record selection | immediate | 0.25 | |
| PR/SM | LPAR weights | dynamic | 0.5 | HMC screen shows resulting VH/VM/VL |
| PR/SM | Logical CPs (online/reserved) | dynamic if reserved defined, else next IPL | 1 | |
| PR/SM | Capping: initial/absolute cap, defined capacity, group capacity | dynamic | 0.5 | |
| PR/SM | Memory (reserved → online) | dynamic if reserved, else IPL | 1 | |
| Hardware | On/Off CoD activate; deactivate at the next 06:00 (APPROX timing; manual deactivation: SG24-8579-00 PDF p.372) | activation ~immediate; deactivation next 06:00 | 0.5 | Daily cost |
| Hardware | Order permanent upgrade / new CPC | lead time | 2 | Capex approval may be needed |
| Subsystem | CICS: add/remove AOR, MXT, EDSALIM, routing algorithm | next day (region restart) | 2 | Needs memory |
| Subsystem | Db2: BP sizes, MAXDBAT/CONDBAT, REBIND (revert access path) | dynamic / next day | 1–2 | |
| Subsystem | DDF/Sysplex distributor routing weights or WLM routing | dynamic | 0.5 | |
| Batch | Reschedule streams, change job classes, initiator counts/mode, split jobs, add dependencies | next batch window | 1–3 | |
| Projects | Multi-day projects: threadsafe CICS, zIIP-enable Java, Db2 compression, SQL tuning sprint, archive old data | n days | 8–40 | Permanent per-txn CPU/I-O improvements |
| Analytics | Buy/enable tools (§8) | varies | varies | |
| Ops | Take an IPL (in a change window) | weekend/night | 2 | Needed for some changes; brief LPAR outage |
| Ops | `-CANCEL THREAD` / `-TERM UTILITY` | immediate | 0.5 | Choose a token or utility from the Db2 displays. A cancelled request fails and is retried. Termination loses the utility run. |
| Ops | Recycle selected CICS regions | immediate, in sequence | 1 | Backs out in-flight work, reroutes eligible arrivals and resets leaked storage. |
| Ops | Gateway protection | immediate toggle | 1 | Rate limit, client backoff or block sources for one channel. Every enabled mode sheds some legitimate requests. Gateway status keeps showing the last closed hour's average offered END/S before protection, so the underlying surge remains visible while admitted traffic is suppressed. |
| Ops | `HOLD RECALL` / `RELEASE RECALL` | immediate toggle | 0.5 | Batch WAIT recalls fail while held. Queued recall I/O drains after release. Operations keeps showing incoming recall IOPS while held, so the underlying storm remains visible. |

Saved policies offer **Activate now** and **Load into editor** in the browser and play CLI.
Activation uses the ordinary install-and-activate Change Desk path (1.5h before perks): planned
for 06:00 during briefing, or an emergency queued for the next live tick with the usual trust
cost and failure risk. Loading copies the saved definition into pending edits without installing
it or spending hours. Real `V WLM,POLICY=name` activates a policy already installed on the WLM
couple data set; the game's combined installation and activation is a simplification
([MVS System Commands 3.1, PDF p.945](https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/ieag100_v3r1.pdf#page=945)).

During the briefing, further WLM edits build on the latest planned policy activation due at that day's
06:00, so installing a second edit retains the first. The editor names and previews that planned policy;
the live policy and its reports change only when the activation executes. Uninstalled pending edits take
precedence over the planned policy as the editing base. After Start day and between live ticks, edits and
previews use the latest activation in the pending command queue until it executes. The editor labels it
"Queued for next tick"; this also preserves consecutive live installs while paused. A scheduled switch due
at that tick is issued before the queue, so the queued activation is the later act and wins the tick, and
the log names the switch it overrode (PR-01).
Failed activations return their definition to pending edits only when no later policy activation that day
succeeded. Cancelling an earlier activation does not restore its older definition over a later retained
activation for the same day; the notice explains that edits already copied into the later policy remain.
The last failed or cancelled activation can still return its edits, and uninstalled player edits take precedence.

**Change windows & CAB.** Planned changes submitted in the morning briefing are normal changes
and cost no trust. Hardware orders with a lead time also remain planned when submitted during
the live day: they cost hours and capex, arrive at 06:00 on their activation day and carry the normal
planned failure roll, with no emergency trust cost. Same-day changes during the live day are **emergency changes**: they cost
Trust ×(1 if an incident is active, ×3 otherwise). Every change has a small **failure risk**
(scaled by complexity and by "Team Fatigue"): a mistyped classification rule, a policy
that doesn't validate, a weight change that fails on the HMC. A **validation** tool (unlock)
reduces the risk.
Planned event fixes queue their restoration commands at 06:00 along with the other planned changes;
the event ends only when that fix succeeds. A fix already planned is refused without spending
engineer-hours or trust (it reveals only the player's own plan). A fix that finds no active target is
accepted and charged like any other, so the Change Desk can't be probed for hidden events. When its card is
one the player can see (a forewarning in the inbox, or an Ask Around rumour just revealed) and the card has not
started yet but starts later that day, the fix arms instead: the log says it is armed (at 06:00 for a planned
fix, at once for a live one), and when the card starts its begin and end apply in the same tick — the forewarned
change never takes hold — with a log line naming the armed change. Otherwise the log line says "no active event
matched this fix" once it runs.
The Operations list offers a card's fix only once the player has seen the card: it has started, its
forewarning has arrived in the inbox, or an Ask Around rumour about it has been revealed. Unseen cards
stay out of the list, so it cannot spoil an event that has not happened yet.
A change may carry only the **change-desk commands**: the kinds with an engineer-hours cost (`HOURS` in
`game/catalog.ts`). The sim also uses commands no change desk can do — adding engines, the MLC price, modifiers,
address spaces, workloads — and those are refused before anything is charged, as is a fix or hardware order that
also carries commands (the fix's hours must not pay for them). Event-only fields (`SET_CF` degrade, `SET_LCU`
extra I/O, `SET_CICS` leak) are refused, and a hot-skew rebalance must be one Change Desk step, as the UI does.
Event fixes that are operator or DBA commands under the incident procedure (`-CANCEL THREAD`,
`-TERM UTILITY`, cancelling a job, `HOLD RECALL`) are not changes: during the live day they cost their
engineer-hours and their own facet trust, but no change-board trust. A runaway query only ever runs inside
one live day, so its fix could otherwise only be bought as an emergency change.

**Freeze periods** (constraint cards): during freezes only emergency changes are allowed.

**Other teams’ changes (PT-53).** The Change board shows each rollout’s owner, scheduled time and status. The
inbox uses the same notice format for release regressions and routine rollouts. Paired rollouts share a title,
owner and rollout window, and every posting has its own board reference. Repeat card rollouts start after any
previous rollout of that card ends so they do not overwrite each other's effects. Routine rollouts use a separate seed stream
and the same card weights. One is scheduled at handover, and the board always posts at least as many routine rollouts
as card rollouts. Routine rollouts reduce the target workload’s
or started task’s CPU demand by a fictional 5% during the rollout window. A successful backout spends engineer-hours
and owner trust. Before rollout it cancels the change, and afterward it reverses its effects. A REBIND backout is
immediate. Deployments use the normal briefing plan or live emergency change, including the applicable failure risk.

**Slow TSO (PT-50).** Each scenario's game content gives the team's own TSO work a response goal (the first period's
average response time; not an SLA, so no incident, no trust loss and nothing in the SLA score). While the newest
closed clock hours each miss it for `INTERNAL_SLOW_WINDOW_HOURS` in a row, hands-on changes, fixes, restarts, hardware
orders and an On/Off CoD deactivation cost `INTERNAL_SLOW_HOURS_MULT` × the engineer-hours; the Change Desk and the
Operations list show the surcharge and its reason, and one inbox complaint per episode names the response time and the
goal (WLMGL's TSO class row shows both: RMF Report Analysis 3.1 PDF p.523 (printed 483)). The multiplier is derived
from the closed SMF hours, so the price returns as soon as the newest hours meet the goal. Planned project time and
inquiries are not hands-on operations and are not surcharged. Coefficients are `// FICTIONAL:` in `content/staff.ts`.

---

## 7. Economy & resources

| Resource | Meaning | Gained | Spent |
|---|---|---|---|
| **Trust** (0–100) | Leadership's confidence in you. **Run ends at 0.** | Good SLA days, correct RCAs, cost savings delivered, keeping promises | SLA breaches (weighted by business criticality), missed batch deadline, emergency changes, outages, broken promises |
| **Engineer-Hours** (8/day base) | Your team's capacity | Daily refill; hires/perks | Analysis, changes, projects, restarts; hands-on changes, fixes and orders cost ×`INTERNAL_SLOW_HOURS_MULT` while TSO misses the team goal (PT-50) |
| **Fatigue** (0–100) | Team burnout | Overtime (hours beyond base), pages at night | Raises change-failure risk; decays on quiet days |
| **Opex budget** (monthly) | Software MLC + On/Off CoD + tool subscriptions | Monthly; cost-saving wins | Monthly bill (SCRT); daily CoD |
| **Capex budget** (quarterly) | Hardware purchases | Quarterly; CFO events | Upgrades, memory, zIIPs, DASD |
| **Insight** | Research currency for analytics tools | Running diagnostics, correct RCAs, studying reports | Unlocking tools/skills |

The header, Finance card and headless `status`/`finance` commands compare the current software estimate plus
CoD charges already accrued with the monthly opex budget, showing the combined total and percentage difference.
The Finance card also shows each
component. These are estimates at current pricing/peaks plus booked charges; future usage and charges may
raise the bill. At monthly billing, positive overage percentage reduces Finance trust (up to 40 points), and
strictly more than 25% over budget ends the run. The over-limit marker uses the unrounded billing comparison,
even when the displayed percentage rounds to 25.0%. The compact header uses three lines; billing help retains
the clue that sub-capacity MLC depends on the month's peak R4HA, while TFP uses its committed baseline.

Month-boundary timing is unchanged: software cost resets at 00:00 and CoD settles at 06:00. During that
window the displayed sum combines the new month's software estimate with the closing month's CoD. The
nightly CoD fee is charged to the closing month. Finance help and CLI output explain this limitation.

Trust also has **stakeholder facets**: Retail, Cards, Digital, Finance, Regulator. Each SLA
maps to a stakeholder, and their mood shows as portraits in the briefing. Finance doesn't care
about SLAs but hates bill overruns; the Regulator cares only about batch deadlines and audit
findings. The overall Trust is a weighted mean, and any single facet at 0 triggers a crisis
event ("Head of Cards escalates to CEO").

---

## 8. Analytics: fog of war & the tool tree

You start **half blind**. That is the roguelike "fog of war" and the progression spine.

**Tier 0 (start):**
- RMF Postprocessor *Workload Activity summary* and *CPU Activity* reports, **available only
  after the day ends**, at a 30-min interval (a planted inefficiency: you can change it to 15).
- Console: LPAR busy %, SLA tickers per business service, batch "on time / late" light.
- Business complaints in the inbox (late, vague, sometimes wrong).

**Tier 1 (Insight cost: low):**
- **RMF Monitor III** (live): SYSSUM (goals vs actuals, PI), SYSINFO, DELAY, PROCU, ENCLAVE, WFEX (exceptions), CPC capacity.
  History: one set of views per MINTIME (120 s; the RMF default is 100 s), kept for 48 hours, so the tabular views can step back to any past
  interval (like RMF III's VSAM data sets and BREF/FREF). Recorded only while the tool is owned; held by the worker,
  not the run, so it is lost on reload and doesn't touch saves or hashes. Evidence can be pinned from a past range
  too (stamped with that range's end); the play CLI keeps only the pinnable values (PI, CPU, ended rate, delays per
  period; PR/SM delay and capping per LPAR) beside the run file (`runs/a.mon3.json`) for `mon3 --at` and `pin --at`.
  Columns and formulas follow RMF Report Analysis ch. 2 (§18): DELAY splits active samples into USG/DLY/UKN
  (server and subsystem waits are UKN, not delay); SYSINFO shows the LPAR and MVS views of CPU (MVS above LPAR
  is the short-engine clue); PROCU's Time on CP % IIP is zIIP-eligible work run on CPs.
  PROCU's optional service-class summary is a game view: EAppl % CP once, its IIPCP % subset and EAppl % IIP;
  the job view retains the distinct Time on CP % Total and EAppl % CP columns
  (RMF Report Analysis 3.1, SC34-2665, PDF pp.188–189 (printed 148–149)).
  Enables the WLM Activity log.
- **Partition Data report** (PR/SM view, polarity, overhead).
- **Report class design tool**: suggests report classes for granularity.

**Tier 2:**
- **Monitor III charting** (requires Monitor III): today's PI, busy, delay breakdown, PR/SM delay,
  capping, DDF engines and CPU engines per service class over time at 1-minute resolution, with WLM
  decisions and changes marked. The player picks which charts to show (kept per viewer; the
  service-class CPU chart starts hidden), and CP busy plots each image's share of its logical CPs or,
  with one option, of its CPC's physical CPs (RMF Report Analysis 3.1 p.99). On multi-CPC runs,
  the aggregate line uses physical CPs across all CPCs. The service-class CPU chart sums CP and
  zIIP occupancy in engines, with zIIP-eligible work on CPs already counted in CP (p.534).
- **CF Activity** and **DASD/Cache** reports.
- **SMF 113 counters** (RNI, CPI, L1MP; LSPR workload classification).
- **Db2 accounting** (SMF 101; CPU cost when on).
- **CICS monitoring** (SMF 110; CPU cost when on).
- **SMF 30 batch analytics**: critical-path Gantt with per-job CPU/I-O/wait.

**Tier 3:**
- **Capacity planner**: forecast R4HA, MSU demand against installed capacity and SLA risk *N* days ahead from growth
  trends, with confidence bands that widen with horizon. The CPC series is MSU demand (online peak busy × installed
  CP MSU), fitted on weekdays only (weekend peaks stay on the chart but not in the fit), and capacity changes are
  marked (PT-16).
- **What-if simulator**: during the briefing, fork the run and play *today* twice (as planned, and with
  the change basket), using *forecast* arrivals: no hidden events and a re-seeded noise stream. Compares
  SLA breach hours, incidents, batch end, CPC and R4HA peaks and the MLC estimate. 1 engineer-hour per run.
  This is the "zPCR-like" planning experience.
- **Alerting rules**: custom thresholds raise pager alerts (`PI(ONLHI#1) > 1.5 for 5 min`), optionally
  pausing the game; pages at night cost team fatigue, so noisy rules have a price.
- **Automation rules** (System-Automation-like): `IF CARDAUTH PI > 2 THEN ACTIVATE POLICY
  PEAKPOL`; `IF job X abends THEN restart once`. Saves hours, can misfire.
- **Capacity Provisioning Manager**: rules that activate On/Off CoD automatically (not with
  hard-capped LPARs).

**Tier 4 (endgame, expensive):**
- **AIOps anomaly detection**: flags anomalies and offers ranked RCA hypotheses. *Sometimes
  wrong*, with confidence shown. Accepting a wrong hypothesis is your fault.

**Implementation (M7.1):** tools live in `content/tools.ts` (`insightCost`, `prereqs`, `unlocks`
feature flags, `overhead`). Buying is instant and costs no engineer-hours; owned tools with
overhead can be switched off (data disappears, CPU is saved). Tier 0 reports are the Workload
Activity summary and WLMGL detail; Partition Data needs its tool, CF and DASD reports need
tier 2. Monitor III also lifts the "yesterday only" restriction on Postprocessor intervals.
Insight income: +1 per distinct report opened per played day (cap 5), RCA points, vendor-trial draft. Every run
starts with 15 (`INSIGHT.starting`; playtest finding D, user decision 2026-10-27): Monitor III on day 1.

**Insight** is earned by doing analysis (opening and reading reports, running what-ifs), so
players who investigate get stronger. Measurement has **CPU cost**. The tension between seeing
everything and paying for it is deliberate and realistic.

---

## 9. Events, incidents, constraints (the roguelike deck)

Events are drawn each day from weighted decks whose intensity scales with run progress
(§11). Each event card has: trigger (time/condition), *visible symptoms*, *hidden mechanics*,
*diagnostic clues* (which report shows what), duration, and *forecastability*.
Cards can declare an `endedBy` effect. The operator chooses an action and target in Change Desk → Operations,
or a rollout on the Change board. The operation always has its own effect and cost. Only a matching action on the
card's target ends it early and runs its cleanup. Cancelling a different user still loses their work, and backing
out a helpful rollout loses its benefit. A forewarned deployment can be backed out before it lands. A business
notice can be answered from its inbox thread (also visible at the briefing), with the displayed hours and trust
cost. An agreed response can prevent the change before its start or reverse it while it is active.

Silent cards (no announcement) never appear in the Operations log or its Monitor III chart markers: only cards the
player was told about — an announcement, an owned perk's tip-off, or a revealed Ask Around rumour — are logged, in
that wording. A forewarning is a day-before planning note and does not name the card.

### 9.1 Workload events
| Event | Hidden mechanic | Where the clues are |
|---|---|---|
| Marketing campaign | MOBILE λ ×2–4 for 1–3 h | Calendar (fogged until the Digital stakeholder mentions it); DDF END/S |
| Payday / month-end | RBANK, PAYMQ ↑, batch +30% | Calendar (known) |
| Runaway ad-hoc query | One DDF thread in the day's roster (PT-52) carries the card's excess as its own constant CPU for hours — about ×10 of the analytics workload's average CPU (RF-11) | Mon III ENCLAVE; DDF period 3 consuming; IIPCP ↑ (PROCU Time on CP % IIP) |
| Looping job in a high class (`XLOG_LOOP`) | A log-archiver STC named CICSXLOG, permanent on PROD1 at a few percent of an engine (PT-52), matches the `CICS*` region rule, so it is in STCHI (imp 1) every day; the card makes it loop on one TCB: ~1 engine for 6 h (APPROX), and its end cancels it and automation restarts it healthy; rumoured. Built as an STC, not batch: address spaces classify by jobname only, so the misclassification story is a rule written too broadly | WLMGL: STCHI service ↑ with CICS rates flat; CICSXLOG top STCHI consumer; imp ≥ 2 work on PROD1 CPU-delayed. Fixes: cancel it (Regulator trust −1), or a classification rule sending CICSXLOG to STCLO |
| Retry storm (`RETRY_STORM`) | Slow card-network authorisations: mobile clients time out and retry, MOBILE λ ×2.5 at unchanged CPU/txn for 3 h around midday (APPROX: fixed multiplier, no feedback loop); a fifth of the units of work end in rollback, as an abandoned client request does (RT-23; APPROX: a fixed share, and that rollbacks mean retries is the game's inference); rumoured | DDF END/S ×2.5 with CPU/txn flat (bots are cheaper per txn); DDFPRD APPL% ↑; Db2 accounting rollback share ≥ 10 % (QWACABRT) where a campaign's same surge has none. Client backoff on the affected gateway channel ends the storm; the mode still sheds some requests until turned off |
| Bot attack on mobile login or e-filing | CPU-cheap credential stuffing raises the channel's arrival rate | DDF period 1 END/S; TCPIP CPU. Blocking sources on that channel ends the attack and also sheds some legitimate requests |
| New app go-live (`NEW_APP_GOLIVE`) | Branch booking app (BOOKING, OMVS, PROD1) starts with no classification rule → SYSOTHER; stays (once per run) | WLMGL SYSOTHER service ≠ 0 on PROD1. Fixes: add a rule into a goal class, or a report class first to measure it |
| Shadow IT on TSO (`SHADOW_IT`) | Unapproved model training by 2–3 userids on the uncapped test image DEVT (F9; PT-52): ×8 of TSO's sysplex CPU in all, all of it on DEVT, as each userid's own constant CPU (RF-11) | Partition Data: DEVT MSU ↑, PROD share ↓; WLMGL TSO APPL% on DEVT ↑ with END/S flat. Cancel each offending userid to end it, cap DEVT, or lower TSO importance |

### 9.2 Software & config events
| Event | Hidden mechanic | Clues |
|---|---|---|
| Access-path regression (REBIND) | One package uses more CPU per transaction | Service/txn jump; Db2 accounting PK. Back out the linked REBIND on the Change board |
| Lock escalation in batch | Settlement work holds escalated locks. Cancelling the job ends the card. The cancelled attempt retains its modeled locks through backout, then can restart from its checkpoint | Db2 class 3 lock suspensions, CF lock contention and the Db2 blockers view identify the settlement job and show when its backout is in progress |
| CICS SOS (`CICS_SOS`) | A program storage leak in both PROD2 AORs fills their EDSA for ~4 h: once in-flight tasks no longer fit under EDSALIM the region defers attaches and thrashes (fewer task slots than storage would hold); silent, rumoured | SMF 110: MXT wait ↑ on PROD2 only, CPU and QR normal; region storage: EDSA peak at EDSALIM, SOS minutes (DFHSM0133); WFEX "queued for a task slot". A rolling recycle clears leaked storage in the selected AORs and interrupts their work. The leak resumes after restart and the card expires on its own timer. Raising EDSALIM, lowering MXT to fit, and routing work off those regions can also help. A higher MXT does not help |
| SMF retention audit (`SMF_AUDIT`) | Regulator keeps full SMF 101/110 detail for 3 days: SMF address space CPU ×10 on every system (APPROX: overhead charged to SMF only); forewarned, once per run, rumoured | WLMGL: SYSSTC APPL% ↑ everywhere, SMF top consumer, MSU/R4HA ↑ ~5% with no workload slower. Reply on the regulator's notice to negotiate sampled records (Regulator trust −2), or absorb the MSU |
| QR TCB saturation | Region at ~1 engine | CICS 110 dispatch/QR; region CPU ≈ 100% of 1 CP |
| Non-threadsafe release (`QR_RELEASE`) | Teller release forces QR on the PROD1 AORs (QR fraction 0.6 → 0.95) for ~36 h | CICS report: QR wait per txn ↑ in CICSAOR1/3 only, low CPU delay. Back out the release on the Change board, route to PROD2, or add an AOR |
| z/OS/Db2 maintenance level gift | −3% CPU/txn after you apply it (an IPL) | Release notes in inbox |
| Stored procedures lose zIIP offload (`ZIIP_LOSS`) | Mobile API procs redeployed as external stored procedures (TCBs in WLM SPAS): 70% of MOBILE zIIP time moves to general CPs for ~48 h (`ziipEligMult` 0.3); forewarned, rumoured | WLMGL: DDFPRD CP APPL% ↑, IIP% ↓, END/S and total CPU/txn flat; MSU/R4HA ↑. Back out the external procedures deployment, or absorb it with caps or more CP |
| Monitor overhead creep | Vendor tracing increases monitor CPU after an upgrade | WLMGL STC class service ↑. Back out the rollout; cancelling MONAGENT only stops it until automation restarts it |
| REORG overrun | The scheduled REORG drives excess LCU 21 I/O into batch | Find the overrun in DISPLAY UTILITY and terminate that utility. Its next run must be resubmitted |
| Sick CICS AOR (Harbourline) | CICSAOR3 on PRDC appears quick because many transactions abend | CICS region statistics locate the abends. Recycling that region ends the card when its shutdown starts |

### 9.3 Hardware events
| Event | Hidden mechanic | Clues |
|---|---|---|
| CP failure, sparing (`CP_SPARING`) | Transparent: a spare PU takes over; only a log note and an announcement (day ≥ 3, any hour, ~6 min; no footprint, so it is never blamed for an incident) | HMC message only; a red herring |
| DFSMShsm recall storm (`HSM_RECALL_STORM`) | Month-old migration policy change: 60k random I/O/s of recalls on LCU 30 (system + catalogs) for 2.5 h, exhausting its aliases; rumoured, trigger `DEMAND_SURGE` | DASD Activity: LCU 30 IOSQ/RESP up, Db2 LCUs normal; anything opening data sets slows. Holding recalls removes the storm's I/O, queues asynchronous recalls and can fail batch WAIT recalls. On release the backlog drains at a capped rate. The storm itself expires on its timer; moving aliases to LCU 30 also helps |
| Power cap (`POWER_CAP`) | Cooling fault: CPC one capacity setting below its current one for ~6 h, then back to that setting, not rumoured | SYSINFO / Partition Data: same engines, less MSU per LPAR; CPU delay ↑ everywhere. Fixes: cap/quiesce DEVT, defer discretionary batch, protect imp-1 work |
| CF link degraded | CF sync time ↑, async conversion | CF Activity |
| CF02 failure | Structures rebuild to CF01; it must have white space | CF util before/after |
| DASD back-end degraded | DISC ↑ on a subset of volumes | DASD Activity |
| HyperPAV alias exhaustion | IOSQ ↑ under load | DASD Activity IOSQ |

### 9.4 Organisational constraints ("curses"; persistent modifiers)
- **CFO cost mandate:** MLC −10% vs last month or lose Finance trust.
- **Change freeze** (peak season / audit week): emergency changes only.
- **Hiring freeze (`HIRING_FREEZE`):** −2 engineer-hours/day for 5 days (`hoursDelta`), announced by HR in that morning's briefing; does not stack. Responses: automation, prioritising changes, the contractor perk.
- **Regulator audit (`AUDIT_UNCLASSIFIED`):** for 5 days (once per run, day ≥ 12) each end of day scans the RMF intervals for SYSOTHER service on any LPAR (> 0.1% APPL): Regulator trust −5 with a finding in the inbox, or +1 if none. Forewarned that morning by the regulator. Responses: classification rules, a catch-all default service class per subsystem, report classes to find the unclassified work.
- **Pervasive encryption mandate (`ENCRYPTION_MANDATE`):** data set encryption through CPACF: CPU/txn +6% on the I/O-heavy online work (CARDAUTH, TELLER, PAYMQ) from day ≥ 15, permanent, once per run, forewarned by the regulator. Reply to the regulator's notice to agree a narrower scope (Regulator trust −2), or absorb it. APPROX: batch overhead and the audit SLA are not modelled.
- **Regulatory deadline moved:** batch must finish by 05:00.
- **Vendor price increase (`VENDOR_PRICE`):** MLC per-MSU +8% (`SET_MLC_PRICE`, a list-price multiplier in the sim's cost state), day ≥ 10, permanent, once per run, forewarned by Procurement. The multiplier prices the whole month's sub-capacity bill (no proration, APPROX); TFP prices are contracted and unaffected. Clue: Finance tab / SCRT bill up ~8% at the same peaks. Reply to the procurement notice to negotiate a multi-year agreement (Finance trust −1), cut the peaks, or move to TFP (an offer made later is priced at the new list price).
- **Data centre power budget (`GREEN_IT_COD`):** On/Off CoD refused by the change desk (and CPM automation) for 7 days, day ≥ 8, once per run, forewarned by Facilities (`blocksHardware`). Responses: cap DEVT, defer discretionary batch, tune policy, permanent capacity. Simplified from "N engine-days/month" to a ban.
- **Merger:** a new LPAR with an unfamiliar workload and a bad policy lands on your CPC in 5 days.
- **Audit:** SMF retention requirements; unclassified work becomes an audit finding (Regulator
  trust).
- **Shadow IT:** DEVT used for a "temporary" production reporting job; it can't be capped
  without Digital's approval.

### 9.5 Opportunities (draft rewards, pick 1 of 3 at end of day)
Vendor tool trial (temporary unlock: the costliest overhead-free tool whose prerequisites you own, free for 3 days; buy it to keep it, `TOOL_TRIAL`), training course (permanent perk), CFO capex bonus,
contractor (temporary +hours), SQL tuning consultants (6 free hours on the SQL tuning sprint project, `SQL_SPRINT`), "friendly IBM CE" (shorter hardware
lead times), TFP contract offer, zIIP promotion pricing, codex insight.

**Perks** (sample): *Db2 Whisperer* (the DBA team tips you off when a REBIND regresses an access path; the card is otherwise silent), *HMC Ninja* (PR/SM changes
cost 0 hours), *Friends in Finance* (+10% opex), *Night Owl* (no fatigue from night pages),
*Belt and Braces* (−50% change-failure risk), *zIIP promotion* (zIIP engines cost 25% less capex for the rest of the run), *WLM training course* (policy activations take half the engineer-hours), *A mentor* (morning hints one level clearer; not offered when they are already clear), *Report Class Hoarder* (the report class advisor tool for free, so WLMGL can show each business workload on its own row; not offered once the tool is owned),
*Friend at the Vendor* (the "friendly IBM CE": hardware with 2+ days' lead arrives a day sooner), *Well Connected*
(asking around costs no hours). One-off: *Weekend push* (+3 hours tomorrow for +15 fatigue, so more change risk).
**Pacts** (constraint cards with persistent modifiers, offered in the same draft): *Offshore night desk* (+2
hours every day for the rest of the run, change-failure risk ×1.3) and *Capex for opex* (+$500k capex now, monthly
opex budget −10% for the rest of the run). Sizes in `DRAFT_TUNING`.

### 9.6 The team's own response goal (slow TSO)
The scenario's content gives TSO, the team's own work, a response goal separate from any customer SLA: an average
response time for its first period. `closeHour` derives a slow-TSO episode from the newest closed hours when
`INTERNAL_SLOW_WINDOW_HOURS` consecutive clock hours miss it. The episode has no incident, no trust loss and no SLA
score effect: it raises the engineer-hours cost of hands-on work (§6) and writes one developer complaint per episode,
naming the response time and the goal. The WLMGL TSO row is the clue path; the Codex entry explains why real policies
give TSO a short, important first period (WLM Planning 3.1 PDF p.71–72 (printed 51–52)).

---

## 10. Root-cause analysis mini-game

At end of day, each **incident** (an SLA breach episode) can be investigated with an **RCA**:

1. Pick the **affected service** and **time window** (pre-filled).
2. Pick a **root cause** from a structured taxonomy: Resource {CPU, zIIP, I/O, storage, CF, lock,
   thread/MXT, QR TCB} × Mechanism {demand surge, misclassification, priority inversion,
   capping, PR/SM, hardware fault, software regression, batch overlap, dependency starvation}.
3. Attach **evidence**: pin 1–4 data points from reports (e.g. *WLMGL 10:30 DB2STC
   CPU delay 38%*). Evidence is scored as a **proof**: the pins must satisfy the filed mechanism's and trigger's
   recipes (below, "Proof recipes").
4. Propose a **remediation** (it links to a change on the calendar).

Ground truth for the trigger comes from the cards' **footprints** (RT-14, docs/rca-design.md §4.4(1–3)). Every card
that can hurt work declares one in content (`content/footprint.ts`): the shared **resource** it loads, its **reach**
(where it loads it) and its **direct** set (`affects`: the workloads whose own demand or path it changes). The card's
`mechanisms` derive from the resource: CP (demand and CPU-per-transaction cards, runaway and looping work, agent
overhead) names the CPU family, DEPENDENCY and THREAD_LIMIT; a small system address space's overhead (SMF_AUDIT's SMF
address spaces) only CPU_CAPACITY, since it can fill a full machine but starves no period; a CPC's capacity (POWER_CAP) and zIIP loss the CPU
family and DEPENDENCY; CF cards CF_SERVICE, LOCK_CONTENTION, DEPENDENCY, CPU_CAPACITY and CPU_PRIORITY (a sync CF
request spins on the z/OS CP until the CF answers, so a slow CF burns z/OS CPU, SG24-7817-00 p.56; a lost structure
fails Db2 work); DASD cards IO; Db2 locks LOCK_CONTENTION; a region's QR TCB QR_TCB and THREAD_LIMIT; a region's storage
THREAD_LIMIT; region failures (SICK_AOR) ROUTING; a failing job JOB_FAILURE; and new work (NEW_APP_GOLIVE) every
mechanism except JOB_FAILURE. A card with no footprint (CP_SPARING, VENDOR_PRICE, GREEN_IT_COD, HIRING_FREEZE,
AUDIT_UNCLASSIFIED) hurts no work and is never blamed. The reach is the images the named workloads are routed to, the
images the named address spaces run on, named images, named CICS regions, the CPCs a capacity drop lowered, or the
whole sysplex (CF, DASD and LCU cards, Db2 locks: LCU I/O is spread over every workload's I/O). It is re-resolved
every tick while the card runs, and each hour keeps the union of what it reached, so routing work away during the hour
does not erase the card for that hour. For the CICS storage leak, only a region whose reported EDSA use is above
the modeled SOS cushion contributes to the footprint. A rolling recycle can remove one region from the next hour's
footprint while another remains. Refilling EDSA can bring the affected region back. The DFSMShsm storm contributes
while its I/O reaches LCU 30, including queued recall I/O replayed after expiry. While held, the queued recalls alone
do not contribute to the I/O footprint.

A card qualifies for an incident when it was active at any time during the incident's opening SLA hour, its mechanisms
include the incident's, and the hurt work is **direct** (listed) or **collateral**: one of its images, or one of the
images or CICS regions serving it, is in the reach. BATCH is a workload like any other here, with the critical jobs'
images as its hosts. POWER_CAP's direct set is the workloads whose effective routing puts them on the CPCs whose
capacity actually drops (same-tick commands and workloads added at the start included), re-resolved every tick with
the hour's union kept, and retained after expiry. New work (including a persistent go-live card) counts for the first
two simulated days after go-live (`content/sla.ts`), judged at the opening SLA hour; later incidents use the remaining
fallback rules. APPLICATION_ERROR has no fallback rule: only a card declares it (JOB_ABEND, an S0C7 data exception, a
CICS program leaking EDSA storage, or a retry storm whose Db2 rollbacks show the abandoned retries, RT-23). Without the
mechanism check an I/O card could take the blame for an unrelated CPU meltdown.
Card activity and the SLA hour are half-open intervals: a card ending at the hour's start or starting at its end
does not overlap. Expiry or remediation during the hour (including remediation at its end) preserves that hour's observed footprint.
When several cards qualify they rank **direct before collateral**, then **fresh before background** (a card is
background for a workload once that workload has closed a met SLA hour, or BATCH a met night, with the card already
running at its start: a long-running card is the new normal, and a card that starts later is the news), then the
longer overlap with the opening hour. Cards still equal are a tie: every qualifying card's trigger is accepted, and the
earlier-starting card is the primary (then the run's card order; there is no alphabetical tie-break). Otherwise the
trigger is new work, batch overlap (lock index), policy or growth.

Ground truth for the mechanism: the response-time component group that grew most against the workload's healthy
baseline for its clock hour. A group that grew by at least a third of the total excess is accepted beside the
primary (RT-17, docs/rca-design.md §4.2(2)), and when the groups together grew by less than 10 % of the workload's
response-time goal, no delay group explains the miss and the CPU verdict stands (A6). Queueing for MXT or DBATs also
grows when something slowed the tasks, since slower tasks hold their slot longer
(Little's law), and once rate × response time passes the limit it grows faster than the slowdown itself. So the sim also
records the queue the same arrivals would build at their unqueued service time (base latency, CPU, zIIP and I/O
connect/disconnect, no waits), and THREAD_LIMIT is credited only with that queue's growth; the rest is a symptom of
whatever slowed the tasks (APPROX: unqueued service time is the reference, so the limit's own share is slightly
understated when healthy work already queues a little). A CPU win uses RT-32's host/pool split (game rules):

- Host: largest positive `cp + ziip + backlog − CPU baseline × completions` from the workload's host wait ledger;
  ties by image id. APPROX: one workload-wide baseline. Co-hosts with ≥ `CPU_SPLIT.coHostFrac` (⅓) of total excess
  contribute their verdict; ≥ ⅔ on the leading host with another image busy < 85 % on the judged pool also accepts
  ROUTING.
- Pool: zIIP when its wait exceeds CP plus backlog wait on that host; otherwise CP. CP consumption includes IIPCP.
  With IIPHONORPRIORITY=NO or class `honorPriority` off and image CP busy < 85 %, zIIP queueing is CPU_PRIORITY and
  also accepts POLICY (SA23-1380-60 PDF p.430 (printed 394): NO prevents CP help; a class's Honor Priority=NO likewise, SC34-2662-60
  PDF p.121 (printed 101); APPROX: the hurt class alone decides, not a CICS region's transaction-class mix).
- CAPPING: only the judged image, and any of: the image was capped in ≥ `CAPPING.minHourShare` (5 %) of the hour's
  ticks; a period of the hurt work on it, or the server period holding its regions (`$SRMS001`), shows CAP delay ≥
  `CAPPING.capDelayFrac` (5 %) of its samples; or a server role it depends on (`servers`/`hostRole`) was
  resource-group capped for ≥ 5 % of the ticks. CAP delay is resource-group or discretionary capping and is not part
  of CPU delay (z/OS 3.1 RMF Report Analysis SC34-2665-60 PDF p.540 (printed 500)). A resource-group or server cap is
  POLICY unless a card is blamed, and its cause is `none:CAPPING:<host>:rg:<group>` (the capped class's group), so it
  does not group with an image cap on the same host; the basis records `capBy` IMAGE/GROUP/SERVER. Discretionary goal
  management only caps work that overachieves, so it cannot hold the hour (no special case). An hour with no judged host
  (a night, a loaded partial hour) keeps the any-host image rule; RT-21 owns the night.
- Otherwise CPU_CAPACITY iff CPC busy ≥ 90 % or image busy ≥ 95 % on the judged pool, and displaceable consumption
  < `CPU_CAPACITY.displaceableFrac` (10 %); else CPU_PRIORITY. Existing RT-07 bands read displaceable consumption:
  host room < 85 % rules capacity out; host busy ≥ 95 % and displaceable < 5 % leave capacity alone; otherwise both.
- Displaceable: captured pool engines excluding SYSTEM/SYSSTC, the hurt workload's own transactions (by workload,
  not shared class), its regions' completion-proportioned base CPU and its dependency roles (not their entire mixed
  STC class). Also exclude other SLA periods/server roles at risk: PCT attainment < target + ¼ of remaining percentage,
  AVG RT > 0.8 × budget (or failures); critical running batch during the game's night (18:00 to the day end) when
  the batch view's projected critical end is within `CPU_SPLIT.atRiskMargin` (¼) of the night window before the
  deadline (03:00 for the default 06:00 deadline). Importance does not enter.
  APPROX: whole happy classes count, workload CPU is apportioned across its class periods by observed use, and shared
  region base CPU by completions; these are not predictions of WLM's next adjustment.

All thresholds are FICTIONAL and live in `content/incidents.ts`. The basis records host, pool, normalized excess
shares, displaceable share and up to three largest eligible class consumers; a CAPPING basis also records `capBy`
(IMAGE, GROUP or SERVER) and the resource group's name. Consumer percentages are the full
class's share of captured pool APPL (not its eligible subset); names include contributing workload ids, so a runaway
sharing the hurt class is visible. Snapshot exclusions in `subjects.cpu` are read by both truth and the CPU_PRIORITY
proof predicate; proof scales a mixed row to its eligible part. Hours without a host wait ledger keep the old
first-full-host/busiest-CPC and importance-donor split. Old bases retain `donorPct`; readers prefer `displaceablePct`.
Old proofs without a consumer snapshot conservatively exclude own/server/system classes. A loaded partial RT-16
hour uses only observed grants until the next full hour (no backfill).

The healthy baseline is an EWMA (×0.8 per hour) folded only from closed hours in which the workload met its SLA
*and* no card's footprint reached it (direct or collateral): a card's own effect must not become the new normal, or a
regression is absorbed within a few hours. A permanent card (no end, such as ENCRYPTION_MANDATE) is the exception once
it is background for the workload: its cost then belongs in the baseline (user decision 2026-11-15). Beside it each
workload keeps one baseline per clock hour of day (24 slots; EWMA weight 0.5 over days, RT-17), folded from the same
met, undisturbed hours: a slot is what judges its hour and what the SMF "vs base" ratio divides by, and the rolling
EWMA is the fallback until a slot has a met hour, so old saves and a workload's first day at an hour behave as before.
The SMF 101/110 "vs base" ratio is frozen when its hour closes, against the baseline in force during that
hour, so a past row keeps its ratio however later hours move the baseline. That matches the records it is read
from: CICS completes a task's performance class data when the task terminates (*CICS TS 6 Monitoring CICS*, p.19,
https://www.ibm.com/docs/en/SSJL4D_6.x/pdf/monitoring-reference_pdf.pdf#page=19) and Db2 writes the accounting record
at thread termination (*Db2 13 for z/OS Managing Performance*, p.144,
https://www.ibm.com/docs/en/SSEPEK_13.0.0/pdf/db2z_13_perfbook.pdf#page=144), so a written hour's figures don't change
afterwards. The baseline and its learning rule are game rules, not IBM behaviour.

A miss caused by failures alone (with no failed transactions the hour would have met its SLA) has no delay group to
point at, so a card that lists the workload directly and overlaps the incident's opening SLA hour (the same half-open test
as the trigger: a card fixed or expired during the hour still names it, one that ended at its start does not) names
the mechanism (`failureMechanism`). SICK_AOR names
ROUTING: CICSPlex SM keeps routing to a region that fails transactions fast, because without abend thresholds a
fast failure looks like a fast response (CPSM uses ABENDTHRESH/ABENDCRIT and region health to choose a target;
CICS TS 6 CICSPlex SM Managing Workloads p.34). Its evidence is the CICS 110 failed share (FAIL_PCT). Without
such a card the delay groups decide as above.

**Accepted answers.** An incident's truth carries the primary answer — what the rules above rank first, and what
hints, AIOps and the bots read — and the accepted set: the answers a fair expert could defend from what the player can
see. A filed RCA scores 3 points for an accepted mechanism and 2 for an accepted trigger, so a defensible reading earns
what the primary does; there is no partial credit for the right resource with the wrong refinement (user decision on Q1,
docs/rca-design.md §4.1). The set is produced by rule when the truth is set, never listed per incident, and always
contains the primary: the blamed card's declared alternates (`alsoTriggers`/`alsoMechanisms`: XLOG_LOOP and
HSM_RECALL_STORM also POLICY, SHADOW_IT also RUNAWAY_WORK, RETRY_STORM and SICK_AOR also APPLICATION_ERROR, CICS_SOS
also STORAGE); every other qualifying card's trigger (a lower-ranked or tied card whose footprint reaches the work);
for a collateral victim, the fallback trigger as well (the policy or headroom that left it exposed to its neighbour's
card); a card that lowered the processor's capacity (POWER_CAP) adds CPU_CAPACITY; a CPU verdict inside the
§4.3 bands adds the other side of the capacity/priority split; a DEPENDENCY incident whose server image was itself
short of CPU adds CPU_PRIORITY; a resource far slower than its peers (a CF at ≥ 4× the best CF's sync service time or
async conversion, an LCU at ≥ 4× the all-LCU median DISC or response) adds CF_SERVICE or IO when that resource carries
≥ ⅓ of the work's response time (RT-35; the ratio is FICTIONAL, the fields are RMF's); a peer-slow resource below
that share is a near miss: the claim can be proven, earns nothing, and the reply names the share and the 33 % line (so
INC22's 19.5 %-of-response hour is proven but not accepted); and an incident with no card to blame accepts GROWTH and POLICY together, because no
visible data separates growth that crossed the headroom from a configuration without headroom. Authentication from an
accepted mechanism earns evidence points too. The reply names the primary and gives one line for each other accepted
answer; when a group's members have different primaries it names each distinct primary with the workloads whose truth
it is, and in any group each reason names the victim it came from (RT-28). Every truth carries its accepted set
(`acceptedAnswers`), and the primary is always part of it.

**Implementation:** evidence is pinned from structured report data (Workload Activity/WLMGL interval rows,
Monitor III — class rows, SYSWKM server rows and PROCU job rows — Db2 101, CICS 110 (transactions and the region
storage view's SOS time), Partition Data, and the CF Activity and DASD Activity rows: a CF's sync service
time or async conversion, the DASD volume summary's DISC, and an LCU's IOSQ, DISC or response time).
Hourly Db2/CICS pins label a closed hour's full range; a current-hour pin labels `:00` through the capture time.
This is the game's hourly reporting window; the pin's end tick and evidence judging are unchanged.
RMF interval pins (WLMGL, Partition Data, CF and DASD Activity) label the interval's range as the report shows it
(`D1 13:00–13:30`); they too store only the interval's end tick.
A pin is
relevant when it falls in the incident window (± 1 h), concerns the
hurt workload (or is a server-side clue), is notable, and its metric is evidence for the true mechanism or
trigger (`content/evidence.ts`). Evidence is judged against the incident's own subjects — the service classes, the serving region classes
(`serverClasses`, kept apart so a region's row is the server's), images and serving regions recorded when it opened
(`closeHour`, `batchMissIncident`) — so a policy activation or a routing change made after it opened cannot turn a pin that was
good at the time into "not about" the work; every incident carries the subjects it recorded, and a file from another
build is refused rather than judged against the present (CL-20). The
record is taken at the hour's close, so a change applied during that same hour is already in it, and a later hour
of a still-open incident keeps the subjects it opened with.
Every pin gets a **relation** to the incident, derived from those subjects: `self` (the work's own class or period,
its Db2/CICS accounting, its SMF 30 night), `server` (a CICS region serving it, or a region class), `competitor`
(another class — and only placeable from an image the work runs on, because a `*PLEX` roll-up cannot say where that
class ran) or `host` (an image or processor of the incident). Each metric lists the relations it is evidence for,
and a pin outside them scores nothing whatever its size: the work's own service metrics (`DELAY_*`, `ENDED_RATE`,
`CPU_VS_BASE`, the Db2/CICS waits) accept `self` and `server`; `APPL` and its CP/zIIP split also accept `competitor`
at half weight, because it shows a contender existed, not that it was ahead; the image and processor facts
(`PRSM_DELAY`, `CAPPED`, `CAPACITY_ADJ`, and `CPC_BUSY`/`LPAR_BUSY`, notable 90/95) are `host` only; the batch job
metrics are `self` only; the CF and DASD rows are `server` clues, the infrastructure the work's Db2 and I/O wait on;
a region's SOS time is `server` (the AOR's row names the region); a PROCU job is the work's `server` when it serves
it and otherwise a specific `competitor` on that image. The work-manager states (`WM_LOCK`, and `WM_READY` at half
weight because READY estimates CICS QR dispatch waits) are the transaction class's own (`self`/`server`).
PI and velocity are symptoms that accept any relation but never score. So another class's
CPU-delay row on a production image is not evidence about the hurt workload (only its `APPL` share is), and a
server-side clue (`SYSWKM`) still needs the exact serving image. Class rows must name an image the work runs on or `*PLEX` in every relation, so the work's own class on an image
it never ran on does not count either. Pins also store a `baseline` where the report gives one — the median of the
same row's six preceding report intervals (or closed SMF hours), or 1 for the CPU-per-transaction ratio — so a
predicate can ask whether the value is normal; Monitor III pins carry none, because that view normalises APPL and
ended/s differently (`docs/rca-design.md` §4.6). A metric whose healthy scale differs by row (a coupling facility's
own engine, one LCU among several) also has a `notableMultiple`: the value must clear that multiple of its own
baseline as well as the absolute line, so a chronically slow row does not count as evidence for every incident.
PI is a symptom and never counts on its own.

**Proof recipes (RT-13, `docs/rca-design.md` §4.6):** the per-pin verdicts above are shown, but points come from a
proof. Each mechanism and trigger has a recipe in `content/evidence.ts` (`MECHANISM_RECIPES`, `TRIGGER_RECIPES`): two
predicates, the symptom on the right subject first and then the discriminator against the nearest look-alike, or a
ruling-out reading ("its own CPU delay < 10 %") where no report shows the cause directly. A predicate lists options
(metric, accepted relations, a test: at least, below, notable, a ratio to the row's normal, within ±15 % of it, a rise
of so many APPL% points, a share of the image's logical CPs, or a row with no history), and a pin in the incident
window meets it when one option holds; a group's incidents pool their pins. A pin may serve one predicate in each of
the two recipes, which is how four pins carry both (an RCA attaches up to four; RT-27). Scoring, only for accepted answers (RT-07): a complete recipe for
the filed mechanism earns 3 evidence points (`PROOF.recipePoints`, the old three-pin relevance sum), one
predicate shown earns 0.5 (`PROOF.partialPoints`, a lone non-specific pin's old weight), and a complete recipe for
the filed, accepted trigger on top makes the evidence **strong** (+5 Insight). Two delay rows of the work's own class
no longer reach strong evidence for any CPU incident (A9). The reply ticks each predicate and names the pins that met
it (the RCA card, `play rca`), and the proof is stored on the RCA (`rca.proof`, absent when no pin was attached).
**Reply wording (RT-30):** the answer and the proof are separate. The reply says the filed mechanism and trigger are
`accepted` or `not accepted`, and an accepted alternate adds `(primary …)`; each recipe then says `proven` or `your
pins did not prove it`. A failed predicate is worded as the fact the pin must show and quotes the largest reading
among the related pins that fail it (a pin the predicate's relation and option allow). Every filed pin is listed as counted or with why it did not count (wrong window or subject, value
inside normal, or consistent but proving no predicate). At a single-incident filing, when a CP busy pin meets the
evidence line and the same resource misses its capacity line for the hour, the reply names the first breached
clock hour and the pin that met the evidence line (PT-33). **Time base (RT-31, user decision 2026-11-23):** the truth's CPU lines (busy,
displaceable share, the RT-07 bands) read the clock-hour average, the basis the SLA is judged on; a pin reads the one
RMF interval it came from. The worst interval would let a reporting lever move the verdict (`rmfIntervalMin` is the
player's, and Midwest starts coarse on purpose), and a share of ticks over the line is visible in no report (CAPPING's
tick share is, as Partition Data WLM%, z/OS 3.1 RMF Report Analysis SC34-2665-60 PDF p.401 (printed 361)). So one interval at 90.1 % in an hour averaging 87.1 % proves the CPU_CAPACITY recipe
and is accepted through the 85–95 % band beside a CPU_PRIORITY primary; in an hour under 85 % the same pin proves the
recipe and earns nothing, and the reply says why. The RCA card renders the same text from
the same functions (`recipeHeading`, `predicateText`, `pinVerdictLines`, `hourBaseNote`).
Notable recipes: CPU_CAPACITY reads a full processor (CPC/image busy ≥ 90 %, or a capacity adjustment), CPU_PRIORITY a
displaceable consumer (a less important period, or a job, at ≥ 10 % of the image), CAPPING a capped image or CAP delay;
DEMAND_SURGE is the ended rate ≥ 1.25 × its normal at a flat CPU per transaction, and a change regression the reverse
(≥ 1.3 ×, rate flat), both halves on the same row (the same class on the same image, or the same workload). THREAD_LIMIT
ties its ruling-out half to the symptom that met the first predicate. For a CICS slot queue, rule out QR saturation
with QR TCB dispatch/interval under `PROOF.qrBusyPct` (FICTIONAL) at a serving AOR or QR wait < 5 ms/txn on the hurt
work. Tasks held on a saturated QR TCB keep their MXT slots longer at an unchanged cost per transaction. To rule out
QR saturation for a `SOS_MIN` pin using dispatch, read the same AOR. One regional pin can cover multiple incidents it serves, within
each incident's evidence window. The workload-level QR wait option still applies per incident. A DBAT queue needs
normal CPU per transaction and an initiator wait needs the jobs' CPU wait < 25 %. A CICS queue beside a DBAT queue
requires both types of reading. [CICS Performance Guide PDF p.19 (printed 11)](https://www.ibm.com/docs/en/SSGMCP_6.1.0/pdf/performance_pdf.pdf#page=19)
· [PDF p.89 (printed 81)](https://www.ibm.com/docs/en/SSGMCP_6.1.0/pdf/performance_pdf.pdf#page=89) · [CICS Monitoring PDF p.295 (printed 287)](https://www.ibm.com/docs/en/SSJL4D_6.x/pdf/monitoring-reference_pdf.pdf#page=295)

CF_SERVICE and IO also accept a resource
far slower than its peers (≥ 4× the best CF's sync time or async conversion, or ≥ 4× the all-LCU median DISC or
response; the pin carries the peer reading), so a standing misconfiguration proves from the CF or DASD report even
when its own history is flat (RT-35). The truth accepts it only when that resource carries ≥ ⅓ of the response time;
below that the reply says how far short it was. Cost pins (`CPU_PER_TXN`, and Db2 101/CICS 110 `CPU_VS_BASE`) carry the ended rate printed on
the same row (`pin.rate`), so one row proves either. `CPU_PER_TXN` is Workload Activity's APPL% CP ÷ END/S in CP
ms per transaction (RMF Report Analysis 3.1 p.530, p.534), the tier-0 cost: refused on a CICS transaction row, which
reports no service consumption (p.524), so a CICS workload's cost comes from CICS monitoring. An ended rate's normal
is the **same interval (or SMF hour) on earlier days**, the slot baseline of §4.4, because the six preceding rows read
the morning ramp as a surge; on the first day it has none, and rate predicates cannot hold. The common recipes (CPU
family, DEPENDENCY, DEMAND_SURGE, change regression, RUNAWAY_WORK) each have a path through tier-0/1 reports only
(WLMGL, Monitor III, Partition Data; `METRIC_TIER`). Waits whose healthy scale differs by row (Db2 CF time, sync I/O,
DDF's other/UNK share) are read against the row's own normal as well as a fixed line, and "no history" (new work) is
read from when the row first appears. Every claim is proven from replayed report rows in the tests (sim commands, most
of them a card's own). Every mechanism × trigger pair fits in four pins, by a symbolic lower bound; 25 of the 108 need
all four because no row combines two of their facts (listed in `tests/game/proofRecipes.test.ts`; RT-27).

**Problem records (RT-22, `docs/rca-design.md` §5.1):** an incident is a problem record the game opened. The player
can open one on a **workload**, a **service-class period**, an **image** or a **job** over whole closed clock hours the
reports still hold (up to `PROBLEM.maxWindowHours`). Opening is free and freezes the window's truth: a card whose
footprint touched the subject in the window gives its mechanism and trigger; otherwise the window's closed hours are
judged by the same delay-group and clock-hour-baseline rules as an incident, plus a standing CF/LCU far slower than
its peers (RT-35); when neither finds anything the truth is **no problem**, and every mechanism is wrong. Incidents
overlapping the window are candidates too, so one record can cover hours that paged and hours that did not. A class
covers the work classified into it (or a CICS region class's served transactions), an image the work routed to it, a
job its batch night or the work on its image (APPROX).
Filing costs 0.25 engineer-hours; a wholly wrong filing loses 0.5 trust on the subject's facet once per record per day;
at most three filings a day, one an hour. A correct answer earns what a correct RCA earns, on that facet, with the same
recipes. One **episode** pays once: an incident RCA and a problem record of the same §4.5 episode earn once between
them. A later episode of the same cause (a later played day, or a fallback cause more than two hours on) is new and
pays; a record chains back-to-back quiet hours of one cause into one episode. A record unlocks no fix (no proof gate: user, 2026-11-26). The Reports tab's **Problems** card and the
play CLI (`problem ...`) open, file and review records; the window's truth stays hidden until a filing's reply.

**One RCA per root cause:** an incident is linked (`rcaGroup`) to the earlier incident with the same cause
(`truth.cause`: the blamed card's `uid`, `new:<workload>`, `change:<id>`, or `none:<family>:<host>`; `docs/rca-design.md`
§4.5). A card's incidents group across the played day, whatever mechanisms its victims show (one power cap is one cause
for a CPU-priority victim and a dependency one); a cause with no card groups only while the incidents overlap or follow
within two hours. No group crosses the 06:00 roll, where an open incident is closed and the new day's continuation is
written up on its own. The review lists the group once ("same cause: MKTQRY, …"); one RCA covers every incident in it and is
scored, rewarded and counted in the day score once, except its trust reward, which counts once per incident in the group
at filing time (`EVIDENCE.groupTrustPerIncident`; a wrong RCA's penalty is not scaled; user decision 2026-10-27). The
group's accepted answers are the union of its members', its primary is the lead's, so a mechanism or trigger accepted for
any victim scores in full. A pin counts as evidence if it supports any incident in the group. An incident that joins a
group after its RCA was filed inherits it only when the cause is that card: a later incident of a no-card cause is listed
as new, so an RCA filed at 10:00 cannot silently cover four at 13:00 (A13). Real incident management correlates alerts
the same way; one cause should not mean
five near-identical write-ups (playtest round 1, design item C).

**A missed batch window is an incident:** when the critical path misses its deadline, the day end opens a `BATCH`
incident for the night (18:00–06:00) carrying the Regulator and batch-facet trust it cost. Its ground truth comes from
SMF 30-style delay accounting on the critical jobs: each tick a job's lost elapsed time is split into CPU wait (CP and
zIIP starvation), Db2 lock waits, Db2 health (dependency), DASD queueing and pending (IOSQ + PEND share of its I/O
time), swapped-out time and initiator wait (queued → started). A critical job that ABENDed makes it JOB_FAILURE (a
mechanism only batch incidents have); otherwise the largest cause maps onto the online mechanisms (CPU, LOCK_CONTENTION,
DEPENDENCY, IO, STORAGE, THREAD_LIMIT for initiators), with the CPU split from the night's summed hours and the critical
jobs' images. The trigger is a card whose footprint reaches `BATCH` (listed, as JOB_ABEND and REORG_OVERRUN are, or
loading a critical job's image), causes that mechanism and ran during the night, ranked as above, else the online
fallback rules. It groups for RCA like any other incident. Evidence for it is pinned
from the night's SMF 30 job records (SMF tab, Batch; `pin BATCH <day> <metric>`): each cause's share of the critical
jobs' lost time (`JOB_CPU`, `JOB_IO`, `JOB_LOCK`, `JOB_DB2`, `JOB_SWAP`, `JOB_INIT`; notable at 25 %) and the count of
critical ABENDs (`JOB_ABEND`). WLMGL and Monitor III pins on the critical jobs' service classes and images also count
as about the night. Playtest round 1, design item B: two players lost 12+ Regulator
trust in a day with nothing to file an RCA against.

Rewards: correct cause → Trust + Insight. Correct cause with strong evidence → bonus and a codex
unlock. Wrong cause → small Trust loss ("the problem recurs next week"). Recurring incidents
after a correct RCA *and* remediation never recur. Players can skip RCAs (no penalty except
lost reward).

---

## 11. Progression: difficulty curve, run structure, meta-progression

### 11.1 Run structure (standard mode)
- **~40 played business days** (8 weeks), weekends auto-simulated. Two month-ends; the final
  week is **quarter-end close** (the boss).
- **Act I (days 1–10) "Settle in":** fix the starting topology's flaws; events are mild;
  campaign spikes ×2.
- **Act II (11–25) "Growth":** compounding growth bites; the first CFO cost mandate; hardware
  decisions with lead times; 1–2 constraint cards.
- **Act III (26–40) "Squeeze":** merger/new workload, regulatory deadline, quarter-end,
  overlapping events, freeze.
- After a win, **Endless mode**: keep going with escalating growth until Trust breaks. The escalation is the
  scenario's own compound growth carrying on past the quarter (no extra multiplier); the event deck keeps drawing,
  a fresh quarter's capex arrives when the player continues, and the run counts as a victory whenever it ends
  (grade uncapped; the end report and share line show the endless days).
- **Day-1 tutorial:** a skippable corner card walks the first day: watch the PI heat map, read WLMGL after the
  day closes, move the `DB*` STC rule above its clients (flaw F1), and check day 2. Steps advance from game state
  (`tutorialDb2Fixed` checks the installed or pending policy); progress is kept per viewer in localStorage.

### 11.2 Difficulty knobs
Growth multipliers, event-deck intensity (cards/day, severity tiers), constraint frequency,
starting flaws count, budget generosity, Ironman (no pause during live, no undo).

Implemented presets (`src/content/difficulty.ts`, applied in the game layer: the sim sees a scenario whose
workload and batch growth rates are scaled; Normal is the untouched balance baseline):

| | Growth | Event cards/day | Opex budget | Capex | Start trust | Pause | Hints |
|---|---|---|---|---|---|---|---|
| Story | ×0.6 | ×0.6 | ×1.15 | ×1.3 | 75 | yes | clear |
| Normal | ×1 | ×1 | ×1 | ×1 | 70 | yes | vague |
| Hard | ×1.3 | ×1.3 | ×0.92 | ×0.85 | 65 | yes | none |
| Ironman | as Hard | | | | | no (alerts slow to ½× instead) | none |

Event severity scales each card's magnitudes (the excess of a multiplier over 1, lock boosts, extra I/O;
`regionFailFrac` is an absolute fraction, scaled from zero and capped at 1):
Story 0.7×, Normal 1×, Hard/Ironman 1.25×. Constraint beats arrive 3 days later on Story
(which also drops the CFO mandate) and 4 days earlier on Hard/Ironman. Story starts with the infrastructure flaws
F7, F8 and F11 already fixed (announced in a handover message); the WLM and PR/SM flaws stay on every difficulty.

**Morning hints (lower difficulties):** on Story (and optionally Normal) the briefing inbox gets a
nudge or two based on what went wrong the previous day: e.g. "MOBILE missed its SLA while batch
ran; the DELAY breakdown in WLMGL for DDFPRD might show why" or "the critical path finished at
05:52; which jobs were waiting for an initiator?". Hints point at the right report and question,
never the answer or the fix, so diagnosis stays the gameplay (§13.3). They are built from the
same ground truth as RCA scoring (incident mechanism and trigger, batch-window slack, capping,
storage/paging) and get vaguer as difficulty rises; none on Hard or Ironman. On Story and Normal, big story beats also get a clear
advance hint (the merger: two days ahead, asking whether any classification rule catches the new OMVS work). Implemented: Story shows up to two
hints (workload, report and question), Normal one (the report only); a missed batch deadline leads, a tight
window (<30 min slack) comes after incident hints. When response time and WLM disagree (a CICS or DDF
workload missed its SLA while every service class serving it had a worst sysplex PI ≤ 1 in WLMGL all day, because
a class average or the regions' own goal hid it), the hint adds that WLMGL disagreed and points at the
per-transaction records: CICS monitoring (SMF 110) or Db2 accounting (SMF 101). A service class under new
pressure with no incident (worst PI ≥ 3 and at least double the day before; `STRAIN` in `content/hints.ts`) gets a
strain hint after the incident hints, so a regression that broke no SLA still points the player at WLMGL. A
response-time PI from an interval with fewer than `STRAIN.minEnded` ended transactions does not count (one slow
late-evening transaction reads PI 4), and batch classes (those the JES rules assign) are left to the batch hint.

### 11.3 Meta-progression ("Career")
- Career XP from runs → unlock **scenarios**: *Midwest Mutual* (bank), *Continental Insurance*
  (IMS-heavy, claims batch), *State Revenue Agency* (tax-season spike, strict regulator),
  *Global Airline Reservations* (24×7, two CPCs across sites, GDPS-style constraints).
- Unlock **starting perks** (choose 1–2 per run) and **starting tool**.
- **Codex** persists: every real concept you encounter, explained with links to IBM docs.
- *Implemented (career v1):* XP per finished run = 10 per day played + 150 for a win + a grade bonus (S 120 … D 0),
  × difficulty (Story 0.5, Normal 1, Hard 1.5, Ironman 2); seven levels (`src/content/career.ts`) each unlock one
  draft perk as an optional **starting perk**, picked in the day-1 briefing (not on the daily challenge); the top
  one (Report Class Hoarder) is the starting tool: it installs the report class advisor. The career
  lives in IndexedDB next to the save; a run counts once (`careerRecorded`), so endless days add nothing. Scenario
  unlocks wait for a second scenario.
- **Daily seed challenge**: everyone plays the same seed; compare scores. Implemented: the seed is an FNV-1a hash of the UTC date
  (`dailySeed`), the run records `daily`, and the end screen offers a copyable one-line result (`shareText`).

---

### 11.4 Game modes: Expert and Simplified (planned, PROGRESS M9)

The default is **Expert**, the game as specified in the rest of this document. **Simplified** mode keeps
the *same simulation* (same sim code, same seed gives the same world, same reports and scoring), but
abstracts the gritty z/OS details for players who aren't already experts:

- **Goal-level actions ("bundles"):** one action makes all the discrete changes an expert would make for a
  goal. For example, *Protect mobile banking from ad-hoc queries* = a new service class + a classification
  rule + a report class; *Protect the critical batch path* = a BATCHHI rule for critical jobs + an
  initiator change; *Stop dev from stealing production CPU* = DEVT weight and logical CPs + a soft cap.
  Each bundle lists the exact changes it makes (expandable), its cost and trade-off, and can be undone as a
  unit. Bundles are content data built from ordinary Change Desk requests, so engineer-hours, change risk
  and the change freeze still apply.
- **The full WLM policy definition stays visible and editable**; bundles are a shortcut, not a wall.
- **Plain-language summaries** of reports and incidents, with the raw RMF view one click away.
- **Diagnosis is still the game:** symptoms suggest several bundles (more than one valid fix); nothing is
  fixed automatically.
- Balance target: a bot using only bundles does about as well as the textbook bot (§16).

## 12. Scoring, win & loss

**Daily score** = Σ_services weight_s × attainment_s
           − cost overrun penalty
           + RCA bonuses (3 for an accepted mechanism, 2 for an accepted trigger, plus evidence)
           + efficiency bonus (MSU per business transaction, improved over baseline)

**Loss:** Trust = 0 ("You've been reassigned to the printer fleet") · two consecutive
regulatory deadline misses (regulator fine, run over) · opex overrun > 25% in a month.

**Win:** survive the quarter-end close with Trust > 0. A grade (S–D) from cumulative score,
cost efficiency, and trust.

**End-of-run report:** a "career review" with graphs of the run: R4HA over time, PI heat map
history, decisions timeline, biggest incident, best RCA.

---

## 13. Starting scenario — "Midwest Mutual" (decent but flawed)

The starting state is **plausible and mostly works**, which is what makes the flaws interesting.
Each flaw has a discoverable symptom.

### 13.1 Starting WLM policy `BASEPOL`

| Service class | Period | Goal | Imp | Classified work | Flaw? |
|---|---|---|---|---|---|
| SYSTEM / SYSSTC | – | – | – | system tasks, JES2, VTAM, TCPIP, IRLM, RMF | ✔ fine |
| STCHI | 1 | Velocity 60 | 1 | CICS regions, MQ MSTR/CHIN | ✔ ok |
| STCMED | 1 | Velocity 40 | 3 | **Db2 MSTR/DBM1/DIST**, monitors | ✖ **F1: Db2 below the work it serves** |
| STCLO | 1 | Velocity 20 | 5 | misc STCs | ✔ |
| ONLHI | 1 | 95% < 0.25 s | 1 | RBANK, CARDAUTH (CICS) | ✖ **F2: cards and retail share a class; cards' 99%/100 ms SLA invisible** |
| ONLMED | 1 | 90% < 0.5 s | 2 | TELLER, PAYMQ | ✔ |
| DDFPRD | 1 | 90% < 0.5 s, dur 2,000 SU | 2 | **all DDF incl. ADHOC** | ✖ **F3: ad-hoc queries in the same class as MOBILE; long ones stall in period 2** |
|  | 2 | Velocity 30 | 4 | | |
| BATCHPRD | 1 | Velocity 30 | 4 | **all prod batch, critical and not** | ✖ **F4: no critical-path protection** |
| BATCHHI | 1 | Velocity 50 | 3 | *(no rules point here)* | ✖ unused |
| TSO | 1 | Avg 0.5 s, dur 400 | **2** | TSO | ✖ **F5: devs at importance 2 on PROD** |
|  | 2 | Velocity 20 | 4 | | |
| DEVBAT | 1 | Discretionary | – | DEVT batch | ✔ |
| SYSOTHER | – | Discretionary | – | unclassified | (✖ new apps will land here) |

No report classes beyond service classes (**F6: poor granularity**).

### 13.2 Starting PR/SM & hardware
- **F7:** PROD2 has **no zIIPs online** (1 reserved, so it can be varied online without an IPL), while DDF (zIIP-eligible) is routed 60% to PROD2.
- **F8:** CF02 on a **shared ICF** with low weight and no thin interrupts → async conversion,
  CPU burn on z/OS.
- **F9:** DEVT has **4 logical CPs at weight 100** (entitlement ≈ 0.8 CP): VL-heavy, raises the
  LtoP ratio, and it's **uncapped**, so its peaks add to z/OS/Db2/CICS MLC.
- **F10:** Weights sum to 1000 on 8 CPs. PROD1 (500) → E=4.0 → 3VH+2VM+1VL. PROD2 (350) →
  E=2.8 → 2VH+1VM+**3VL**. DEVT (100) → E=0.8 → 1VM+3VL. SYSP (50) → E=0.4 → 1VM+1VL. That's
  8 VLs across the CPC. Rebalancing to 565/335/65/35 (still summing to 1000) gives PROD1
  E=4.52 → **4VH+1VM**, while PROD2 keeps 2VH+1VM at E=2.68. Trimming PROD2/DEVT logicals
  then cuts VLs, which improves cache efficiency and LPAR overhead. The trade-off: DEVT's
  guaranteed share shrinks. The HMC screen previews this live.
- **F11:** RMF interval 30 min (coarse); no SMF 113.
- **F12:** IEAOPT BLWLINTHD=20 (default); IIPHONORPRIORITY=YES (fine, but the player should
  understand it).
- No defined capacity anywhere → highest possible MLC (the CFO notices in week 3).

### 13.3 Design rule for flaws
Every flaw must (a) be *harmless-ish on day 1*, (b) become *visibly harmful* under growth or an
event by Act II, (c) have *one or more diagnosable symptoms* with Tier 0–1 tools, and (d) have
*multiple valid fixes* with different trade-offs.

### 13.4 Second scenario — "State Revenue Agency" (tax season)

Pick it at run start (scenario picker beside the difficulty). Same building blocks as Midwest Mutual
(one CPC, PROD1/PROD2/DEVT/SYSP, two CFs, Db2 data sharing, CICS, MQ), but the pressure is a **season**:
e-filing and refund enquiries grow ~2%/day toward a filing deadline, deadline week (day 34–37) adds a
surge on top (`DEADLINE_SURGE`), and nightly batch volumes grow 0.8%/day. The critical path is the
**refund run** (REF chain on PROD1, then NTC notices; EMP employer posting on PROD2); the Treasury takes
the refund file at 06:00, from day 15 at 05:00. Stakeholders are *Taxpayers, Refunds, Agents, Employers*
plus *Finance* and *Regulator*; a missed batch deadline costs Refunds trust. The regulator is strict:
the audit cards are drawn 1.5× as often. Story: appropriations cut (day 17, like CFO_MANDATE),
pre-filled returns go live on USS and land in SYSOTHER (day 23, hinted two days ahead), change freeze
in deadline week.

| Flaw | Where | Symptom (clue) | Fixes (trade-offs) |
|---|---|---|---|
| **G1** e-filing on a velocity goal (WEBDDF, Vel 40, Imp 4), sharing the class with compliance-analytics queries | REVPOL | EFILE SLA misses while WEBDDF's velocity looks met (WLMGL, DELAY: CPU delay behind ONLINE/AGENTS) | own class with a response-time goal (Imp 2); split analytics off (low velocity + discretionary period); or more zIIP |
| **G2** compliance-analytics batch (CMP*) is the only BATCHHI work; the refund run sits in BATCHPRD | REVPOL | refund chain stretches on busy nights while CMP jobs run fine (job end records, batch Gantt) | swap the rules; or JES initiators/SYSAFF for CMP; or a resource group cap on BATCHHI |
| **G3** no STC rule for the queue managers: MQ MSTR/CHIN default to STCLO (Vel 20, Imp 5) | REVPOL | EMPLOYER response and queue depth jump on payroll-day peaks; MQ address spaces show CPU delay | rule `MQ*` → STCHI; or route payroll traffic; or bigger MAXDEPTH (buys time only) |
| **H1** PROD1 soft-capped at 480 MSU (set in the quiet months) | HMC | R4HA reaches the cap as the season grows; capping delay on PROD1 (Partition Data, R4HA gauge) | raise or remove the defined capacity (MLC up); group capacity with PROD2; move work to PROD2 |
| **H2** IIPHONORPRIORITY=NO on PROD2 (left over from a cost study) | IEAOPT | zIIP delay for EFILE/ANALYTICS on PROD2 while its CPs have white space (DELAY, Partition Data zIIP busy) | YES (zIIP-eligible work may overflow to CPs: more MSU); add a zIIP; route DDF to PROD1 |

The event deck is the seven Midwest cards that name no Midwest workload (REORG_OVERRUN, JOB_ABEND,
CP_SPARING, HIRING_FREEZE, GREEN_IT_COD, SMF_AUDIT, AUDIT_UNCLASSIFIED; audit cards ×1.5) plus 16
agency adaptations with the same mechanics retargeted at agency workloads and agency clue text:
"File early" campaign, runaway compliance query, e-filing access-path regression, credential stuffing on
taxpayer login, refund-status retry storm, taxpayer-data encryption, zIIP loss, and the infrastructure
cards (looping log archiver, CF link/failure, DASD, lock escalation, monitor creep, power cap, HSM
recall storm, CICS SOS). Fixes that charge a bank stakeholder have agency twins charging Taxpayers,
Refunds or Agents, so no fix is free. Bank-only stories (shadow IT, teller release, booking go-live) are
left out.

### 13.5 Third scenario — "Harbourline Bank" (large estate; design, not built)

A harder run for players who have finished Midwest Mutual. The estate is big enough that the player
can't watch everything, but analytics are already partly bought, so the skill tested is **diagnosis
and trade-offs across images**, not visibility. Target: textbook bot median day ~22–26 on Normal (the
Midwest target is 28–32), expert bot still wins most seeds.

**Estate.** Two CPCs at two sites ~15 km apart, one production sysplex `HBPLEX`:

| CPC | LPARs | Notes |
|---|---|---|
| CPC1 (newer generation, more CPs) | PRDA, PRDB, DEV1 | ICF for CF01 |
| CPC2 (one generation older, sub-capacity CPs, more zIIPs) | PRDC, PRDD, TST1 | ICF for CF02 |

Six LPARs (Midwest has four), so the performance budget still needs checking (§15: ≤ 4 ms per tick).
Each PRD image defines 2 reserved logical CPs (as Midwest and Revenue do), so a CP bought or rented later can
be brought online to production without an IPL; online logicals alone cover 13 of CPC1's 14 CPs and all of CPC2's 10.
Db2 data sharing across all four PRD members; CICSPlex SM with TORs on every PRD member and AORs on
PRDA–PRDD; MQ queue-sharing group; DDF behind the sysplex distributor. CF requests from CPC2 to CF01
(and CPC1 to CF02) travel the 15 km link, so the existing sync/async heuristic (§5.9) converts more of
them to async: lock-heavy work runs slower on the "far" side of its structure.

**Analytics at the start.** RMF Monitor III, Partition Data, CF/DASD activity, CICS monitoring and Db2
accounting are installed on day 1 (`GameContent.startTools`, new). SMF 113, the capacity planner,
What-if, alerts and automation are still bought with Insight, so the tree still matters.

**Stakeholders:** *Markets* (trading-day online, heaviest weight), *Retail*, *Cards*, *Payments*,
*Finance*, *Regulator*.

#### Problem 1: strongly spiky online workload

The markets workload (`MKTORD`, CICS order capture, and `MKTQRY`, DDF price queries) has bursts far
above its hourly mean: at market open (09:30) and close (16:00), on news events (random), and on
index-rebalance days (story). A burst lifts λ ×3–6 for 30 s – 5 min.

Why it is hard (and real):
- **Interval reports hide it.** A 15-min RMF interval averages a 2-minute ×5 burst into a +25 % blip.
  WLMGL looks fine while the SLA counts misses. The clue path is Mon III (120 s range: SYSSUM PI and
  DELAY spike), CICS monitoring (per-minute response times) and SMF 113 / the incident timeline.
- **WLM is not instant.** One receiver gets help per 10 s policy interval, and the PI is built from a
  smoothed history, so a burst shorter than ~a minute is over before WLM has reacted (§5.5).
- **Capping cuts both ways.** A defined capacity / soft cap barely notices a burst: the R4HA moves
  slowly. An **absolute cap** (or an LPAR group absolute limit) clips the burst itself. Neither is free:
  removing caps raises the MLC peak, which is the R4HA, and spiky work moves the R4HA only a little.
- **Retries amplify.** Order clients time out at 2 s and retry (§5.2 retry storms), so a burst that
  overloads becomes a longer burst.

Valid fixes, each with a cost:
- **Headroom:** more CPs or On/Off CoD on CPC1 (capex/opex, MLC if the R4HA rises).
- **Goals that tolerate bursts:** percentile goals instead of average goals for MKTORD (an average goal
  is wrecked by one burst); importance 1 plus CPU-critical so lower work is displaced at once (costs
  everyone else during the burst).
- **Admission control:** CICS MAXTASKS / transaction classes, Db2 MAXDBAT, to shed or queue the
  excess (some orders are rejected: Markets trust cost per rejected % instead of per slow %).
- **Move the burst:** route MKTQRY price queries to CPC2's zIIPs (but see Problem 2).
- **Caps:** swap the absolute cap for a defined capacity (MLC risk), or raise it.

Day-1 clue: none in the inbox. The outgoing analyst's handover mail (story beat `HANDOVER`) was removed
2026-10-28 (user): it described one seed's day 1 ("Markets screams first, then Cards") as if it were fixed.
The cap shows in Partition Data and the HMC image profile like any other setting.

#### Problem 2: workload-balancing issues across the sysplex

Routing becomes a model, not a fixed table. Each routed workload has a `routingPolicy`:
- `STATIC`: fixed weights (today's `routing` table; still the default).
- `WLM`: sysplex distributor `SERVERWLM`-style weights, proportional to each member's displaceable
  capacity at the workload's importance, refreshed every minute (APPROX: real SD asks WLM every 60 s).
- `CPSM_GOAL`: CICSPlex SM goal routing, which prefers the AOR with the best recent response time and
  queue, optionally with abend-aware health checks.

Planted flaws:

| Flaw | Where | Symptom (clue) | Fixes (trade-offs) |
|---|---|---|---|
| **B1** DDF sysplex distributor on static weights 40/30/20/10 from before CPC2 was rebalanced | SD config | PRDA hot, PRDD idle; MKTQRY slow only on PRDA (Partition Data per LPAR; Mon III SYSINFO per system) | `WLM` weights (reacts to load, but chases bursts and can oscillate); recompute static weights (stale again as work grows) |
| **B2** storm drain: one AOR (CICSAOR3 on PRDC) fails transactions fast after a storage shortage; goal routing sees "fast" responses and sends it more | CPSM | Cards errors rise while average response looks *better*; abends concentrated on one region (CICS monitoring, incident log) | abend-aware routing (health threshold: slower to use a recovered region); quiesce the AOR (less capacity); fix the storage cause (RCA) |
| **B3** Distributor on default BASEWLM, which counts CP capacity only: DDF work, 60 % zIIP-eligible, is sent away from CPC2 where the zIIPs are | SD config | zIIP white space on PRDC/PRDD while PRDA/PRDB run DDF on CPs (Partition Data zIIP busy; PROCU IIP on CP) | SERVERWLM weights (CP + zIIP composite; more cross-site CF traffic); add zIIPs on CPC1 (capex); IIPHONORPRIORITY tuning |
| **B4** CF locality: the Payments Db2 lock structure is on CF01, so balancing payments evenly sends half to the far side | CFRM | payments CPU/txn and lock wait higher on PRDC/PRDD (CF Activity: async % by system; Db2 accounting) | rebalance structures (move LOCK1 or duplex it: more CF CPU); keep payments affinity to CPC1 (uneven load); accept it |

Balancing trade-off in one line: **even load vs. locality and affinity**. No setting is best in every
hour; spikes (Problem 1) make reactive routing worse, which ties the two problems together.

Story beats (sketch): day 0 welcome (estate tour, tools on), day 6 index-rebalance day (scheduled
burst ×6 at close), day 12 CFO asks for one MLC number for both CPCs, day 18 new mobile trading app
(DDF, lands under static weights), day 25 site-failover test (CPC2 drained for 2 h; all routing
policies are tested at once), regulator stress-test week near the end.

#### What has to be built (in order, each runnable on its own)

1. **Multi-CPC world.** `config.cpcs` already allows more than one; the single-CPC assumptions are
   five `cpcs[0]` call sites (critical-path projection in `step.ts`, `run.ts`, `view.ts` ×2, hardware
   catalog). Hardware purchases, HMC and Partition Data need a CPC selector. MLC: each CPC's
   sub-capacity report is separate, so a soft-capping group never spans CPCs (real: a capacity group
   is defined per CPC), and the bill sums them.
   *Done (sim/game):* the critical-path projection uses each job's sysaff CPC (unpinned jobs project
   on the first CPC), a power-cap event throttles every CPC and restores each, and
   `SET_CAPACITY_GROUP` refuses members on different CPCs. Still on the first CPC: `view.ts` ×2 and
   the hardware catalog (they wait for the UI CPC selector).
2. **Burst arrivals.** `ArrivalShape.bursts?: { ratePerHour, heightMult: [lo, hi], durationSec:
   [lo, hi] }` (seeded, per tick) plus scheduled bursts at fixed times. Default undefined, so Midwest
   and Revenue are bit-identical.
   *Done (sim):* `ArrivalShape.bursts` (`BurstShape`: random flat-topped bursts drawn per tick, plus
   `scheduled` bursts that decay linearly from their height to 1, optionally weekdays only). The RNG is
   drawn only for workloads that have bursts; `WorkloadRuntime.burst` exists only for them.
3. **Routing policies.** `routingPolicy` per workload (`STATIC | WLM | CPSM_GOAL`) and per-region
   health (fast-fail fraction) feeding `CPSM_GOAL`. New verbs: set routing policy, health threshold,
   SERVERWLM weights, quiesce region. Default `STATIC`, so existing scenarios don't change.
   *Done (sim, part 1):* `RoutingPolicy` `STATIC | WLM{distMethod: BASEWLM | SERVERWLM}` per workload (`WorkloadDef.routingPolicy`,
   state `routingPolicies`, verb `SET_ROUTING_POLICY`). WLM recomputes shares every 60 s from last
   tick's displaceable capacity at the work's dispatch priority on each candidate LPAR (the keys of
   the scenario's routing), BASEWLM on idle CP capacity, SERVERWLM on a CP/zIIP composite, with a 2 % floor and 1 % steps (`content/routing.ts`).
   `SET_ROUTING` is refused while a dynamic policy is on.
   *Done (sim, part 2):* `CPSM_GOAL{abendThreshFrac, abendCritFrac, quiesced}`. Every 30 s shares move
   half-way toward a split weighted by `prevShare × meanRt / seenRt`, where a region's seen response
   blends normal response with the fast abend time (`abendRtSec`), so a sick region draws work (B2
   storm drain). Abend compensation as in CICSPlex SM WLM: at ABENDTHRESH a region's weight halves, at
   ABENDCRIT it is avoided (keeps the 2 % trickle so its recovery is seen); quiesced regions get none.
   Region failures: `mods.regionFailFrac['WL@LPAR']`; abend rates per workload@lpar sit in
   `env.failByWorkloadLpar`, present only while a dynamic policy is on. Still to do: game-layer verbs
   and costs (step 4 content).
4. **Content:** world, workloads, policy with B1–B4 and the Problem-1 traps, events, story, hints,
   Codex (sysplex distributor, CICSPlex SM routing, storm drain, absolute capping), bot day-0 fixes,
   sweeps.

Open questions (also in PROGRESS): how SD `SERVERWLM` weights treat zIIP capacity by default; how
CPSM's abend-related health checks are configured and how quickly a recovered region gets work again;
whether an LPAR absolute cap is the right "clips bursts" lever or a group absolute limit is more
common in practice.

---

## 14. UI / screens

Visual language: **two layers**. A modern, dark, data-dense dashboard for *operating*, and
**green-screen monospace panels** for *authentic artefacts* (RMF reports, WLM ISPF-style
editor, HMC image profile). Toggle "classic 3270 colours" for purists.

1. **Ops Console (live day):** clock and speed; per-LPAR CP/zIIP busy strips (stacked by
   importance); **PI heat map** (sysplex service-class periods from live WLM samples, blue < 1 < red); SLA tickers per
   business service; R4HA gauge vs DC and the month peak; batch critical-path Gantt with
   projected finish; alert feed; stakeholder mood strip; Engineer-Hours left.
2. **Reports (RMF):** report browser by interval and type, Postprocessor-style text with
   "chart this" on any column; pin a value as RCA evidence.
3. **Monitor III** (unlock): live delay reports, WLM Activity log.
4. **WLM Policy Editor:** a tree of service definition → workloads → classes → periods;
   classification rule editor with test bench ("where does transaction `AUTH` from
   `DB2P` go?"); validate/install/activate; diff vs active policy.
5. **HMC:** CPC view (pools, engines, temporary capacity), LPAR image profiles (weights, LCPs,
   caps, DC, groups), *live polarity preview*, order upgrades.
6. **Topology map:** sysplex diagram with the dependency graph; nodes glow by health; click to
   inspect a server address space.
7. **Change Calendar & Inbox:** scheduled changes, CAB status, lead-time deliveries,
   **Ask around** (questions to people in the organisation: costs a little time, answers arrive
   hours later in office hours, one incomplete fragment each: a critical job, a lock-heavy job, a job
   class's meaning, how an app is classified, a growth estimate, a rumour of what's coming; asking works in
   the briefing, the live day and the end-of-day review, which spends the next day's hours),
   stakeholder messages.
8. **Capacity Planner / What-if** (unlock).
9. **Debrief:** SLA report card, MLC tracker, trust deltas, RCA board, draft choice.
10. **Codex:** concept encyclopedia with source links.
11. **Run map / calendar:** weeks ahead with known and fogged events.

Accessibility: colour-blind-safe palettes (PI heat map uses a blue↔orange diverging scale, not
red/green); every chart has a table view; pause is always available except in Ironman;
keyboard-first.

---

## 15. Technical architecture

- **Language:** TypeScript (strict). **Build:** Vite. **UI:** React; state lives in hooks fed by the worker's
  snapshot stream. **Charts:** lightweight SVG (no chart library).
  **Tests:** Vitest.
- **Sim core runs in a Web Worker**; the UI receives a snapshot stream (per tick at ≤ 15 Hz,
  coalesced) and sends **commands**. Headless runner via Node for balancing.
- **Determinism:** seeded PRNG (xoshiro128** or similar); *no* `Math.random`, `Date.now` or
  wall-clock in the sim. State is plain serialisable data. `step(state, commands, rng) → state`.
  Same seed + same command log ⇒ identical run (replays, daily seeds, bug repro, what-if forks).
- **Save system:** state snapshot at each phase change and every sim hour of the live day (crash-safe: a reload resumes mid-day, so a day cannot be replayed from its briefing), plus a command log; IndexedDB.
  Run transfer supports file downloads/uploads and copy/paste of the same run-file text. Export offers manual
  selection when clipboard access is denied, so sandboxed embeds can still transfer saves without downloads.
  Import confirms replacement of the current run and saved run and reports failures without discarding the input.
  Save replacement and planned-change restart confirmations use in-app dialogs, so they work in embeds that
  block browser `confirm()`. Cancel or Escape preserves the existing run/work; only explicit confirmation proceeds.
  After an import is confirmed the dialog can no longer be dismissed: the worker replaces the run on its own, so it
  stays open (Close disabled, Escape ignored) until the import result arrives. Pasted text uses the same tolerant
  decoder as uploaded files, including surrounding backticks.

```
src/
  sim/                 # PURE, deterministic. No DOM, no game rules about trust/score.
    core/              # clock, rng, units, state types, tick pipeline
    hw/                # cpc, pools, prsm (entitlement, polarity, overhead), capping, r4ha
    zos/               # dispatcher, erlang, ieaopt, address spaces, storage
    wlm/               # service definition, classification, pi, sampling, policy adjustment, resource groups
    io/                # dasd model
    cf/                # coupling facility, structures, sync/async
    subsys/            # cics, db2, ddf, mq, jes2/batch
    workload/          # arrival curves, growth, routing, retry dynamics
    measure/           # smf/rmf accumulators & record builders
    cost/              # mlc/scrt, tfp, hardware price application
  game/                # run state, economy, trust, events deck, rca, perks, progression, scoring
  content/             # DATA: scenarios, workloads, events, tools, perks, price curves, codex
  ui/                  # React app, screens, components, rmf text renderers
  worker/              # sim worker host & message protocol
tools/
  headless.ts          # run N days with a scripted/autopilot policy → text RMF reports (`npm run sim`)
  bot.ts, strategies.ts, sweep.ts   # strategy bots and balance sweeps
  bench.ts, compare.ts, lab.ts      # timing + hash, behaviour diff vs base, realism A/B lab
  ci/                  # CI gates (balanceGate.ts, behaviourNote.ts) and the remote sweep/test sharding and report tools
  play.ts              # text play interface for AI agents (PROGRESS M8.9)
.claude/agents/        # agent definitions: ten roles, players to reviewers and fixers (docs/codex.md)
.claude/skills/        # agent skills: the dev, review-and-fix and audit loops; playtest, WLM and z/OS docs
.codex/                # Codex host configuration (docs/codex.md)
docs/                  # design notes, the research ledger, the playtest checklist (README "Documents")
tests/
  sim/…                # unit + "realism" property tests
  golden/              # golden-run snapshots (seeded) to detect unintended model drift
```

Layering rule: `content → sim ← game ← ui`. The sim never imports game or ui code. The game
never touches the DOM.

---

## 16. Balancing & validation

- **Realism tests** (unit/property): e.g.
  - Importance-1 class gets CPU before importance-3 when both want it and PIs > 1.
  - Erlang-C delay for c=2, ρ=0.9 ≫ c=12, ρ=0.9.
  - R4HA > DC ⇒ capping engaged; LPAR MSU ≈ DC on average while capped.
  - Polarity table matches the published rules for E ∈ {0.8, 1.6, 2.3, 2.7, 4.0}.
  - Percentile PI is clamped to [0.5, 4.0] and computed from buckets exactly like the
    SG24-7621 example (70% goal / 0.6 s → PI 0.5 for the published distribution).
  - zIIP-eligible work on an LPAR with no zIIPs shows up as CP time, not IIP.
  - Db2 MSTR/DBM1 starvation increases DDF response without increasing DDF CPU delay.
  - Discretionary capping only triggers under all listed conditions.
  - WLM policy adjustment holds its invariants I1 … I17 (docs/wlm-design.md §5.9): property tests over generated
    images in `tests/sim/wlm-invariants.test.ts` (determinism, one change per interval, receiver order, receiver value,
    no harm to more important work, equal-importance convergence, donor order, one PI basis, the canonical ladder, CPU
    protection, skip clock without starvation, settling, not fixable not moved, minimum placement, the
    projection cost bound, an honest projection at rest), server periods in `tests/sim/wlm-servers.test.ts` (I11), and
    scenario assertions in `tests/sim/wlm-realism.test.ts` (a happy more important donor is not pushed past its
    goal; at most one move undone within two minutes on Midwest PROD2; PROD2's goal periods on at least four levels on
    day 8).
- **Cross-report invariants** (`tests/sim/report-invariants.test.ts`): every figure the player can read in the RMF
  interval reports (WLMGL, Partition Data, DASD, CF), Monitor III, the SMF views and Finance must agree with the others
  and with the sim state it is measured from. One seeded headless day per scenario in `SCENARIOS` is shared by all
  identities (`tests/helpers/reportRun.ts`): the scenario as shipped for four hours, then stress phases derived from
  its own configuration through ordinary commands (report classes on every rule and another RMF interval length;
  defined capacity, a capacity group and an absolute cap below measured demand; a resource-group maximum of each type
  on the largest goal class; each CF failed in turn; duplexing; zIIPs halved and removed; a capacity-setting
  reduction; I/O priority management off; Tailored Fit Pricing and a list-price change), then the evening batch with a
  response time goal on the largest batch class. The identities (`tests/helpers/reportIdentities.ts`) each state
  whether they are real z/OS reporting behaviour (book and page) or a game consistency rule, and give a reason for
  every tolerance. Examples: a sysplex row is the sum of its systems; Σ APPL% of an image is the CPU it was
  dispatched for; R4HA is the average of the last four hours' MSU; each hour's bill is the R4HA limited by defined
  capacity and group limit; TFP MSU-hours are Partition Data's MSU over the intervals; Monitor III read every tick of
  an interval adds up to that interval's WLMGL row (the decayed window is inverted exactly); a report class taking all
  of a service class's work shows that class's totals; SMF 101/110 workloads end as many transactions as their
  class's WLMGL rows, at the SMF response time less the thread or task-slot wait. No assertion names a scenario,
  LPAR, class or workload, an identity whose feature a scenario lacks makes no comparison there, and two coverage
  tests fail if an identity or a stress situation is reached by no scenario. A new report field joins an identity
  in the same change. Identities that do not hold yet are left out with a comment naming their BACKLOG entry
  (RF-05 … RF-08, PR-21).
- **Golden runs:** fixed seed + scripted commands → hashed day summaries; changes that alter
  them must be intentional (update the golden file in the same commit with an explanation).
- **Strategy bots** for balance (headless):
  - *Do-nothing*: should **lose between days 12–18** on Normal. (Design target; the CI gate in
    `tools/ci/balanceGate.ts` allows 8–22. Midwest's median is 9.5 since WT-06, from a planted MOBILE goal/SLA gap the
    old ladder hid; accepted by the user 2026-11-12, PROGRESS.md M8.2.)
  - *Textbook fixer*: fixes F1–F12 with known-good settings, no hardware → survives to
    ~day 28–32.
  - *Spend-to-win*: buys CoD every day → wins on SLA but trips the opex loss condition.
  - *Expert*: scripted good play → wins with grade A on Normal.
- **Agent players** (implemented, PROGRESS M8.9): AI agents play full runs through a headless text interface
  (`tools/play.ts`): it prints the briefing, inbox, incidents and requested reports as text and accepts the
  same actions the UI offers (Change Desk requests, WLM edits, RCAs, tool purchases, advance N hours).
  `plan` keeps one draft Change Desk request per day in the play file. The draft can be inspected and discarded
  without spending resources, and a CP weight or logical count edit previews entitlement and polarity.
  `plan submit` sends the request through the ordinary Change Desk path.
  Agents see only what a player sees; no hidden ground truth. Runs are deterministic (seed + command log),
  so agent results can be compared with the strategy bots. Agent definitions live in `.claude/agents/`;
  `docs/agents.md` explains how to run them. A spectator mode lets a person watch an agent's run live in the normal UI
  (read-only, polling the run file `play.ts` writes after every command).
- **Performance budget:** ≤ 4 ms per tick in the worker at 8×. Headless speed (bots, sweeps) has no hard target
  (user decision 2026-10-27; it was ≤ 2 s per day).

---

## 17. Model fidelity notes

The confirmed facts behind these ratings, with page links and where the sim differs, are in
[`docs/research.md`](docs/research.md).

| Area | Fidelity | Notes |
|---|---|---|
| WLM goal types, importance, PI formulas, percentile buckets, discretionary PI 0.81 | **Real** | Per SG24-7621 |
| Classification masks and wildcards (`%`, trailing `*`) | **Real** | WLM Planning p.104; `*` mid-pattern is a literal |
| CANCEL of an address space, automation restart (PT-52) | **Approximation** | `CANCEL_ADDRESS_SPACE` ends a base or extra address space on one image (z/OS 3.1 MVS System Commands (SA38-0666-60) PDF p.188 (printed 160)); site automation restarts a started task after 10 minutes (FICTIONAL, `content/entities.ts`), a JES job stays down. Refused for the non-cancelable system address spaces (PPT NOCANCEL needs FORCE ARM: z/OS 3.1 MVS Initialization and Tuning Reference (SA23-1380-60) PDF p.754 (printed 718); MVS System Commands PDF p.506 (printed 478); which jobnames are on the list is a game choice) and, as a game rule, for subsystem servers. APPROX: it ends on the command tick; a real CANCEL is an asynchronous ABEND and can take repeated commands. CICSXLOG is a permanent STC on PROD1 (Midwest, Revenue) at a few percent of an engine; XLOG_LOOP multiplies its CPU and its end cancels it |
| Daily rosters of DDF threads and TSO userids (PT-52, RF-11) | **Game rule** | Per workload and image, per played day, from the seed: 12 threads per image, TSO users ∝ routing share, Pareto CPU shares (FICTIONAL). An entry's ordinary CPU is a share of the fluid workload's CPU; a card's culprits (RUNAWAY: one thread, SHADOW_IT: 2–3 DEVT userids) are their own constant demand in engines, set when the card begins as (cpuMult − 1) × the workload's reference CPU, averaged over the card's usual hours, split over the culprits and at most the image's processors. The entity is one enclave or address space in the workload's last service-class period: WLM moves an address space or enclave to the next period as it consumes the period's duration in service units, and only the last period has no duration (z/OS 3.1 MVS Planning: Workload Manager PDF p.69 (printed 49), PDF p.27 (printed 7)). It therefore keeps running where it is: routing picks a target for new work requests and work already running is allowed to complete (CICS TS 6 CICSPlex SM Managing Workloads PDF p.96 (printed 90); sysplex balancing routes the arrival of work and new sessions, WLM Planning PDF p.37 (printed 17)), so the excess does not follow the workload's arrival rate, and routing the workload away does not remove it (it stays a target for `CANCEL U=`/`-CANCEL THREAD`). APPROX: a fluid engine count rather than an enclave's real dispatchable units, so one thread can reach the whole image though a query without parallelism is plausibly about one engine (BACKLOG PR-28), and the "usual hours" are the card's duration from its begin |
| Nightly Db2 utility schedule (PT-52) | **Plausible model** | REORG of the settlement table spaces, COPY and RUNSTATS on most nights (seeded per day), each a few thousand sequential I/Os a second on its LCU's hot volumes (FICTIONAL). REORG_OVERRUN keeps the REORG active at 55,000 I/Os a second; no claims, drains or log volume modelled |
| Lock escalation holder (PT-52) | **Approximation** | LOCK_ESCALATION names the settlement stream: its lock boost counts only while a job of that stream runs, and the Db2 blockers view names the running job, member and object. APPROX: a cancelled holder keeps its modeled locks through rollback, using the current attempt's elapsed time as a fictional proxy for the work since commit, and is eligible to restart after backout. Db2 13 Managing Performance PDF p.116 (printed 96) and PDF p.355 (printed 335) document log-read performance and the effect of commit frequency on rollback time |
| Sick region abends per region (PT-52) | **Approximation** | `aorFailFrac` per `workload@REGION`; CICS work is spread evenly over an image's AORs, so the image fails the mean over its regions, and the CICS per-region statistics report the abends on the sick region only (Abend Count XMRAENDC is kept per region: CICS TS 6 Statistics Reference PDF p.358 (printed 348)) |
| Operator cancellation and utility termination (PT-56) | **Approximation** | A selected batch job abends and resumes from the game's checkpoint on restart. Cancelling RMFGAT, the Monitor III data gatherer, leaves a gap for that system only: its Monitor III rows go, the sysplex rows count the other systems, pins on it are refused and the histories keep the gap (RMF User's Guide SC27-4936 PDF pp.93–95 (printed 69–71); APPROX: the CPC section keeps every partition). Of the Postprocessor reports only CF Activity is Monitor III data (SMF 74.4; Monitor I writes 70.1, 72.3, 74.1 and the rest and keeps running when RMFGAT stops), so a stopped gatherer leaves that system's Subchannel and Structure Activity rows sampled only for its up ticks, and the sysplex structure detail comes from the interval's master gatherer (the first system by id with an active gatherer); it stops while that gatherer is down and resumes when automation restarts it, the next interval re-picks the master among the then-active gatherers (Data Gatherer User's Guide PDF pp.23–24 (printed 5–6), PDF pp.102–103 (printed 84–85)). APPROX: the master is the first active system by id and moves at the next interval boundary (the books give the automatic pick, not how fast it moves); the Postprocessor interval stays on Monitor I's clock boundary, written in SYNC on every system (PDF p.39 (printed 21)), and a CANCEL only stops that gatherer's samples from the next tick (a CANCEL takes effect on the next tick; the books state what `STOP III` does to a session's interval, not what a CANCEL does to the gatherer). Cancelling MONAGENT, the vendor agent that runs the alert rules (game rule), pauses alerting sysplex-wide; firing rules clear and their duration restarts. A TSO logout removes the user's share of demand for the day. A Db2 thread cancel backs out one simulated request and releases its share of tracked reader claims immediately. A terminated utility stays off for the night. A missed COPY leaves a backup gap, and missing RUNSTATS makes Db2 work on its member more expensive until the next scheduled RUNSTATS completes (FICTIONAL). |
| Rolling CICS recycle (PT-56) | **Approximation** | In-flight tasks in the chosen AOR fail at the start of its outage. Other requests redistribute among eligible AORs, with a FICTIONAL affinity share that fails on the down region. Restart clears the region's sick state. Resetting leaked EDSA to base and letting a leak grow again is a game rule. |
| Gateway protection (PT-56) | **Game rule** | Rate limit sheds a share of all arrivals, backoff suppresses retry traffic and turns away some legitimate requests, and blocking drops attack traffic and a small share of legitimate traffic from shared addresses. The shed fractions are FICTIONAL. Operations reports the last closed hour's average offered END/S before the edge so protection does not hide the underlying surge. A pre-PT-55 save has no offered-history rows; bot gateway decisions wait for a prior-day same-hour row (at most one played day), while the Operations view shows the current offered tick, or admitted traffic (labelled as such) when even that field is absent. |
| DFSMShsm recall hold (PT-56) | **Approximation** | Extra recall I/O on LCU 30 queues during a hold, then drains at a FICTIONAL rate. Some I/O jobs need a WAIT recall at start (FICTIONAL) and fail if it is held. Operations reports incoming recall IOPS while held. |
| DP ranges, SYSTEM/SYSSTC/SYSOTHER behaviour, forced-SYSTEM address spaces | **Real** | The table as of z/OS 1.8 (SG24-6472 p.65; Enrico slide 49): 255 SYSTEM, 254 SYSSTC, 253–249 reserved (the sim: promotion 253, resource-group minimum 249, APPROX), 248 small consumer, 247–203 managed, 201–192 discretionary. Goal periods sit on a canonical ladder (246, 244, …; unbunching, WLM Services p.139), so 247 is never occupied (WT-06). The sim runs every discretionary period at 196 and has no small consumers (row "Small consumer, mean-time-to-wait") |
| Capacity adjustment (SMF70CAI/SMF70CCR, CHANGE REASON) | **Approximation** | A capacity-setting reduction (the site power cap, an operator downgrade) keeps the setting it replaced and the reason code (SMF70CCR 1 = operator, 2 = external, MVS SMF p.589); CHANGE REASON renders on the CPU Activity report header (RMF Report Analysis p.391–392: NONE / POWERSAVE (initiated by the user) / MACHINE (cycle steering, initiated by the machine)), and Partition Data no longer carries it. APPROX: the sim's CPU Activity report carries only the CHANGE REASON line per CPC (no CPU table, CPC CAPACITY or HIPERDISPATCH, p.391); SMF70CAI is kept on the interval for tooling but not printed, while real RMF shows effective capacity as CAP% in the Workload Activity POLICY header (p.543). The Monitor III CPC Capacity report has no capacity-adjustment field (p.97–98). A power cap does not slow cycle speed |
| On/Off CoD early deactivation | **Approximation** | An active lease can be ended early and reverts at 06:00 the next day. Real capacity remains active until deactivated, exhausted or the record expires, and bills on a 24-hour basis; manual deactivation removes the processors (SG24-8579-00 Jul 2025 p.370, p.372). APPROX: the game's fixed three-day lease and next-06:00 boundary stand in for operator-controlled deactivation and daily windows |
| Batch response-time goals | **Modelled** | Each finished job adds one ended transaction with its queue-plus-elapsed response time to its ending period and assigned report class (WLM Planning 3.1 p.71, p.113), whatever the period's goal type: a velocity or discretionary batch class counts its job ends too (RMF Report Analysis 3.1 p.530–531). Only a response-time goal gets a bucket observation (RMF's per-system distribution for velocity periods is not modelled). Measured AVG/PCT PIs expire at decayed completions ≤ 1e-9; tick-boundary timing, fixed decay and the cutoff are approximations. JES RT goals carry the three-completions-per-20-minutes editor advice. Batch-only AVG/PCT base/trial projections scale the measured PI by the projected execution-speed change of the elapsed part (queue held; `rtQueueSumSec`; APPROX, docs/wlm-design.md §5.8), so a batch RT period can be a receiver or a donor. Started tasks have no transaction completions |
| Dependency delay (server address spaces) | **Modelled** | Each request pays Σ latency × (1/max(health, ε) − 1 + queue ratio) per server role (SG24-7621 p.81, p.126 for the server/region split); a role capped below `SERVER_STARVATION.healthBelow` (FICTIONAL) of its demand carries only its granted share, so its dependents complete that share of arrivals, the rest time out, and their CPU falls with completions (RF-09). APPROX: fluid dependent queue (a timeout fraction, no per-request queue), only roles on the dependent's own image, and a timed-out request's CPU is not charged |
| PI window | **Simplified** | One exponential decay of 0.85 per tick (about 67 s), for every period; the sysplex PI sums the systems' accumulators. No longer window for sparse completions, and no small-sample variability for transactions (fluid completions). See [`docs/research.md`](docs/research.md) (sysplex PI; three completions per 20 minutes) and SPEC §5.5.3 |
| Small consumer, mean-time-to-wait | **Not modelled** | No period is ever a small consumer; every discretionary period runs at DP 196 rather than 201–192 by mean time to wait. See [`docs/research.md`](docs/research.md) and SPEC §5.4 |
| Policy adjustment (one receiver per 10 s, donors, net value / receiver value) | **Faithful simplification** | Projection uses our dispatcher model at sustained demand (§5.5.4); exact IBM thresholds are not public beyond patents. One PI basis (WT-04): receivers are chosen on the management PI, every trial is judged on projected PIs (`base` at the current DPs against `after`), and a candidate whose `base` is ≤ 1 is left to recover. Receiver value is 10 % of the distance to the goal with a 0.05 floor. A less important receiver never passes more important work that is missing its goal (1994 patent; Enrico slide 52). A receiver whose transaction backlog the projection bounded and whose management PI is over 4 × its `base` is not raised (`projectionTrustMax`, APPROX: guards the sim's backlog bound). Between equal-importance periods a move must leave the projected PIs closer together and, when it harms, gain more than it harms (SG24-6472 p.60; Enrico, *How WLM Works*, slide 52). Bottlenecks (WT-10): plans are built for CPU and then zIIP delay, largest first, each when it is at least 15 % of the managed delay (CPU, zIIP, I/O in velocity, storage, queue; WLM Services p.148 works delays largest first; SG24-6472 p.63–64), so waits and capping never outvote CPU delay; a period mostly waiting logs `mostly waiting, CPU delay n %: not WLM-fixable` (APPROX: only CPU and zIIP are fixed by policy adjustment). Only periods missing their goals are receivers: IBM's last case, a period meeting its goal chosen by largest PI (SG24-6472 p.63), is not modelled, so the order is not tuned while every period meets its goal (APPROX). A receiver whose every move was rejected is skipped for 3 policy adjustment cycles while more than five goal periods on the image miss their goals (WLM Services p.145 gives the clock but not its length; Sinram, SHARE 2010 session 7777 p.11 gives 3 cycles and the z/OS 1.11 exception; APPROX: the count is per image), and is not skipped at five or fewer (RF-03); a period with under 2 % managed delay is not assessed (p.144), and proposal projections are bounded at 12 per image per interval. Atomic plans (WT-08) retain safe intermediate UP/CARRY/DONOR moves and commit only with whole-plan receiver value; one carry and a bounded join-and-split repair, at most six retained moves (APPROX; SG24-6472-03 p.67–68). Donors (WT-07) use the delayed processor: happy periods by lowest worst local/sysplex PI regardless of importance, then the rest from importance 5 up, lowest PI first; unhappy more important periods excluded, at most three donors (threshold and limit FICTIONAL). The ladder, CPU protection and the donor pool are of holders (WT-09): a CICS transaction class served by TRANSACTION regions is a goal receiver or donor, and its server period moves (row "CICS region management"). No trial puts a holder below work missing its goal with a backlog the projection bounded (APPROX, the same guard of the sim's bound) |
| Incident ground truth (mechanism, trigger) | **Game rule** | Trigger by RT-14 card footprint. Largest delay-group growth against the workload's clock-hour baseline chooses the mechanism; a group with ≥ ⅓ of the total excess is accepted beside it, and a total under 10 % of the response-time goal leaves no delay group explaining the miss (RT-17); RT-32 judges CPU on the largest positive host excess, on zIIP when its wait dominates. CAPPING when that image was capped for ≥ 5 % of the ticks, when one of its hurt periods (or its `$SRMS001` server period) shows CAP delay ≥ 5 % of its samples, or when a server role the work depends on was group-capped for ≥ 5 % of the ticks (CAP delay is not CPU delay, z/OS 3.1 RMF Report Analysis SC34-2665-60 PDF p.540 (printed 500); RT-33); otherwise capacity at CPC ≥ 90 % or image ≥ 95 %, with displaceable pool use < 10 %, all on clock-hour averages (RT-31: the SLA's own basis, not moved by the player's RMF interval; a pin still reads its interval's row). SYSTEM/SYSSTC, own workload/region/server CPU and SLA/batch-at-risk work are excluded, regardless of importance. Co-host ≥ ⅓ contributes a verdict; ≥ ⅔ imbalance with a roomy peer accepts ROUTING; blocked zIIP overflow with CP room is priority/policy. A CF or LCU at ≥ 4× its best peer carrying ≥ ⅓ of the work's response time accepts CF_SERVICE or IO as an alternate (RT-35; the peer ratio is FICTIONAL, the RMF fields are not); below the share a proven claim earns nothing and the reply names the share. APPROX: the shipped model's LCUs move together (a backend degrade is global), so the I/O peer line fires only once a per-LCU divergence exists. Hour averages, margins and lines are FICTIONAL; proportional shared-region/period accounting and whole happy consumers are APPROX. Basis and proof share frozen consumer exclusions (§10); old hours retain legacy donors |
| Slow TSO and the team's engineer-hours (PT-50) | **Game rule** | The scenario content gives TSO's first period an average response goal of 0.5 s; real WLM examples use a response-time goal (percentile in the book) and importance 1 for the first period (WLM Planning 3.1 PDF p.71–72 (printed 51–52); SG24-6472 PDF p.236–237 (printed 218–219)), and WLMGL prints the response time against the goal (RMF Report Analysis 3.1 PDF p.523 (printed 483)). The two-hour window, the 1.5× cost and the hour average (all the workload's commands, not only period 1's ends) are FICTIONAL/APPROX. No incident, trust or SLA score effect; the surcharge is derived from `smfHours` and disappears when the newest hours meet the goal |
| Problem records (RT-22) | **Game rule** | A player-opened record reuses the incident truth rules (card footprint, delay groups against the clock-hour baseline, the RT-35 peer rule) and the same proof recipes, judged against the window's recorded subjects. The quiet-hour facts, the class/image/job subject mapping, the 0.25 h filing cost, the wholly-wrong-filing trust once a day and the 3/day one-an-hour limits are game constructs with no IBM source; the class/image/job mapping is APPROX. A record unlocks no fix (Q8b: no gate) |
| CF failure, structure rebuild, duplexing | **Simplified** | Rebuild by preference list and white space, fixed rebuild times, lost-structure effects as failure fractions; duplexing as a sync multiplier and extra CF CPU; CF Activity shows the secondary as its own SEC row with its request rate (RMF Report Analysis p.365) |
| CFACT lock contention | **Approximation** | STRUCTURE SUMMARY in the Postprocessor-style CF Activity report shows CONTENTION % on the lock structure, a column borrowed from Monitor III CFACT (the real Postprocessor report shows -CONT / -FALSE CONT request counts instead, RMF Report Analysis p.373) from the sysplex lock index (running batch lock intensity), 5 % per index unit capped at 90 % (FICTIONAL; RMF Report Analysis p.85 defines it as delayed requests). No serialized LIST contention, no false contention, and contention is not request-type weighted |
| Sysplex distributor WLM weights | **Simplified** | Shares recomputed each minute from the previous tick: BASEWLM ∝ idle CP capacity; SERVERWLM ∝ capacity displaceable at the work's DP, blended CP/zIIP by zIIP fraction (IP Config Guide p.555). PROCTYPE, PROCXCOST, server health term not modelled |
| CICSPlex SM goal routing | **Simplified** | Aggregate shares chase the best observed response (abends count as fast; QR TCB overload and timeouts count as slow, so only a genuinely abending region storm-drains), with ABENDTHRESH/ABENDCRIT abend compensation; real CPSM picks a region per transaction from live load and goal data |
| Arrival bursts | **Invented** | Optional per workload: random flat-topped bursts (Poisson starts, uniform height and length) and fixed-time decaying spikes (market open). Shapes are FICTIONAL, set in scenario content |
| Swap / MPL delay | **Simplified** | Only batch jobs are swappable; swap out least important first when storage overcommits; swap-in immediate when it frees |
| MQ queue depth (PAYMQ) | **Simplified** | One queue per queue manager; no timeout, put failures past MAXDEPTH (0–999 999 999); messages already queued above a lowered MAXDEPTH stay and drain (MQ 9.4 Administration Reference p.463); depth adds memory; no MQ SMF 115/116 |
| WLM I/O priority management | **Simplified** | IOSQ reordered by DP per image and I/O class (priority M/M/1, mean conserved), on or off: NO sets I/O priority = DP (WLM Planning p.115). NO leaves I/O using/delay samples out of velocity (and velocity PI) only; WLMGL, WLM_DETAIL and Monitor III still report them (p.70, p.115). APPROX: YES (goal-based I/O priorities) also uses DP |
| Discretionary goal management | **Simplified** | Eligibility per WLM Planning (velocity ≤ 30 or RT > 1 min, no resource group); small consumers skipped; other SG24-7621 Fig. 4-22 conditions not modelled. Starts at PI < 0.71 and stays capped below 0.81 (WLM's band); the cap grows with the distance below 0.81 (gain and 50 % floor FICTIONAL) |
| Resource group types 1/2/3 semantics | **Real mechanics, fluid approximation** | MVS Planning: WLM ch. 7. CP service counts toward the cap; both pools honour its awake fraction (3.1 p.60 notes 4–5). Without zIIPs, eligible work counts on CPs. Planning and dispatch share the cap, including backlog; sleeping work consumes no CPU/MSU. Continuous awake fractions omit 1/256 granularity and recovery boost. Type 2 ignores a soft cap below the LPAR share (APPROX). Minimum (WT-11): smoothed CP service must be below the resolved minimum, with a goal member missing its goal or a discretionary member showing CPU delay. A discretionary share runs at 249 before happy goal work, or 202 while an outside goal period has local PI > 1 (SG24-6472 p.63; WLM Planning p.57–59). APPROX: current local PI gates the share instead of projected harm. Type 1 is a sysplex SU/s budget split across systems by member demand including backlog (APPROX). A group on a region class caps the transactions hosted there (by host-region CPU share, APPROX) and slows the region's dependents |
| Period aging | **Real mechanics** | Transactions split analytically over periods by DUR; running batch jobs move period by the service they have consumed; long-running address spaces sit in the last period |
| HiperDispatch polarity rules | **Real (published rule of thumb)**; E < 1 → 1 VM confirmed (PR #9); a soft cap lowers E for polarity (WLM Planning p.46) | Watson & Walker 2022 |
| PR/SM overhead, short-engine effect | **Plausible model** | Coefficients invented, shape matches guidance (2:1 rule) |
| LPAR capping measurement | **Matches** | Capped share = what a binding cap removed vs. an uncapped allocation; PR/SM contention excluded. Partition WLM% is the share of the interval WLM considered to cap the image (soft cap in force: R4HA above defined capacity or a capacity-group member view over the limit), whether or not the cap removed demand; CAPPED stays the removed share. LPAR capping posts CPU delay, not CAP (RMF Report Analysis PDF p.401 (printed 361), PDF p.540 (printed 500); SMF70NSW ÷ SMF70DSA, RMF User's Guide PDF p.186 (printed 162), MVS SMF PDF p.603 (printed 575)). APPROX: Monitor III is a live view, so its WLM Capping % is the instant state rather than the interval share. SYSINFO, WFEX and the header show an image as capped when its R4HA is above its defined capacity or its own group view is over the group limit (RF-08) |
| LPAR BUSY vs MVS BUSY | **Matches** | Partition Data shows both: LPAR BUSY = dispatched / online time; MVS BUSY = ready-or-running demand / unparked online logical CPs (parked VLs leave the time range), so ready work PR/SM does not dispatch counts only in MVS BUSY and a starved low-weight LPAR reads near 100 % (RMF Report Analysis p.389). Monitor III MVS Util% uses the same value. Interval average of per-tick values |
| Batch initiation delay (WLM-managed job classes) | **Plausible model** | Jobs queued for an initiator add one delay sample per tick to their service class (WLMGL QMPL), so velocity sees the miss; JES-managed queues stay invisible (WLM Planning p.70). APPROX: counted on the first eligible system; WLM still starts at most 2 initiators per interval below 92 % busy |
| Storage Critical (paging protection) | **Plausible model** | Image paging is one over-commitment fraction; protected periods page nothing and their share moves to unprotected work in proportion to activity × steal weight (importance 5 and discretionary most), so total paging stays the same (WLM Planning p.119). APPROX: CP+zIIP activity stands in for frames held |
| CPU protection (CPU Critical, IEAOPT CCIMP) | **Plausible model** | Policy adjustment rejects any DP set where less important work reaches a protected period's DP, and restores the protection first when current DPs break it (lowers the less important periods; APPROX: direction); CCIMP (0–2, absent = 0) adds first or only periods up to that importance (Init & Tuning p.428). Scenarios run pre-3.1 (CCIMP 0); the player can set it per system. APPROX: no System Recovery Boost, so CCIMPBOOST is not modelled |
| CP and zIIP backlog under a CP cap or shortage | **Plausible model** | Transaction backlog carried per pool (CP work left unserved stays on the CPs); a batch job's CP and zIIP demand follow the pace the other pool allows (phases are sequential). APPROX: a transaction's zIIP part is not held back by its CP part |
| zIIP-eligible work with no zIIP online | **Matches** | Runs on CPs as plain CP work and queues with the CP queue ratio, not a saturated zIIP pool (Init & Tuning p.431) |
| CICS shared-region Honor Priority | **Faithful simplification** | Any participating DEFAULT CICS transaction class permits TRANSACTION regions' overflow; all NO blocks it (WLM Planning 3.1 p.121–122). Existing topology approximation: transactions share all AORs on an image; if any AOR is TRANSACTION the mix applies to all CICS transaction slices, plus each TRANSACTION AOR/TOR's own CPU. Participation includes arrivals and both pools' backlog, recomputed each tick; no transaction work reverts the address space to its own class. Other images, DDF and REGION/BOTH address spaces keep independent settings; discretionary and system-wide NO protection remain |
| R4HA (48 × 5 min), DC/GC enforcement, peak-of-sums MLC | **Real mechanics** | MVS Planning: WLM (R4HA zero at IPL, group shares by weight). Enforcement is a flat capped MSU rate (APPROX: real WLM uses a capping pattern or a phantom weight), while HiperDispatch polarity follows the phantom weight — min(entitlement, capped engines) — so a capped image can lose VH/VM logicals (§5.11.1; MVS Planning: WLM 3.1 PDF p.46 (printed 26)). Prices fictional. SCRT-style hourly value = R4HA limited by DC, and a capacity group's members together limited to the group limit (pro-rata split APPROX). MSU is counted from effective dispatch time (physical dispatch less LPAR management), so the header, Partition Data MSU AVG, Monitor III CPC MSU Act, the R4HA and the bill all agree (RF-05); a capacity group's member view is zero-filled at definition/IPL and at that member's join, is shown as AVAILABLE on Partition Data and the Monitor III CPC header, and flags the LIMIT with `*` for four hours (RF-08) |
| Tailored Fit Pricing (consumption) | **Simplified** | MSU-hours vs a committed monthly baseline, growth at 50% price; real contracts are multi-year with rollover. Month of signing prorated |
| Vendor list-price changes | **Simplified** | One run-level multiplier on sub-capacity MLC (all products alike); applies to the whole month it is in force, no proration; TFP terms are fixed once signed |
| Erlang-C CPU queueing | **Standard approximation** | Real z/OS dispatching is more complex. WT-16 (docs/archive/wlm-audit-2026-11.md §9.14): address-space queue samples use offered demand, including starved units, with eligible work assigned once across CP/zIIP; the ready-unit bound stays. Projections judge velocity before its PI ceiling of 99; management/reporting keep that ceiling. Equal-DP DDF/batch contention still depends on fictional ready-unit counts. Harbourline quick reversals rise 4 → 8, accepted by the user (2026-11-13, #331) |
| Equal-DP sharing by ready units (max-min) | **Approximation** | Fluid processor sharing over time-averaged units, not task-level time slicing. Unit counts per address-space role are FICTIONAL; transactions count one unit per engine of new work, backlog excluded (`dispatcher.ts` `shareByUnits`) |
| Measurement overhead (SMF 101/110 tracing, Monitor III gatherer) | **Plausible model** | Flat per-transaction CPU multiplier per subsystem (`mods.measureCpu`); real cost depends on trace classes and transaction profile |
| WLMGL QUEUED time (TRANS-TIME) | **Matches** | The queue part of ACTUAL: each batch completion adds its wait for an initiator to the period's queue delay time (R723CQDT) whatever its goal type, the RMF interval sums it and the WLMGL row prints QUEUED beside ACTUAL RESP (MVS SMF 3.1 [PDF p.646 (printed 618)](https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/ieag200_v3r1.pdf#page=646); RMF Report Analysis 3.1 [PDF p.531 (printed 491)](https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/erbb500_v3r1.pdf#page=531)). APPROX: only the job-queue wait, so ACTUAL − QUEUED is the job's execution time; JES conversion, affinity and ineligible time are not modelled. The split is recorded whatever the goal type, so a period that changes to an AVG/PCT goal has its earlier completions' decayed queue/execution split at once (the projection gates on the current goal kind) |
| WLMGL APPL% CP/IIPCP/IIP | **Matches** | CP includes all time executed on general CPs; IIPCP is its zIIP-eligible subset, and IIP is time executed on zIIPs (RMF Report Analysis 3.1 [p.534 Table 222](https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/erbb500_v3r1.pdf#page=534)). Service/report classes average engine use over the full interval; plex rows sum systems. APPL evidence adds CP + IIP, counting IIPCP once |
| Monitor III views (SYSSUM, SYSINFO, DELAY, PROCU, ENCLAVE, CPC, WFEX) | **Faithful simplification** | RMF field names and formulas (Report Analysis ch. 2). Built from WLM's exponentially smoothed state samples (≈ 67 s), not a fixed 120 s MINTIME; rows are service-class periods, not jobs or individual enclaves, except PROCU, which lists jobs (address spaces and running batch jobs, TSO under the user id) with each class row's CPU shared by estimated load (APPROX; an address space's estimate includes its CPU modifier, so a looping task leads its class, PT-55) and DDF enclave CPU in the DIST address space's EAppl % only (RMF Report Analysis 3.1 SC34-2665-60 PDF pp.188–189 (printed 148–149)); no IDL state, workload groups or report classes; DELAY shows % Delayed for PRC (CP + zIIP), DEV, STR, SUB, OPR, ENQ (SUB/OPR/ENQ 0) with capping counted only in DLY % and Primary Reason in RMF's forms (main jobname or *ENCLAVE of the heaviest processor user, the row's own class competing with its other units, LCU id instead of volser, LOCL, RG-Cap; RMF Report Analysis 3.1 SC34-2665-60 PDF pp.106–110 (printed 66–70)); PRC/DEV using and zIIP/IIPCP engine splits come from decayed reporting-only component sums (PR-21), so a sysplex row is the sum of its systems; MVS Util% is the MVS BUSY of the Partition Data row (ready work over unparked logical CPs); PR/SM delay % shown directly though RMF has no such field; WFEX criteria are RT/WFL% thresholds at 1.5× the goal (FICTIONAL); the header's PI heat map is the SYSSUM sysplex PI (samples where RMF reports them); history is a snapshot of that smoothed view every 120 s (MINTIME(120); RMF's default is 100 s) for 48 h (retention is a game choice; real retention depends on the VSAM data set size) |
| Multi-day projects (threadsafe, zIIP-enable, compression, SQL tuning, archive) | **Plausible model** | Flat per-transaction multipliers on CPU, I/O and zIIP eligibility; sizes FICTIONAL. Events can also cut eligibility (`ziipEligMult`, moves zIIP time back to CP) |
| Report classes in WLMGL (homogeneous / heterogeneous) | **Faithful simplification** | One row per report class; goal and PI only for a single service-class period (RMF would show report class periods) |
| WLM service policies and scheduled V WLM,POLICY= switches | **Faithful simplification** | Whole policies are swapped; policy overrides within one policy are not modelled separately. Saved definitions can also be loaded into pending edits or activated through the ordinary Change Desk path (PT-10). Real V WLM activates a previously installed policy ([MVS System Commands 3.1 p.945](https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/ieag100_v3r1.pdf#page=945)); combined installation, engineer-hours, emergency risk and briefing/live timing are game abstractions. A switch due at the tick (by schedule, or the day-start change board) is issued before the tick's queued commands, so a queued activation is the later act and wins that tick — a game rule for the pause-and-queue interface, not IBM behaviour — and the log says which scheduled switch it overrode (PR-01) |
| DASD per LCU, HyperPAV alias pools, 256 devices per LCU | **Faithful simplification** | Aliases pooled per LCU (real HyperPAV); hot volumes = top 10% with a skew; utility I/O lands on hot volumes; batch sees class-level SEQ response (APPROX). The LCU summary's IOSQ, DISC and response are the model's per-LCU figures, I/O-mix weighted |
| CF structures (LOCK/CACHE/LIST), placement, sync→async by type | **Faithful simplification** | z/OS 1.2+ heuristic: every structure type converts once its sync time passes a per-type threshold (lock threshold FICTIONAL ×1.5); thresholds not scaled by sender CP speed (APPROX) |
| SMF 101/110 views | **Faithful simplification** | From the sim's per-transaction response-time parts; all transaction CPU shown as class 1 CPU; CF time stands in for GBP/lock-structure suspensions. Db2 accounting counts commits and rollbacks per workload-hour (`QWACCOMM`/`QWACABRT`, RT-23): the retry storm backs out a FICTIONAL fixed share of its units, reporting only (the units still consumed their CPU and time), so the rollback share separates it from a demand surge. That a rollback share means client retries is the game's inference; a retry that commits at Db2 is indistinguishable from new demand |
| SMF 113 counters, LSPR category | **Plausible model / real table** | L1MP/RNI/CPI are FICTIONAL functions of polarity mix and CPC busy; the LOW/AVERAGE/HIGH table is IBM's |
| Response-time distributions | **Log-normal assumption** | Tunable σ per workload |
| CF sync/async, 50% CF guideline, shared-CF penalties | **Real concepts, invented coefficients** | Per connected system with a 10 µs/km link round trip (RMF's own figure); CF-side utilisation stays plex-wide. Reported per structure copy × system and per CF × system as RMF does (p.372–378); a duplexed request's link term uses the farther copy for both rows (APPROX). Every line's service times are per request (synchronous time over the synchronous requests), so a CF line and a subchannel line are the request-weighted figures of the structure lines under them; a subchannel line equals the sum of its structure lines (real RMF's is usually larger: facility management commands, not modelled) |
| CICS QR TCB single-engine limit | **Real limit, pooled reporting approximation** | The region statistics show QR dispatch time divided by the measured interval ([CICS TS 6 Performance Guide PDF p.19, printed 11](https://www.ibm.com/docs/en/SSGMCP_6.1.0/pdf/performance_pdf.pdf#page=19)). Every AOR on an image uses that image's pooled QR load, capped at continuous dispatch and averaged across measured ticks (APPROX). |
| CICS dynamic storage and SOS | **Real concept**, FICTIONAL sizes | Per AOR: EDSA in use = base + leak + tasks × per-task storage (CICS Performance p.73); default EDSALIM 800 MB (p.73), settable while running (p.76). In-flight tasks (min of MXT and offered concurrency) above what EDSALIM holds put the region short on storage: it delivers cap × (cap ÷ in-flight)^0.5 task slots (APPROX thrash), so a higher MXT never helps and MXT at the cap avoids the thrash (p.78). A cushion keeps ≥ 10 tasks (APPROX). Storage manager statistics in the SMF 110 view: EDSA peak, EDSALIM, SOS time (`src/sim/subsys/cics.ts`, `src/content/subsys.ts` `CICS_STORAGE`) |
| Db2 address space placement guidance | **Real (IBM)** | |
| Db2 package backout and other teams’ rollouts | **Game rule with a real Db2 operation** | `REBIND PACKAGE SWITCH(PREVIOUS)` swaps in a valid previous package copy ([Db2 13 for z/OS Command Reference, PDF pp.178–179 (printed 162–163)](https://www.ibm.com/docs/en/SSEPEK_13.0.0/pdf/db2z_13_comrefbook.pdf#page=178)). Immediate effect, deployment scheduling, rollout CPU benefits and trust costs are game rules. |
| Machine capacity, MSU/CP, price tables | **Fictional** | Proportions plausible; no real LSPR numbers |
| WLM samples | **Analytic equivalent** | Time-average concurrency per state instead of 250 ms sample counts. An address space's states are bounded by its dispatchable units (batch: one TCB per job; started tasks: `DISPATCH_UNITS`, else one): processor delay is scaled down so using + delay never exceeds them (RMF Report Analysis p.52–53, p.540). APPROX: Monitor III's single-state count per address space is not separated from WLM's per-unit count, so multi-unit address spaces can show more than one active user. CICS transaction classes report estimated EXE state percentages; ordinary resource samples/APPL belong to AOR classes (equal split, APPROX). ACTIVE combines SUB/APPL and BCP waits; READY estimates QR dispatch waits; WAITING FOR splits LOCK (Db2 locks), PROD (Db2/MQ/server waits, CF) and MISC. BTE/TOR, IDLE, EXE coverage and optional TRANS-APPL% accounting are not modeled. Reporting is independent of WLM management |
| I/O using/delay split | **Real** | Connect = using, IOSQ + pend = delay, disconnect neither (MVS Planning: WLM, velocity formula); CU queue folded into pend (APPROX) |
| Dependency delay | **Plausible model** | `latency × (1/health − 1 + queueRatio)` per server role; counted as "other" delay |
| CICS region management | **Simplified** | Per region on its STC/JES rule. CICS transactions on an image share the AORs' DP: the server period `$SRMS001` (TRANSACTION; one per system, APPROX: IBM has one per set of regions serving the same classes), which the served classes move as goal receivers and donors (free ride), or the AOR class (REGION/BOTH). TRANSACTION regions' own CPU dispatches with the transactions; their samples are reported in the region class but left out of its goal-management PI, so a class holding only such regions is not managed. BOTH = REGION for dispatch; when every region is REGION, transaction completions go to report classes only (no service-class response time data). No per-region split of a workload's transactions: if any AOR on the image is TRANSACTION, all its CICS transactions ride the transaction DP. The wait for TRANSACTION regions is the transactions' CPU delay (all of it, APPROX) |
| Percentile PI in WLM projections | **Simplified** | Reported PI stops at 4.0 (bucket layout); receiver value and donor harm use the bucketed PI of the projection at sustained demand (`base` and `after`, never this tick's own), extended past 4.0 by a log-normal quantile of the mean RT (sigma 0.5, FICTIONAL), so work far past its goal can still be helped and harm to it still vetoes a move |
| Pre-work-manager queueing (MXT, DBAT) | **Real concept** | In users' response time, not in WLM/RMF response time. A persistent queue: throughput ≤ limit ÷ hold (Little's law), Erlang-C wait below it, timeouts fail the excess. Hold time excludes the CPU backlog wait so one queue is not counted twice (APPROX). RCA truth splits the limit's own queue (at unqueued service time) from slow tasks holding slots (APPROX) |
| DDF reader locks and claims | **Approximation** | One fluid reader cohort per configured member and one shared page set. Scoped lock wait uses the previous tick's held readers. The model gives the utility one drain with a content-authored wait budget and run window. DBAT admission uses the member's estimated traffic mix. Existing blocked-workload CPU grants still apply. Db2-specific chronic-contention promotion via IWMCNTN, detailed lock granularity and full utility execution are outside this model. Both drain kinds also stop the write class and wait for a posting claim already held (Db2 13 Managing Performance PDF p.249 (printed 229), PDF p.108 (printed 88); Db2 13 Utility Guide and Reference PDF p.628 (printed 606); RF-10). APPROX: the hold is in the posting's response time and its SMF 101 drain-lock time, but not in the CICS task-slot hold: the model spreads CICS work evenly over an image's AORs, so charging a settlement-only stop to every region's task queue would starve unrelated CICS work into an SLA card (a real suspended task does hold its slot; CICS TS 6.1 Performance Guide PDF p.89 (printed 81): MXT limits the total concurrent user tasks); a waiting drain charges postings the time to its claim-release deadline plus the tick-rounded run window (PR-29). A granted drain charges only its remaining run time. The deadline estimate can overstate the wait if the claims release early or the drain times out. The model estimates the delay without keeping a posting claim queue, and a timed-out posting's class 3 time is not carried in a completion record; a writers-only drain lets the tracked readers continue through its switch phase, where Db2 would DRAIN ALL, and the UTILINIT quiesce that does not block new claimers is not modelled. The live blocker snapshot reports game workload ID and mean cohort age. [IBM research](docs/research.md#db2-locks-claims-and-drains) |
| Db2 statistics (DISPLAY DDF) view | **Approximation** | Rollbacks during the hour, per Db2 member (Q3STABRT, RT-23; split across members by the work's routing shares and frozen at close; real counters accumulate since Db2 restart), and the cumulative count of DBAT requests that waited for a slot (QUEDBAT/QDSTQDBT, Db2 13 Command Reference PDF p.303 (printed 287)). APPROX: real QUEDBAT is cumulative since Db2 restart, and the sim reports it per interval; the statistics rollback split is the game's routing model. The SMF 101 view no longer carries a DBAT queue column (Db2 does not trace the wait, Db2 13 Managing Performance PDF p.143 (printed 123)). The queue model is unchanged |
| DASD | **Plausible model** | IOSQ via M/M/c on hot volumes with HyperPAV exposures; PEND/DISC with utilisation inflation |
| CF | **Real concepts, invented coefficients** | Sync spin CPU, async conversion above a threshold, shared-engine dispatch wait, polling burns ICF share |
| Batch | **Discrete jobs, fluid CPU** | Single-threaded elapsed = CPU + I/O, stretched by CPU/zIIP starvation, Db2 health, lock contention; CP-only images retain ready demand. Separate-pool WLM trials check a conservative demand-recovery envelope using the execution cross-pacing formula; unsettled trials are rejected. Pacing and recovery remain approximations. Lost elapsed time accounted by cause per job (APPROX: the extra stretch splits between lock and Db2 health by log share) for a missed night's incident truth. A Db2 job started on an image without Db2 fails at connect (APPROX: modelled as DSNE100I, Db2 13 Messages p.140) and needs a restart; RCA truth JOB_FAILURE / POLICY when no card explains it |

Additional dispatch approximations:

- A transaction hosted partly outside a resource group shares one slice with its capped hosts. Its outside
  CP demand stays uncapped, but its outside zIIP overflow can still be clipped by the slice's CP limit.
- Converting effective execution to physical CPU consumption retains the full PR/SM grant's efficiency.
  With HiperDispatch this can overstate busy/MSU if the unused portion would have run on less efficient VM/VLs.

Whenever a coefficient is invented, it lives in `content/` with a `// FICTIONAL:` comment and
the shape it is meant to reproduce.

---

## 18. References

This is the bibliography. Individual facts, with page links, are in [`docs/research.md`](docs/research.md); its
page links point at the z/OS 3.1 editions.

Primary IBM sources:
- IBM Redbook **SG24-8579-00**, *IBM z17 (9175) Technical Guide* (July 2025): On/Off CoD active capacity,
  24-hour billing windows and manual deactivation (p.370, p.372).
  https://www.redbooks.ibm.com/redbooks/pdfs/sg248579.pdf
- IBM Redbook **SG24-7621**, *ABCs of z/OS System Programming Volume 12* (WLM): PI formulas,
  percentile buckets, sampling (250 ms), policy adjustment (10 s), DP ranges, special service
  classes, resource groups, soft/group capping, discretionary capping, CICS topology.
  https://www.redbooks.ibm.com/redbooks/pdfs/sg247621.pdf
- IBM Db2 12: *Velocity goals for Db2 address spaces*.
  https://www.ibm.com/docs/en/SSEPEK_12.0.0/perf/src/tpc/db2z_determinevelocitygoals.html
- IBM Db2 12: *Configuring zIIPs for Db2*.
  https://www.ibm.com/docs/SSEPEK_12.0.0/perf/src/tpc/db2z_ibmziip.html
- IBM, *Db2 13 for z/OS Managing Performance*: accounting classes 1–3, package accounting and DBAT queueing
  (SMF 101). https://www.ibm.com/docs/en/SSEPEK_13.0.0/pdf/db2z_13_perfbook.pdf
- IBM, *CICS TS 6 Monitoring CICS*: performance class records (SMF 110), transaction timing, QR/MXT waits.
  https://www.ibm.com/docs/en/SSJL4D_6.x/pdf/monitoring-reference_pdf.pdf
- IBM, *z/OS MVS Planning: Workload Management* (V2R5, "MVS Planning: WLM" in code comments): velocity
  formula (connect = I/O using; IOSQ, pending, CU queue = I/O delay; storage delays incl. paging, swap, MPL),
  service units for period switching (CPU + SRB only since V2R5), resource group types 1–4 and minimum/maximum
  semantics, "Include Specialty Processor Consumption", defined capacity (R4HA starts at zero after IPL; cap,
  cap pattern and phantom weight), group capacity shares, long-term CPU protection, Honor Priority (no CP help
  for discretionary work), CICS/IMS region management.
  https://www.ibm.com/docs/en/SSLTBW_2.5.0/pdf/ieaw100_v2r5.pdf
  Version 3.1 p.60 notes 4–5: resource-group awake slices and zIIP dispatchability.
  https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/ieaw100_v3r1.pdf#page=60
  Version 3.1 p.121–122: Honor Priority for transaction-server CICS/IMS regions and enclave servers;
  all served transaction classes must be NO to prevent a shared region's overflow.
  https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/ieaw100_v3r1.pdf#page=122
  z/OS 3.1 edition: "Manage Region Using Goals Of" TRANSACTION / REGION / BOTH on STC and JES rules, and the
  warning that it limits WLM's ability to manage the system (PDF p.122, p.211).
  https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/ieaw100_v3r1.pdf
- IBM, *z/OS MVS Initialization and Tuning Reference* (V2R5), IEAOPTxx: BLWLINTHD (default 20 s), BLWLTRPCT
  (default 0.5%, bounds how many units are promoted), IIPHONORPRIORITY (default YES; no zIIPs online → CPs),
  ABSMSUCAPPING (cap while R4HA ≥ limit, or always), ERV.
  https://www.ibm.com/docs/en/SSLTBW_2.5.0/pdf/ieae200_v2r5.pdf
- IBM WSC: *Blocked workload support*.
  https://www.ibm.com/support/pages/system/files/inline-files/blocked_v3.pdf
- IBM docs: *How z/OS performs sync→async conversion of CF requests*.
  https://www.ibm.com/support/knowledgecenter/en/SSLTBW_2.2.0/com.ibm.zos.v2r2.ieaf100/huer.htm
- IBM WSC, *Heuristic Conversion of CF Operations* (2007): since z/OS 1.2 lock, list and cache requests are all
  heuristic-eligible, with per-type thresholds normalised to the sender's CP speed; every Nth request stays sync.
  https://www.ibm.com/support/pages/system/files/inline-files/Sync_Async_Heuristic.pdf
- IBM: *Relating production workloads to LSPR workloads* (RNI/L1MP table).
  https://www.ibm.com/support/pages/relating-production-workloads-lspr-workloads
- IBM: *CPU MF formulas*.
  https://www.ibm.com/support/pages/system/files/inline-files/CPU%20MF%20Formulas%20April%202025_0.pdf
- IBM z/VM performance tips: *Managing PR/SM overhead* (2:1 logical:physical).
  https://www.vm.ibm.com/perf/tips/prsmovhd.html
- IBM: *CICS threadsafe white paper* (QR TCB).
  https://public.dhe.ibm.com/software/uk/itsolutions/leveragingmiddleware/new-face-of-cics/cics-threadsafe-whitepaper.pdf
- IBM: *z/OS Capacity Provisioning*.
  https://www-03.ibm.com/systems/z/os/zos/features/cpm
- IBM: *z/OS RMF Report Analysis* (SC34-2665-50, z/OS 2.5), ch. 2: common Monitor III measurements (using, delay,
  workflow, execution velocity), MINTIME and range, and the CPC, DELAY, ENCLAVE, PROCU, SYSINFO, SYSSUM and WFEX
  report field tables. https://www.ibm.com/docs/en/SSLTBW_2.5.0/pdf/erbb500_v2r5.pdf
  https://www.ibm.com/docs/SSLTBW_2.2.0/com.ibm.zos.v2r2.erbb500/toc.htm
- IBM: *What is Tailored Fit Pricing for IBM Z?* (consumption baseline, discounted growth, no capping).
  https://www.ibm.com/support/knowledgecenter/SSLTBW_2.3.0/com.ibm.zos.v2r3.izsc100/containerPricingOverview.htm

- IBM: *z/OS Workload Manager: Service classes and report classes* (homogeneous vs heterogeneous report classes).
  https://www.ibm.com/docs/en/SSGMCP_5.4.0/fundamentals/workload/workload_lp_classes.html

- IBM, *z/OS MVS Setting Up a Sysplex* (3.1): CF sync→async conversion.
  https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/ieaf100_v3r1.pdf
- IBM, *z/OS Communications Server: IP Configuration Guide* (3.1): sysplex distributor BASEWLM/SERVERWLM weights.
  https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/halz002_v3r1.pdf
- IBM, *CICS TS 6 CICSPlex SM Managing Workloads* and *CICSPlex SM Administration*: routing algorithms, abend
  probability, ABENDCRIT/ABENDTHRESH.
  https://www.ibm.com/docs/en/SSJL4D_6.x/pdf/cpsm-managing-workloads_pdf.pdf
  https://www.ibm.com/docs/en/SSJL4D_6.x/pdf/administering-cpsm_pdf.pdf
- IBM Redbook **SG24-6472-03**, *System Programmer's Guide to: Workload Manager* (Mar 2008): enqueue promotion,
  discretionary goal management PI band, equal-importance donors (p.60). https://www.redbooks.ibm.com/redbooks/pdfs/sg246472.pdf
- IBM Redbook **SG24-7817-00**, *System z Parallel Sysplex Best Practices* (Jan 2011): CICSPlex SM routing.
  https://www.redbooks.ibm.com/redbooks/pdfs/sg247817.pdf

Practitioner sources:
- Precisely, *IBM Tailored Fit Pricing: optimize mainframe* (baseline from 12 months of MSU, rollover).
  https://www.precisely.com/blog/mainframe/ibm-tailored-fit-pricing-optimize-mainframe/
- Watson & Walker, *Cheryl Watson's Tuning Letter* 2022 No. 1 (Jim Horne), "A Different Way
  to Define LPAR Weights": HiperDispatch polarity rules.
  https://tuningletter.planetmainframe.com/wp-content/uploads/samples/Reprint-of-Jims-LPAR-Management-article.pdf
- Colin Paice, *One Minute MVS performance: looking at WLM reports*.
  https://colinpaice.blog/2021/06/27/one-minute-mvs-performance-work-load-manager-looking-at-wlm-reports/
- Colin Paice, *One Minute MVS performance: DASD*.
  https://colinpaice.blog/2021/06/19/one-minute-mvs-performance-dasd/
- IntelliMagic (John Baker), *MLC Capping 101*. https://www.intellimagic.com/?p=7302
- IntelliMagic, *Tune WLM policies to improve performance and resiliency*.
  https://www.intellimagic.com/?p=14925
- Planet Mainframe, *Sub-capacity pricing and capping 101*. https://planetmainframe.com/?p=1640
- value-4it, *z/OS soft capping: balancing cost & performance*. https://www.value-4it.com/wp/?p=165
- Longpela Expertise, *Is discretionary bad?* (DGM, ERV).
  https://www.longpelaexpertise.com.au/ezine/IsDiscretionaryBad.php
- Peter Enrico, *WLM: revisiting goals over time* (SHARE).
  https://share.confex.com/share/123/webprogram/Handout/Session15850/Peter.Enrico.WLM.Revisiting.Goals.Over.Time.pdf
- Peter Enrico, *How WLM Works* (EPS), slide 52: equal-importance receiver/donor test.
  https://www.epstrategies.com/library/content/Enrico.WLM032-WLMHowWLMWorks.pdf
- SHARE: *WLM – Are you set up to fail?*
  https://share.confex.com/share/123/webprogram/Handout/Session15707/WLM%20-%20Are%20you%20Set%20Up%20to%20Fail.pdf
- SHARE: *Capping, capping, capping*.
  https://share.confex.com/share/123/webprogram/Handout/Session15719/S15719_Capping%20capping%20capping%20AllCharts.pdf
- IBM: *Parallel Sysplex performance topics* (CF < 50% busy).
  https://es.slideshare.net/slideshow/parallel-sysplex-performance-topics/7674725

Further reading to mine during implementation: *z/OS MVS Planning: Workload Management*
(SA23-1390), *z/OS RMF Report Analysis*, *z/OS RMF Performance Management Guide*, the JES2 Init &
Tuning Guide (WLM initiator queue-delay measurement), *Db2 for z/OS Data Sharing: Planning and
Administration*, Frank Kyne's and Cheryl Watson's Tuning Letter archives, and Peter Enrico's
WLM and capacity sessions.
