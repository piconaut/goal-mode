# BACKLOG.md

The development work that is scoped and ready to pick up, for **GOAL MODE**. Agents implement only from this file
(user request 2026-11-09). Anything else, including PROGRESS.md design directions, proposals awaiting the user,
milestone roadmaps and open questions, is **not** work to start until it has been scoped into an entry here.

## Rules

- **One entry per change.** Each entry is one PR's worth of work. Split it if it isn't.
- **Pick only `status: ready`.** `blocked: <reason>` entries wait for what the reason names:
  - `design`: a design call, by the user or the main agent with the user;
  - `user`: a user decision;
  - `balance`: a balance call, which stays with the main agent (CLAUDE.md);
  - `research`: an IBM-docs answer first;
  - `playtest`: a human playtest first (the entry says after what);
  - `after <ID>[, <ID>…]`: those entries merged first. The PR that fixes an entry sets every entry blocked only on
    `after` it (and nothing else still open) to `ready`, editing the `after` list otherwise.
  Unblocking an entry means rewriting it with the decision and setting it to `ready`, in a PR of its own or in the PR
  that settles the question.
- **Pick order** within a list: high/S, high/M, low/S, low/M, then L. Ties go by ID.
- **Claim by PR.** The PR that implements an entry names it in its body (`Backlog: PT-07`). An entry with an open PR
  naming it is taken. Don't write "in progress" into this file.
- **Remove on fix.** The PR that fixes an entry deletes it from this file, and records anything durable in SPEC §17,
  docs/research.md or PROGRESS.md decisions. A partial fix rewrites the entry to what remains. IDs are never reused.
- **Adding entries.** Each needs: a stable ID with its list's prefix (next free number), list, status, priority
  (`high` | `low`), size (`S` ≤ ~100 lines, `M` ≤ ~400, `L` more), area (`sim` | `game` | `ui` | `content` |
  `tooling`), source, what to change, and "Done when". `sim` entries are model changes: goldens, a "Behaviour change"
  note, a sweep (`npm run sweep:remote`) and the CLAUDE.md realism policy (zos-docs citations) apply. They stay on the
  main agent, not subagents.
- **Lists.** A loop or agent told to work through "the backlog" must be given a list name from the table below. A
  request that names no list, or names something that isn't a list here (e.g. "everything in PROGRESS.md"), isn't
  enough to start on.

| List | Prefix | What goes in it |
| --- | --- | --- |
| `playtest-fixes` | PT | Findings from human and agent playtests: bugs, clue-path gaps, UI and tooling problems |
| `rca-truth` | RT | RCA judging and incident truth (docs/rca-design.md) |
| `wlm-truth` | WT | WLM policy adjustment against real WLM (docs/wlm-design.md) |
| `pr-followups` | PR | Non-blocking findings left open by PR reviews |
| `realism-fixes` | RF | Sim model changes queued by docs/research.md rows (sim status "Fix queued") or audit rounds |
| `balance` | BL | Balance tuning: bot bands, scenario difficulty, sweep regressions. Main agent only (CLAUDE.md) |
| `cleanup` | CL | Refactors and tooling tidy-ups with no behaviour change (prove it with `npm run compare`) |
| `prologue` | PRO | The optional guided prologue, the shadow week (docs/prologue-design.md) |

## playtest-fixes

Sources: playtest round 2 (2026-11-04, Midwest Normal seed 467203, builds `2253b11` / `d8ada51`; narrative in
PROGRESS.md) unless stated. Investigation facts are in docs/research.md.

### PT-22 · Pacing and late-game engineer hours
`list: playtest-fixes · status: blocked: design · priority: low · size: M · area: game`

D17: running out of things to spend engineer-hours on. D19: system well tuned, little to do. "Ask if anything could
hit the system" was the only good late use of hours (the player liked it). Options: more projects, late-game sinks,
dynamic difficulty.

### PT-23 · One job class for every batch stream
`list: playtest-fixes · status: blocked: design · priority: low · size: L · area: game`

All Midwest production streams are class A, so non-Db2 BKP and HSK can't go to SYSP (cheaper under TFP) without the Db2
streams. Player proposal: finer job classes (Db2 production, non-Db2 utilities, reports), each with initiators per
LPAR, reclassing via a Change Desk JCL change with lead time and a small failure risk. Information in tiers: SMF 30
class and program; inbox answers per stream; the batch analysis unlock shows the network. SCHENV later.

### PT-24 · Grade S (100) felt generous
`list: playtest-fixes · status: blocked: balance · priority: low · size: S · area: game`

The player doubted it. Check the grade's inputs and caps against sweep results; the call is the main agent's. Wait
for RT-13: recipe scoring raises RCA scores, which feed the grade.

PT-25…PT-34: the headless intern playtest of the prologue, 2026-11-29 (docs/playtests/prologue-headless.md). The
step ids below are the script's own (`src/content/prologue/script.ts`), so the fix can find the text.

### PT-25 · The CLI has no Change Desk draft
`list: playtest-fixes · status: ready · priority: high · size: M · area: tooling`

W2.polarity says "change DEVT's weight in the draft and watch the polarity preview, then discard". The browser has a
change basket; the CLI's `json change` submits immediately, so the lesson cost the intern 0.5 h and 1.5 trust, changed
the weight an hour later, and restoring it cost another 0.5 h and 1.5 trust.

- Add a play-file basket: `plan <json change>` stages a ChangeRequest without spending hours or trust, `plan show`
  prints it, and `plan discard` empties it; `plan submit` sends it as the existing `change` command.
- Keep the browser's semantics: a basket is per-day and is not a planned change.

Done when `plan` stages and discards a change with no hours or trust spent and W2.polarity's step can be done through
the basket rather than only by reporting the tab, tested in `tests/tools/play.test.ts`.

### PT-27 · Ruth's RCA pins prove the mechanism but not the trigger
`list: playtest-fixes · status: ready · priority: high · size: S · area: game`

T6.evidence, H5.pin and F3.form name the pins to take; following them verbatim earned 0.5 evidence points each time, because the
pin that proves the mechanism is scored "a symptom, not a cause" for the trigger. The trigger needs a different
reading (CPU delay ≥ 10 % on the hurt class, ended/s ≥ 1.25×, APPL ≥ 50 points over normal).

- The evidence step should name the two readings it expects (one per half), or accept the mechanism's cause pin for
  the trigger when the half's own cause pin is the same reading.
- Ruth's text should say which half each pin proves.

Done when the reference route earns full evidence points on all four RCAs, and a test asserts the named pins score
both halves.

### PT-28 · The scripted week opens incidents Ruth never mentions
`list: playtest-fixes · status: ready · priority: high · size: M · area: content`

Source: the headless prologue playtest's finding 3, re-diagnosed on review (2026-11-30). The intern's Thursday RCA
scored 0 with "primary CPU_PRIORITY / policy". The CICS leak's truth is `THREAD_LIMIT / APPLICATION_ERROR`, with
STORAGE accepted, so the intern most likely filed against a different, unscripted incident, not the leak. The
design's "one scripted incident per day" (docs/prologue-design.md §4) doesn't hold.

The reference week (seed 12, Normal; every incident on the reference route) produces:
- **Tue:** five incidents, all `CAMPAIGN@1` and grouped as one RCA. MOBILE alone has the CAPPING verdict Ruth teaches.
  CARDAUTH, RBANK, TELLER and PAYMQ (down to 19.5 %) are DEPENDENCY, which points at Db2 below its clients: F1, the
  flaw the day-1 corner tutorial owns.
- **Wed:** five `POWER_CAP@2` incidents, every service's worst hour at 0.0 %.
- **Thu:** besides `CICS_SOS@3` (RBANK, PAYMQ), an unscripted CPU_PRIORITY/POLICY group on PROD2 (CARDAUTH from
  10:00, before the leak, then MOBILE and CARDAUTH again), and the Thursday-night batch misses its deadline
  (`none:CPU:PROD1`). That is month-end traffic on the untouched Midwest flaws.
- **Fri:** besides `RUNAWAY@4`, two more unscripted PROD2 CPU incidents. The batch still misses after the reference
  restart (`JOB_ABEND@4`).

The tests filter incidents by the scripted card's cause (`tests/game/prologue*.test.ts`), so none of this shows up.

Change (a design call already made on review: teach triage rather than tune the month-end away, since tuning it away
would need flaw fixes the main game still needs):
- **Thursday and Friday:**
  - A short triage beat: "not every red ticker gets an RCA; month-end on PROD2 is always tight".
  - Ruth tells the scripted incident apart from the background ones, and H5 (and F3) point the player at the
    scripted incident by its service and start time.
  - Thursday night's batch miss is acknowledged before Friday's batch lesson, as month-end volume.
- **Tuesday:** Ruth names the DEPENDENCY victims as the same cause (one RCA covers the group) without naming F1, so
  the reply's "primary DEPENDENCY" lines aren't a surprise.
- **Wednesday:** soften the scheduled `POWER_CAP` (a `// FICTIONAL:` value in `src/content/prologue/tuning.ts`) so
  that services degrade rather than all drop to 0 %, keeping RCA #2's expected truth (`CPU_CAPACITY /
  HARDWARE_FAULT`). `ScheduledCard.severity` can't do it: it scales only a card's `begin` commands
  (`src/game/run.ts`, the scheduled-card start), and `POWER_CAP` has none; its footprint is `capacityDrop: 1`, one
  capacity setting, applied unscaled. The knob has to reach that drop or the fault's window (e.g. a shorter
  `durationHours`, or a per-schedule drop override).
- Keep H2.why's storage teaching. STORAGE stays an accepted mechanism for the leak.

Done when:
- a test lists every incident per day on the reference route against an expected set per chapter (scripted cause,
  plus the allowed background causes);
- every background group is named by a step;
- the reference route's Thursday and Friday RCAs are filed against the scripted incidents;
- Wednesday's worst hour is above 0 % with the expected truth unchanged;
- the design doc's §4 and §5 say what the week now does.

### PT-58 · The play CLI drops a failed change: it costs nothing and fails again on every retry
`list: playtest-fixes · status: ready · priority: high · size: S · area: tooling`

Source: review of the headless prologue playtest (2026-11-30), the root cause of its W4 finding.
- `tools/play.ts` writes the run file only when `applyPlayCommand` returns ok, and `applyPlayCommand` appends to the
  log only then.
- A failed emergency change (`requestChange` in `src/game/run/changes.ts`) returns `ok: false` with a changed run: its hours and
  trust are charged, a FAILED record is added and, in the prologue, the scripted failure is marked. The CLI throws
  that run away.
- So a failed change costs no hours or trust in headless play and leaves no record.
- A retry re-rolls with the same attempt number, which is counted from the saved changes, so it fails identically
  for the rest of the day. In the prologue the scripted failure is never marked, so every W4 change fails at
  "risk 100%".
- The browser worker keeps the run on a failed result (`settle` in `src/worker/game.worker.ts`), so this is
  CLI-only. It still skews every agent playtest and persona run that meets a failed change.

Change:
- Save the run file, and append the command to the log, whenever a command changed the run, not only when it
  returned ok. A refusal that left the run unchanged stays unlogged.
- The CLI still prints the failure and exits non-zero.
- Replaying the log must reproduce the failure. The play-file replayers throw on any not-ok command today
  (`tools/inspect/wlm.ts`, `tools/inspect/blame.ts`, `tools/inspect/wlmStats.ts`: "replay failed at …"), so they
  must accept a logged failed change, or `npm run inspect` breaks on every run that has one.

Done when tests in `tests/tools/play.test.ts` show:
- a failed emergency change is saved with its FAILED record and its trust and hours spent;
- the retry gets the next attempt's roll;
- the prologue's W4 failure happens once and the resubmission succeeds;
- a log replay reproduces the run, and `npm run inspect` replays a log holding a failed change;
- a refused (unchanged) command is still not logged.

### PT-29 · Browser-only views make four steps pass on Next alone
`list: playtest-fixes · status: ready · priority: high · size: M · area: tooling`

M3.warm (heat map), T4.rules (classification test bench), F6.bill (SCRT report) and F4.classes/F5.diag (projected batch end/slack) point
at views the CLI cannot render, so `tutor ack` completes them without any check. T3.group's cap removal also has no hint
naming `{"group":null}`.

- Give each step a done predicate the CLI can satisfy (a `note` of the right kind: `heat`, `bench`, `scrt`,
  `batch-end`), and a CLI verb that renders the equivalent (a `heatmap` table from `piHeat`, the classifier from
  `policy`, the SCRT totals from `finance`, the batch projection from the report).
- T3.group's hint should name the edit shape.

Done when each of the four steps can only complete after the player has seen the view, headlessly, with a test.

### PT-30 · T3.delay says the primary reason is RG-Cap and the column says a region
`list: playtest-fixes · status: ready · priority: high · size: S · area: sim`

At Tuesday 12:00 on seed 12 the DDFPRD rows' `primaryReason` read `CICSAOR2` on both periods, while T3.delay says
"the primary reason is RG-Cap"; the cap was only derivable from the delay decomposition (DLY − PRC+DEV+STR).

- Reproduce at T3.delay in the reference state: is `primaryDelay` CAP for DDFPRD? If the cap binds and PRC still names a
  job, the primary-delay ranking or the renderer is wrong; if PRC legitimately leads, T3.delay's words are wrong.
- Fix whichever side the measurement says, and assert the row's reason in a mon3 test.

Done when T3.delay's claim matches the row the player reads, at the reference seed.

### PT-31 · H4 asks for data it does not provide
`list: playtest-fixes · status: ready · priority: low · size: S · area: content`

Thursday's tools chapter: `SMF113` came on trial with no step explaining it; Db2 accounting (SMF 101) needs
`DB2_ACCT` at 14 Insight, against the 9.5 the intern had left; "EDSA at EDSALIM" never appears in `smf CICS`; and CF02's
1,367.7 µs sync service (75× CF01, 75 % busy all week) is never mentioned again.

- Say which tool each view needs before the step asks for it, and what to do when Insight is short.
- Either add the region-storage row to `smf CICS` or drop the "EDSA at EDSALIM" ask.
- Return to CF02 at the handover (a flaw the week leaves in, with its number).

Done when every H4.* step names a view the player can open at that point, tested on the H4 reference state.

### PT-32 · The UI's "PI > 1 now" is the last reported interval
`list: playtest-fixes · status: ready · priority: low · size: S · area: ui`

`status` compared 4.00 with Monitor III's live 0.60 at the same clock: the heat accumulators are the last closed
interval, up to 30 minutes stale. The CLI now labels it "last reported interval"; the UI's heat map has no interval
label at all, so the same number reads as a live PI.

- Give the UI's heat map the same label, or feed it Monitor III's live SYSSUM PI when the tool is on.

Done when the UI and the CLI name the same interval (or both read live) for the same number, with a test on the label.

### PT-33 · A pin can be rejected for not matching the clock hour, inside the incident's window
`list: playtest-fixes · status: ready · priority: low · size: S · area: game`

PIN30 was refused although the 20:15–20:30 interval was the incident's window: the check compares the clock hour and
the truth's average is 63.2 % against the pin's 97 %.

- Accept an interval inside the incident's window, or say which hour the half expects.

Done when a pin on the incident's own interval is accepted, tested at that window.

### PT-34 · `advance N` can return the same clock time and read as a lost action
`list: playtest-fixes · status: ready · priority: low · size: S · area: tooling`

At D2 12:00 `advance 1` printed "Advanced to D2 12:00:00" and applied nothing, because it opened a beat that stops
the clock at the same tick. A queued policy then waited another hour.

- When the clock does not move because a beat opened, say so ("Stopped at a beat: …") and do not report an advance.

Done when `advance` at a beat tick says why the clock did not move, tested on a beat tick.

## rca-truth

RCA judging and incident truth: the work that makes RCA verdicts fair and evidence discriminating. Source for every entry: the RCA audit of 2026-11-09, [docs/rca-design.md](docs/rca-design.md) (finding
and repro ids A-n, R-n, U-n are its); the user's decisions on its §7 are recorded there. Entries are numbered in
dependency order, and `blocked: after …` holds an entry until the entries it names are merged (Rules).
- **RT-00 … RT-15 have landed**, RT-15 (grouping by cause) last. An agent playtest of four 8-day runs (2026-11-21)
  confirmed the CPU split and the baselines as the worst remaining judging problems, and the user unblocked RT-16 and
  RT-17 on it (2026-11-21). RT-16 goes first (user, 2026-11-21; docs/rca-design.md §6), split into RT-16, RT-32 and RT-33
  (docs/rt-16-design.md §7, user 2026-11-21), then RT-17; the playtest's
  findings RT-28 … RT-31 follow them (RT-31 landed 2026-11-28); RT-29 was decided 2026-11-23 and split into RT-34 and RT-35. RT-18 … RT-21 still wait for a human playtest. RT-14 (card footprints) landed
  after the `wlm-truth` core (user decision 2026-11-10). RT-22 (problem records) landed 2026-11-25 and stays; D1's proof gate (RT-24) was dropped (user, 2026-11-26) for PT-20's general operations.
- Entries that move truth labels (RT-02, RT-09, RT-14 and the `sim` entries) need a three-scenario
  `npm run sweep:remote`, because the strategy bots read `inc.truth` (docs/rca-design.md §4.8). One at a time.
- Interim fixes: RT-20 replaces the `failureMechanism` path; RT-12's relation test has replaced the RT-03 `anySubject`
  image test.

### RT-18 · Fallback triggers that are tested: surge by rate, the player's own change
`list: rca-truth · status: blocked: playtest (docs/rca-design.md §4.4(4)) · priority: low · size: M · area: game`

After RT-14 and RT-17. DEMAND_SURGE without a card when arrivals are ≥ 1.25 × the slot baseline (payday, month-end,
deadline week); POLICY primary, naming the change, when a player change in the last 24 h touched a lever of the
winning mechanism on the judged host; new-work collateral for two days. Thresholds in `content/sla.ts`. Moves truth
triggers: sweep. Done when: a Revenue deadline-week incident is DEMAND_SURGE and R-14/R-15 replies name the change.

### RT-19 · Server CPU starvation and the thread-limit reference
`list: rca-truth · status: blocked: playtest (docs/rca-design.md §4.2(3)) · priority: low · size: M · area: sim`

After RT-17. Split the `dependency` part into `serverCpu` and `serverOther` (reporting-only); region CPU wait joins
the CPU group, other servers' CPU starvation stays DEPENDENCY with the CPU refinement accepted; THREAD_LIMIT is
credited with the queue at the baseline hold time, not the unqueued time (R-15). Sweep (`tunePolicyIncidents` reads
THREAD_LIMIT). Done when: R-15's 20:00 incident is THREAD_LIMIT/POLICY and R-14 is one CAPPING group.
Cross-note (WLM audit 2026-11-10): WT-09 (server periods) and WT-10 (waits are not delays) change the same
per-period split of region CPU wait and other waits; do this entry after them and share one split
(docs/archive/wlm-audit-2026-11.md §7, §8 Q1). WT-10 (landed 2026-11-12) keeps WLM's split in `adjust/delays.ts`: `managedDelays` (CPU,
zIIP, I/O in velocity, storage, queue) and `waitingFrac` (waits over all samples); reuse them.

### RT-20 · Failure-only misses from the failure's source, not from a card
`list: rca-truth · status: blocked: playtest (docs/rca-design.md §4.2(4)) · priority: low · size: M · area: sim`

After RT-01. Record failed transactions by source per workload (slot-queue timeout, region abend, Db2 or MQ
unavailable, backlog timeout; reporting-only) and map them to THREAD_LIMIT, ROUTING, DEPENDENCY and the CPU family;
`failureMechanism` on cards goes away (U-12). Done when: SICK_AOR is ROUTING without the card field and a
MAXCONQW-style DBAT timeout hour is THREAD_LIMIT.

### RT-21 · BATCH incidents under the same rules
`list: rca-truth · status: blocked: playtest (docs/rca-design.md §4.4) · priority: low · size: M · area: game`

After RT-14. Cards whose footprint reaches the critical jobs' images or LCUs during the night qualify;
JOB_FAILURE only when the ABEND's lost time is the largest cause or the job never finished; co-dominant causes
accepted; capping by share of the night (A12). Done when: a DASD_DEGRADED at 22:00 that makes the window miss is
IO/HARDWARE_FAULT.

### RT-27 · Four pins per RCA, so every pair can reach strong evidence
`list: rca-truth · status: ready · priority: high · size: S · area: game`

Source: RT-13 (`tests/game/proofRecipes.test.ts` `FOUR_PIN_PAIRS`; docs/rca-design.md §4.6 "As built (RT-13)"). (RT-26
is skipped: an open PR for the same entry uses it.) 29 of the 108 mechanism × trigger pairs need four separate facts,
so with `EVIDENCE.perRca` = 3 they earn the mechanism's 3 points but never strong evidence. Those a shipped card can
produce: CPU_CAPACITY, CAPPING and DEPENDENCY × RUNAWAY_WORK (RUNAWAY, SHADOW_IT, and the prologue's Friday RCA),
CPU_PRIORITY and CAPPING × HARDWARE_FAULT (POWER_CAP, CF_LINK, CF_FAILURE), and the CPU family and DEPENDENCY ×
APPLICATION_ERROR (RETRY_STORM's alternate). A grouped CICS slot queue of two services (the prologue's Thursday
THREAD_LIMIT × APPLICATION_ERROR: SOS, one QR wait pin per service, and the volume reading) needs four too (RT-36).

User decision 2026-12-01: plain `EVIDENCE.perRca` = 4, the same limit in every scenario and the prologue. No separate
"strong only" slot: the fourth pin counts toward either recipe. A per-scenario or prologue-only limit is rejected.

- `content/evidence.ts`: `perRca: 4`, its comment and the recipe-block comment ("how three pins carry both").
- `tests/game/proofRecipes.test.ts`: the documented-values test and "the three-pin limit" block become four pins:
  every pair fits (the solver already shows each of the 29 needs exactly four); `FOUR_PIN_PAIRS` stays as the list of
  pairs that need the fourth pin. `tests/helpers/proofPins.ts`'s header comment.
- SPEC §10 (the evidence rules, around "how three pins carry both" and the 29-pair note), docs/rca-design.md §4.6
  ("The three-pin limit stays", "Three pins" bullet), and any Codex or tutor text that says three pins.
- Balance: strong evidence (+5 Insight) becomes reachable on more filings; the bots that file RCAs with pins
  (docs/rca-design.md §4.8) need a three-scenario `npm run sweep:remote` recorded in PROGRESS.md M8.2.

Done when: `EVIDENCE.perRca` = 4, a test asserts every mechanism × trigger pair fits in four pins, the UI's evidence
counter reads n/4, the docs say four, and the sweep is recorded. Unblocks PT-27's Thursday reference filing the
primary THREAD_LIMIT with full and strong evidence (PR #532).

### RT-36 · Rule out QR saturation with the region's QR TCB reading, not one QR wait pin per incident
`list: rca-truth · status: ready · priority: low · size: M · area: sim`

Source: PR #532 (PT-27): Thursday's prologue RCA could not prove its primary THREAD_LIMIT within `EVIDENCE.perRca` = 3,
so the reference filed the accepted STORAGE. User decision 2026-12-01: option B below. RT-27 (four pins) fits
Thursday's two-service group; this entry remains for groups of three or more services, where THREAD_LIMIT's
mechanism recipe alone overflows four pins.

- **Problem.** RT-34 ties THREAD_LIMIT's ruling-out half to the symptom per incident (`game/proof.ts` `rulesOut`): a
  CICS slot queue (`MXT_WAIT`, `SOS_MIN`) needs `QR_WAIT` < 5 ms/txn on each grouped incident's own CICS 110 row. A
  group of N services then needs 1 + N + 1 pins for THREAD_LIMIT × APPLICATION_ERROR (Thursday's Retail Banking and
  Payments: 4; `CICS_SOS` can reach four workloads: 6), and 1 + N for the mechanism alone. STORAGE's second half (`OWN_CPU_LOW`) is untied and always fits,
  so on grouped CICS incidents the engine pays the alternate more than the primary. Grouping is automatic, so the
  player cannot avoid it.
- **Real behaviour.** QR saturation is a region property: only one transaction at a time runs on the QR TCB, and its
  busyness is measured per region as the QR TCB Dispatch / Interval ratio (CICS TS 6 Performance PDF p.19 (printed
  11)), from the dispatcher's TCB Mode statistics (CICS TS 6 Statistics Reference PDF p.68 (printed 58)). QRMODDLY is
  one task's wait for QR redispatch (CICS TS 6 Monitoring PDF p.295 (printed 287)): the region's condition seen
  through each workload's transactions.
- **Sim today.** QR is pooled per image over its AORs (`sim/core/tick/demand.ts` `meanQrFrac`, `qrTcb`); a workload's
  QR wait is `cpuSecPerTxn × meanQrFrac × qrWaitRatio`. `qrBusy` is computed each tick and not exposed, so no report
  can show it.
- **Change.**
  1. Reporting-only sim field: each image's QR TCB busy (`qrBusy`, the dispatch / interval share) on the tick output;
     the game's hour accumulator averages it per AOR into `CicsStorageHour` beside `sosSec` (every AOR of an image
     shows the image's pooled value: `// APPROX:` until QR is modelled per region). `npm run compare --drop` names it.
  2. CICS region statistics (the view behind `cicsStorageStats`) gains a "QR dispatch/interval %" column; a
     `QR_BUSY` metric (relation `server`) pinnable from it in the `CICS_STORAGE` pin source.
  3. THREAD_LIMIT's ruling-out option for `MXT_WAIT` and `SOS_MIN` becomes `below('QR_BUSY', PROOF.qrBusyPct,
     ['server'])`, tied to the symptom per serving region rather than per incident: one region pin covers every
     grouped incident that region serves. `PROOF.qrBusyPct` is `// FICTIONAL:`, set so the RT-34 INC35 shape (QR
     saturated) fails and the SOS week passes; IBM's "50 % or less" is guidance, not the line. Keep `QR_WAIT` < 5 as
     a per-incident option, so single-incident filings that use it still prove. The DBAT and initiator ties are
     unchanged.
  4. Report identity in `tests/helpers/reportIdentities.ts` (the column equals the accumulated busy), Codex line on
     the QR TCB ratio, docs/rca-design.md §4.6, SPEC §17, a `docs/research.md` row with the three citations.
- **Done when:** a grouped two-service SOS RCA proves THREAD_LIMIT × APPLICATION_ERROR with SOS, one QR busy pin and
  CPU per transaction normal; a region with QR saturated fails the ruling-out half; single-incident, DBAT and
  initiator verdicts and `FOUR_PIN_PAIRS` are unchanged; `npm run compare` shows no sim difference beyond the dropped
  field.

## wlm-truth

WLM policy adjustment: the work that makes the adjustment loop behave like IBM's description as one model.
**All entries are done** (WT-17, 2026-11-13); new WLM findings go here with the next free number (WT-18). Source
for every entry: the WLM audit of 2026-11-10, now [docs/archive/wlm-audit-2026-11.md](docs/archive/wlm-audit-2026-11.md) (finding
ids W-n, repro ids R-n, S-n, C-n and its section numbers); the model as built and the invariants I-n are in
[docs/wlm-design.md](docs/wlm-design.md). Entries are numbered in dependency order.
- **Sequencing against `rca-truth`** (user decision 2026-11-10, docs/archive/wlm-audit-2026-11.md §7): the core WT-04 … WT-09 and
  WT-10 land after RT-06 (the counterfactual validator) and before RT-14 (card footprints), so footprints and
  balance are built once, on the WLM players will keep. Each of those PRs reports RT-06's validator differences.
- **One at a time.** Each `sim` entry: goldens regenerated with a "Behaviour change" note, `npm run bench` before and
  after (tick budget, SPEC §15), a three-scenario `npm run sweep:remote` (seeds 1–10, Normal) recorded in
  PROGRESS.md M8.2, and the realism policy (cite docs/wlm-design.md §3's pages in code comments).
- **Coupled core:** WT-04 and WT-08 are not to be split or delegated; the main agent implements them. WT-09 is
  cross-layer and stays on the main agent too. The single-rule entries (WT-05, WT-07, WT-10, WT-11) may go to
  the Opus `realism-fixer` subagent, with the main agent reviewing and running the sweep (user decision on §8 Q7,
  2026-11-10; an exception to the rule that `sim` entries stay on the main agent).
- **Attended sessions** (user decision 2026-11-10): WT-04, WT-08 and WT-09 are not for `dev-loop`. Each is done in
  a session the user watches; that session sets the entry to `ready` when it starts. Their `after` dependencies
  still hold. With them gated, `dev-loop rca-truth,wlm-truth` reporting both lists finished means "WT-08's turn"
  (WT-04 landed 2026-11-11), not the playtest cue. User request 2026-11-11: one attended session takes WT-04 …
  WT-09 in order, one PR each, so WT-05 … WT-07 are done there too rather than by `dev-loop`. User decision
  2026-11-12 (after the design review of WT-04 … WT-08): WT-10 goes before WT-09, in the same attended session.
- **Coefficients** go to `src/content/wlm/tuning.ts` `POLICY_ADJUST` with `// FICTIONAL:` notes (names and values
  in docs/wlm-design.md §5.10); approximations get `// APPROX:` (its list). Do not tune a coefficient to move a
  balance band (archive §8 Q2).
- Statistics named in "Done when" are from `inspect … wlm-stats` (WT-01) on seed 42, Normal, no player actions:
  S-1 Midwest days 1–2, S-2 Revenue days 1–3, S-3 Harbourline days 1–3 (baseline numbers in the archive's §1).

## pr-followups

Non-blocking findings from PR reviews. Entries PR-01–PR-10 came from #178–#185 (2026-11-04), each still present
on `dev` at 7fbeffa; later entries name their source.

### PR-28 · How far a runaway entity's CPU can reach
`list: pr-followups · status: blocked: design · priority: low · size: S · area: sim`

Source: review of PR #514 (RF-11, 2026-11-27). A loaded entity may demand up to its image's online CP+zIIP processors
(`entityEngineCap`), so one DDF thread models as a parallel query: 3.1 engines on a measured Harbourline run. A thread
without query parallelism is plausibly about one engine, but the books read do not settle it. Options: cap a
`DDF_THREAD` load at one engine (or a content coefficient for query parallelism); keep the image cap and state the
parallelism assumption; or make the reach a card/content property. Done when: the user decides and the cap, SPEC §17
and the realism test match.

### PR-29 · A posting's drain wait leaves out the drain's own run
`list: pr-followups · status: ready · priority: low · size: S · area: sim`

Source: review of PR #517 (RF-10, N3, 2026-11-28). While a drain is `WAITING` (`src/sim/subsys/db2Contention.ts`),
`drain.untilTick` is the wait deadline, so the posting's remaining time in `src/sim/core/tick/demand.ts` (the RF-10
block, `remainSec`) leaves out the run window that follows. With 25 s of wait left and a 20 s run, a posting is
held 25 s when its real wait is 45 s, past the 30 s claim timeout. Postings early in the window also fail on the
deadline even when the readers release sooner. Change: while `WAITING`, count the remaining wait plus the run
window, or keep it and mark it `// APPROX:` with the reason. Done when: a test pins the posting's held time or
failure in both phases, SPEC §17 states the rule, and goldens and the sweep follow the sim-entry rules.

### PR-30 · Does RMF hand the CF master gatherer to another system within an interval?
`list: pr-followups · status: blocked: research · priority: low · size: S · area: sim`

Source: review of PR #517 (RF-12, N4, 2026-11-28). `src/sim/measure/rmf.ts` gates CF Usage on any gatherer being up,
but the structure detail on the interval's master (`cfMaster`, the first system by id whose gatherer is active),
which is re-picked only at the next interval. Whether real RMF Monitor III moves the sysplex master role to another
system mid-interval when the master's gatherer stops is unverified (the reviewer's books clone failed to load). Check
with the `zos-docs` skill (`piconaut/ibm-zos-books`; RMF User's Guide and Report Analysis on the CF Activity data
gatherer). Done when: a docs/research.md row records the answer with page citations, and either the model is
confirmed (a citation in the code comment) or this entry is rewritten as the fix and set to `ready`.

## realism-fixes

### RF-14 · Why a binding resource-group cap opens an unrelated incident
`list: realism-fixes · status: ready · priority: high · size: M · area: sim`

Source: PRO-04 (PR #521) tuning, 2026-11-29. The prologue installs a type 2 resource-group maximum on DDFPRD
(`DDFLIMIT`, 50 % of each image's entitlement). A cap that binds on Monday (46–49 %, tested over seeds 3, 6, 7, 12)
also opens a CARDAUTH CPU_PRIORITY incident on PROD2 in the same hour: Cards work (ONLHI transactions in the CICS
AORs) misses its 100 ms SLA because the image's remaining work is slower, not because the capped class took its CPU.
With the cap fitted not to bind (50 %), Monday on the reference week (seed 12) is quiet (seed 7 still opens the Cards
incident at 50 %, docs/prologue-design.md §11.9) but there is no CAP delay at all (0.01 % of samples, the
lunch response time identical to an uncapped run), so the design's "warm with CAP delay" Monday (docs/prologue-design.md
§3.4) cannot be produced.

That looks wrong against the model's own rules: a maximum only makes the group's work wait — "Maximum is enforced"
(z/OS 3.1 MVS Planning: Workload Management SC34-2662-60 PDF p.59 (printed 39)), and work above it is slowed down
by swapping, a changed dispatching priority or capped service (same book, PDF p.57 (printed 37)) — and
RMF reports that wait as capping delay (RMF Report Analysis SC34-2665-60 PDF p.540 (printed 500); Monitor III DELAY's
RG-Cap reason, PDF p.110 (printed 70)). Capping DDF should leave the CICS AORs more CPU, not less.

Candidate causes to settle, in this order:
1. **Blocked-work promotion of capped work.** `src/sim/core/tick/dispatch.ts` promotes any period with
   `starvedSec >= blwlinthdSec`. The cap's own cut is not starvation: `src/sim/wlm/eval/prepare.ts` removes it from
   the slice's dispatchable demand and `src/sim/wlm/eval/results.ts` reports it as `delayCap`, while `starved` reads
   only `delayCpu`. Real promotion applies to work with ready-to-run units that gets no CPU "because of its low
   dispatch priority" (z/OS 3.1 MVS Init & Tuning Reference SA23-1380-60 PDF p.427 (printed 391), IEAOPTxx
   BLWLINTHD), and capped work is marked non-dispatchable (RMF Report Analysis PDF p.540 (printed 500)). Check which
   periods are promoted on PROD2 with and without the cap (DDFPRD's uncapped remainder, or another class); if the cap
   changes promotion so that it displaces the CICS AORs, fix that and test the before/after.
2. **PR/SM share.** When the capped class sleeps, PROD2's demand falls, so its weight share buys less real CPU and the
   remaining latency-bound work slows. Settle it with the PR/SM weight and dispatch rules (how an LPAR's share follows
   its demand), cited from the PR/SM book, then test.
3. **DP ladder shift.** Adding a group reorders dispatch priorities even when the cap does not bite (observed:
   DDFPRD#1 238 → 242, ONLHI#1 240 → 238 between the capped and uncapped runs). A changed dispatching priority is one of
   the ways the system slows work that exceeds its maximum (WLM Planning SC34-2662-60 PDF p.57 (printed 37)), but
   that applies to the group's own work while it is over the maximum, not to a cap that does not bite or to ONLHI,
   which is outside the group. Check how the sim's ladder placement reads the group; if a group that is not binding
   moves periods, that is the bug.

Done when:
- a regression test binds DDFPRD's cap on PROD2 and shows CAP delay on DDFPRD while CARDAUTH (or another unrelated
  class) keeps its SLA — or, if the measured behaviour turns out to be real z/OS, the test asserts that behaviour and
  this entry's text is replaced by the citation that explains it;
- `npm run compare` is identical and the bench hashes unchanged (no shipped scenario has a resource group; goldens
  move only if a shipped scenario does, and then a `npm run sweep:remote` is recorded);
- PROGRESS records the mechanism;
- if the cap's side effects go away, open a PRO entry to restore PRO-04's Monday symptom (a binding cap with CAP delay
  and no breach) and retune `DDFLIMIT`.

## balance

Balance calls stay on the main agent (CLAUDE.md "Working process"); a loop may pick these only on the main agent.
Tune after the RT entries that move truth labels have landed (RT-00, RT-02, RT-09, RT-14), because they change what
the strategy bots do (docs/rca-design.md §4.8); tuning before them would be redone.

## cleanup

### CL-41 · One workflow doc; AGENTS.md keeps only what is Codex-specific
`list: cleanup · status: blocked: needs user-attended session · priority: low · size: M · area: tooling`

Source: codebase survey (2026-11-16). The PR workflow is stated in three places: CLAUDE.md "Working process",
PROGRESS.md "Branch workflow" (about lines 553–582, with the CI gates and the GitHub settings) and AGENTS.md "Branch
workflow", "Reviews" and "Attribution". The "check before you finish" list is restated in `.claude/agents/pr-fixer.md`
and `realism-fixer.md`, and in the `dev-loop` and `audit-loop` skills. Change: `docs/workflow.md` becomes the single
source (branches, PRs, CI gates, GitHub settings, definition of done). CLAUDE.md keeps a short summary and the link;
PROGRESS.md, AGENTS.md, the agents and the skills link to it. Repoint every citation of "PROGRESS.md 'Branch
workflow'": `.github/workflows/ci.yml` line 1, the `audit-loop` skill and CLAUDE.md. The loops match the exact
strings `Automated pr-reviewer report` and `Automated pr-fixer report`, and the `<!-- pr-… -->` markers: keep them
word for word where the loops read them. Done when: each rule is stated once, a grep for "Branch workflow" finds
only the new doc and links to it, and the review header strings are unchanged.

## prologue

Source: [docs/prologue-design.md](docs/prologue-design.md) (merged in #490; user decisions in its §14). The prologue
is the optional scenario `midwest-prologue`, on the Midwest plant as is. Hard rule for every entry: no change to
goldens, bench hashes, bots or sweeps. Each PR pastes `npm run compare -- --base origin/dev` and the Midwest and
Harbourline bench hashes, and keeps the prologue out of `SCENARIOS`. Mentor text that states z/OS behaviour follows the
design doc's §12 (an existing SPEC or research.md citation, or a `zos-docs` check).

### PRO-07 · Prologue human playtest
`list: prologue · status: blocked: user · priority: high · size: S · area: tooling`

The headless half is done (PR #525): the intern brief (`goal-mode-intern`), the beginner route through the five
chapters, its write-up in `docs/playtests/prologue-headless.md`, and its findings filed as PT-25…PT-34.

- Run one human playtest of the shadow week with the new prologue section of `docs/playtest-checklist.md`
  (a subject who has not played it), and write it up in `docs/playtests/`.
- File its findings as `playtest-fixes` entries; fix the small ones in that PR.

Blocked on the user: a human playtest needs a person. Done when the session is written up and every finding is fixed
or filed.
