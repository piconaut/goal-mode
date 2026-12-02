# The Shadow Week: a guided prologue (design)

Status: **designed; scoped into BACKLOG list `prologue`** (written 2026-11-25, rewritten the same day for the real-handover framing). It
supersedes PROGRESS.md proposal P2 ("full-day guided tutorial") and keeps P2's rules: steps are content data, nothing
is fixed automatically, every step accepts more than one valid fix, and the scripted events never leak into normal
runs. Nothing here is a task until it is scoped into BACKLOG.md entries (§13; now BACKLOG list `prologue`). The user's
decisions are in §14.

**Hard requirements (user, 2026-11-25):**
- The prologue is **optional**. It must not change goldens, bench hashes, bots or sweeps.
- It is its own scenario id, `midwest-prologue` (user permission 2026-11-25), on the **Midwest Mutual plant exactly as
  it is**: same CPC, LPARs, workloads and policy, with no new plant setup. The differences are game content only:
  - an empty deck and scheduled cards;
  - the script and the mentor;
  - the dates (the last week of the prior month);
  - one prologue-only WLM flaw;
  - a seeded month-to-date bill.

## 1. Summary

The week before Day 1 of a normal Midwest Mutual run, the player sits next to **Ruth Abernathy**, the capacity and
performance lead, for her last five days before she retires. It is the real production handover, in the last week of
the prior month: Monday the 26th to Friday the 30th, a month-end.

- **Each day introduces one area of the craft.** At fixed times something happens, the game **pauses**, and Ruth walks
  the player through it: where to look, what to pin, which change to make, how the root-cause analysis is filed and
  how it is scored.
- **There is no random deck.** On a single run the player can't tell the difference.
- **Help gets thinner as the week goes on.** Monday is a guided tour; Friday's incident is the player's own, with hints
  only when asked.
- **Ruth leaves one flaw for the player to find and fix:** a WLM resource group cap that someone put on the DDF class
  months ago and never took out. It isn't in the main game's starting state, so fixing it in the prologue is
  consistent with Day 1.
- **Temporary changes get taken back out.** Every other change the week calls for is a temporary one, and Ruth makes
  the player undo it when the problem has passed. That is the same lesson the leftover cap teaches.
- **The month closes on Friday night** and the player sees its software bill. The 1st–25th come from plausible
  seeded figures; the week they played decides whether the month's peak moves.

By Friday night the player has opened every tab, at least one view in every section of each, and has seen every
subsystem the game models at least once. Then Ruth hands over, and **Day 1 starts as it does today**: Monday the 3rd,
the same state, the same seed choice and difficulty picker. The day-1 corner tutorial (F1) is still there, and
nothing carries over that changes the balance.

Target length: about 70 minutes, in five chapters of 10–15 minutes. Each chapter can be resumed, replayed or
skipped.

## 2. Who it is for

Two players, and anyone between them (user, 2026-11-25):

- **The intern** with 1–2 years on the mainframe: knows TSO/ISPF, JCL, SDSF and what a CICS region is, has probably
  read an RMF report without knowing what to look for, has never owned a WLM policy or a capacity bill.
- **The engineer from other platforms** with no mainframe experience: knows queueing, CPU saturation, p95
  latency, dashboards and incident reviews from other software and platforms, but not service classes, PR/SM, R4HA or
  why a server address space's importance matters.

So the prologue never explains what a CPU or a percentile is, and never assumes the player knows what a velocity
goal, a logical CP, a resource group or an EDSA is. Each z/OS term is introduced once, in plain words, with a Codex
link, at the moment it first matters, and not before.

**What the player should be able to do at the end:**

1. Read the Ops Console and say which business service is hurting and since when.
2. Go from "service X is slow" to "class Y is waiting for resource Z on system W", in Monitor III or RMF.
3. Tell a full machine from work standing in the way of other work (CPU_CAPACITY vs CPU_PRIORITY), both from work
   held back by a cap, and all three from a subsystem limit (threads, storage, I/O, CF).
4. Make a change through the Change Desk, and know when it takes effect, what it costs (hours, trust, risk), that it
   can fail, and when to take it back out.
5. File an RCA with a mechanism, a trigger and pins that prove them, and understand the reply.
6. Know where the money goes: R4HA, the monthly bill, and which levers move it.
7. Know that every tool in Analytics exists, roughly what it does, and that Monday's run starts without most of them.

## 3. Framing

### 3.1 The mentor

Ruth has run performance and capacity at Midwest Mutual for three decades. She is dry, practical and a little
impatient with dashboards. She never does the work for you. She talks in short paragraphs, asks questions before
she gives answers, and admits uncertainty ("I've seen this be the CF twice and the network once"). Sample voice:

> "Don't touch anything today. Somebody always wants you to fix something on your first morning. Watch it run once,
> so you know what normal looks like."

> "Orange on the heat map means a class is missing its goal. It doesn't tell you why, and it doesn't tell you
> whether anybody outside this room has noticed. The SLA tickers tell you that."

> "That's your first RCA. You'll write a hundred of these. The scoring cares about two things: did you name what
> actually happened, and can you show it from the reports. Being right without proof is a guess."

> "Every temporary change is permanent unless somebody takes it out. That cap you found on Tuesday was somebody's
> temporary change."

### 3.2 A real handover

This is production, and Ruth says so: "I retire Friday. This week you sit next to me. Next Monday it's yours." The
game doesn't explain why things happen when they do; a bank's week is busy, and the player has no second run to
compare it with.

Four things make it hold together with Day 1:

- **The prologue-only flaw** (§3.4) is fixed during the week, so production on Monday doesn't have it. That is the
  Day 1 state as today.
- **Temporary fixes are undone in the script.** Each lesson whose fix is temporary (a cap during a cooling fault, a
  routing change during a CICS leak) has a follow-up beat when the problem is over: Ruth asks the player to put it
  back, and the step checks that they did (§5, §6.4).
- **Anything else is backed out at handover.** If the player made a change the script didn't ask for and it is still
  in on Friday night, Ruth's handover note lists it by name: "These are still in from this week. They're under my
  name and I won't be here to own them, so operations are backing them out tonight. If they were right, take them to
  the board on Monday under yours." The list is computed from the run's state against the Day 1 state (§11.2), so it
  is always accurate.
- **Story's starting fixes.** On Story, Day 1 starts with F7, F8 and F11 already fixed, announced by the previous
  team's inbox message (`content/game-midwest.ts` `startingFixes`; SPEC §11.2). The difficulty is picked after the
  prologue, so Ruth's text has to hold either way:
  - she never claims F7, F8 or F11 is left undone. Her M6 line about the RMF interval is "I've asked for that to go
    to 15", and her handover's "never got round to" list draws only on flaws no difficulty fixes at the start (F6,
    F9);
  - on Story, the previous team's message then reads as Ruth's team finishing her asks over the weekend. On Normal
    and Hard it doesn't arrive, and nothing Ruth said promised it would.

  Day 1's content doesn't change.
- **Trust, Insight, hours, fatigue and draft picks** reset to their Day 1 values without comment (user, 2026-11-25:
  the player won't notice or care). Tools are the one reset with a story, because the player bought them: they ran on
  Ruth's cost centre, which closes with the month (§8.2).

Nothing has to be relearned on Monday: every name on screen (PLEXP1, PROD1, PROD2, DEVT, SYSP, CF01, CF02) is the
main game's, and the only visible difference during the week is the date and a "Shadow week" badge in the top bar.

### 3.3 The calendar

Under the sim's 30-day months, Day 1 of every run is Monday the 3rd (`src/sim/core/clock.ts`). The shadow week is the
Monday to Friday before it:

| Played day | Date | Calendar effects (existing model) |
|---|---|---|
| Mon | 26th | ordinary weekday |
| Tue | 27th | ordinary weekday |
| Wed | 28th | ordinary weekday |
| Thu | 29th | month-end traffic multipliers and month-end batch volumes (`dayOfMonth ≥ 29`) |
| Fri | 30th | month-end; the month closes at midnight, so Friday's night writes the bill |
| (Sat 1st) | Friday's night only | Friday's played day runs to 06:00 on Saturday the 1st, so from 00:00 the payday multiplier and the weekend flag apply (`arrivals.ts`), including F5's ~01:40 abend; the rest of Saturday and Sunday the 2nd are not played |

The top bar shows the date ("Mon 26 · Shadow week") instead of "Day N". Day 1 follows, as today.

### 3.4 The flaw Ruth leaves for the player

**DDFLIMIT: a forgotten resource group on DDFPRD.** Last quarter, during a Db2 migration, someone capped the DDF
service class with a resource group "to stop DDF swamping the new member", and never removed it. DDFPRD holds the
MOBILE work. The cap is in the starting policy of the prologue only: the prologue's starting commands activate
BASEPOL plus this group (§11.1). BASEPOL, the policy the main game starts with, has no resource groups, so removing
DDFLIMIT during the week produces exactly the Day 1 policy.

| | |
|---|---|
| Mechanics | Existing resource group model (SPEC §5.5.6): the maximum is enforced and capped work sleeps. WLM capping adds to DLY in Monitor III DELAY and has a CAP delay field in WLMGL. |
| Harmless-ish on Monday | The maximum is tuned so Monday's normal mobile peak just fits: DDFPRD runs warm around 12:30 and 20:30, and no SLA breaks. Ruth notices the warm row on Monday and says "we'll look at that tomorrow". **(As built, PRO-04: the lunch row is 0.13 s and PI 0.6, 0.01 % of samples show CAP delay and the row is the same without the cap; see §11.9 — a cap that actually delays DDFPRD on Monday opens a Cards incident in the same hour.)** |
| Harmful on Tuesday | The forewarned `CAMPAIGN` card multiplies mobile traffic by 2.5. DDFPRD hits the maximum, MOBILE breaks its SLA, and PROD2 still has spare CPU. |
| Clues | Monitor III DELAY: DDFPRD's DLY exceeds its listed delay columns. SYSINFO or CPC: PROD2 has room. WLMGL: CAP delay on DDFPRD. Change Desk › WLM › Resource groups: DDFLIMIT and its member. |
| Fixes | Remove DDFPRD from the group or delete the group (the real fix, and the Day 1 state); raise the maximum (a stopgap, accepted, with Wednesday's briefing asking the player to finish the job); or ride it out and make the removal in Wednesday's briefing (a normal change, at 06:00 that day). |
| Trade-off | Without the cap, a runaway DDF query can take more CPU (which Friday shows). Ruth: "Caps are a fine tool. A cap nobody remembers isn't." |

It was chosen over the alternatives because:
- the player can check the cap directly in Workload Activity, and the machine visibly has room;
- its fix exercises the full WLM edit → install → activate path;
- it sets up Wednesday's contrast between a WLM cap and an LPAR cap;
- it doesn't spoil a main-game flaw. An MQ class problem would mirror F1 too closely; a new app landing in SYSOTHER
  overlaps the booking go-live card. The cap's story doesn't mention ad-hoc queries; F3 is shown on Friday (the
  runaway) but not named, as with the other main-game flaws (§14 decision 2).

## 4. Structure at a glance

| Chapter | Theme | Scripted event (card) | Help level | New tabs and overlays | Subsystems met |
|---|---|---|---|---|---|
| **Mon 26** "Look before you touch" | Reading the console; goals and PI; the report card; the first RMF report | none (a normal day; DDFPRD runs warm) | tour | Briefing, Ops Console, Codex, Inbox, report card, RMF Reports | WLM (service classes, PI), batch window |
| **Tue 27** "Who's waiting, and for what" | Monitor III, delays, pins, resource groups, the change board, RCA #1 | marketing campaign on mobile (`CAMPAIGN`, forewarned Monday) running into DDFLIMIT | guided | Analytics, Monitor III, Evidence board, Change Desk › WLM, review › RCA, draft | WLM resource groups, DDF, Db2, z/OS dispatcher |
| **Wed 28** "The box" | PR/SM, weights and polarity, capacity vs priority, LPAR capping, R4HA, the bill; a failed change; undoing a temporary fix | cooling fault (`POWER_CAP`) | assisted | Partition Data, Monitor III CPC, Change Desk › LPARs & hardware, Finance, Requests results | PR/SM, HiperDispatch, CPC capacity, zIIP pool, MLC |
| **Thu 29** "Inside the subsystems" | SMF detail, thread and storage limits, Ask around, what "normal" looks like for CF and DASD | CICS short on storage on PROD2 (`CICS_SOS`) | prompted | SMF analytics (CICS 110, Db2 101/statistics), CF and DASD Activity, Change Desk › Systems, CF & I/O, Inbox › Ask around | CICS, Db2, MQ, CF, DASD |
| **Fri 30** "Nights and the long game" | A solo RCA, emergency vs planned, batch and the critical path, planning tools, the month's bill, handover | runaway ad-hoc query (`RUNAWAY`) by day; a critical job abend (`JOB_ABEND`) at month-end night | solo | Change Desk › Batch & operations, › Projects, Analytics tier 3–4, SMF 30 batch, Finance › Bills | Batch/JES2, initiators, TSO, automation |

Each review from Tuesday through Friday has one RCA lesson. A card can affect several services in one cause group.
The reference week also has month-end CPU pressure on PROD2 on Thursday and Friday, a Thursday-night batch miss
under heavier volume, and a separate Friday-night batch miss after the scripted abend. Ruth names these cases so
the player can choose which incident to investigate.

### 4.1 Pacing

- Between beats the day runs at 8× by default, and a **Skip to next beat** button jumps there (a stop tick, §11.3).
  A day at 8× is about 75 seconds of wall time, so time is spent in the lessons, not waiting.
- A beat pauses the clock. While paused, the whole UI works: the player can wander anywhere, and Ruth waits.
- About 3–6 beats a day, each 1–6 steps. A step is one instruction and one thing to do.
- Every chapter starts at 06:00 with the briefing and ends with that day's review, so the chapter boundary is the
  game's own day boundary.

### 4.2 Help levels

| Level | Used on | Ruth's role |
|---|---|---|
| **Tour** | Mon | Points at each thing, explains it, asks the player to click it. No decisions. |
| **Guided** | Tue | Says exactly where to look and what to do, and why, and accepts alternatives the player finds. |
| **Assisted** | Wed | Names the report and asks the question ("is the box full, or is someone in the way?"); the player picks the rows and the fix. |
| **Prompted** | Thu | Asks the question only; points at a report only on request. |
| **Solo** | Fri (day) | Says "your incident", then waits. The hint ladder (§6.3) is there if the player asks. |

## 5. The script, day by day

Times are sim time. "Beat" = the game pauses and Ruth speaks. "Step" = one instruction with a success condition
(§6.2). The fixes listed are those the step accepts; Ruth suggests the first one and comments on the trade-off of
whichever the player picks. Beats marked **(undo)** are the follow-ups that take a temporary fix back out.

### 5.1 Mon 26: "Look before you touch"

Goal: the player can read the console and one RMF report, and knows the day's rhythm (briefing → live day → review).
The Change Desk can't submit today ("Monday we watch"); every other tab is open.

**Beat M1, 06:00, briefing.** Ruth introduces herself and the week. Steps:
1. The briefing:
   - inbox messages;
   - stakeholder moods: the trust facets (Retail, Cards, Digital, Finance, Regulator) and why each cares about
     different things;
   - engineer-hours: 8 a day ("the team's time is the budget you'll run out of first");
   - the calendar: "Thursday and Friday are month-end. Friday night the month closes."
2. The forewarning for Tuesday's `CAMPAIGN` card, from Digital ("marketing is pushing a mobile promo"). Ruth:
   "Remember that one." (So the player learns that the inbox predicts things.)
3. Start the day.

**Beat M2, 06:10, the Ops Console tour.** Steps, one element each, spotlighted:
1. Clock and speed controls: pause, ½×–8×, Skip to next beat; Space pauses.
2. LPAR busy strips: four images on one machine, CP and zIIP; "this is how busy each system is, not whether anyone's
   happy".
3. SLA tickers: one per business service, mapped to a stakeholder. "These are what the bank sees."
4. The PI heat map: rows are service class periods; a PI below 1 means the class meets its goal, above 1 means it
   misses. Click a row's label to open the Codex entry for **performance index** (step done when the Codex entry is
   opened). Ruth: "The Codex has every term you'll meet. Use it."
5. The operations log and the incidents panel (empty for now).

**Beat M3, 10:45, the morning peak.** Retail banking and tellers peak around 10:30. Steps:
1. "Something on the heat map is warmer than it was at seven." Click a cell with a PI reading in the console or
   run `heatmap` in the CLI. Both show the sysplex PI by service-class period.
2. "Is anyone outside this room unhappy?" The player checks the SLA tickers: all green. Lesson: **a class missing its
   goal is not yet an incident; an SLA breach is.**

**Beat M4, 12:40, the lunchtime mobile peak.** DDFPRD runs warm against DDFLIMIT. One step: Ruth points at the row.
"That one's been warm at lunch for months. Nobody's complained, so nobody's looked. We'll look tomorrow." (The flaw's
day-one symptom, planted per SPEC §13.3.)

**Beat M5, 18:00, the batch window.** Steps:
1. The batch window panel: the critical path, the 06:00 deadline, the projected finish. "This is what gets you
   phoned at three in the morning."
2. Which business owns it (the Regulator, and Retail on a miss). Then let the night run.

**Beat M6, review.** Steps:
1. The report card: each service's attainment, the trust deltas, the MLC tracker. No incidents today, so no RCA: "a
   quiet day is the best kind".
2. RMF Reports › Workload Activity. "Postprocessor reports only cover intervals that have ended. That's why you
   read them in the evening, until you have something better." Open it.
3. WLMGL detail: find ONLHI period 1; read its goal, its actual, its PI and its using and delay samples. Spotlighted
   field by field. Step done when the player has opened WLMGL and selected the 10:30 interval.
4. The interval selector: the reports are at 30 minutes ("I've asked for that to go to 15. We'll see if it happens
   before I leave."). This is flaw F11. Ruth does not fix it, and her line holds either way on Day 1: on Story the
   previous team's message says it was done (§3.2), otherwise it wasn't.
5. Insight: the top bar counter went up when the reports were opened. "Reading pays. You'll spend it tomorrow."

### 5.2 Tue 27: "Who's waiting, and for what"

Goal: the player can find a delay in Monitor III, pin evidence, make a WLM change through the change board, and file
a first RCA, with every field explained.

**Beat T1, 06:00, briefing.**
1. Analytics tab: the tool tree, Insight, and the price of measurement ("monitors burn CPU too"). Ruth: "My cost
   centre has a little left this month. You pick what we turn on." Turn on **RMF Monitor III** with Insight. Step
   done when the tool is owned.
2. Engineer-hours check: about 8 today; Ruth estimates the day's work at 3–4 hours.

**Beat T2, 08:30, the Monitor III tour.** Quiet morning, so the views show normal. Steps:
1. SYSSUM: goals vs actuals, live.
2. SYSINFO: the LPAR view and the z/OS view of CPU.
3. DELAY: using, delayed, unknown. "Unknown is mostly time inside Db2, CICS, the CF. RMF can't see it. That's normal
   when the PI is fine."
4. BREF/FREF: step back one interval and forward again. "Monitor III keeps history. You can look at what happened
   ten minutes ago, which is usually when it started."

**Beat T3, ~11:40, the campaign hits the cap.** The scripted `CAMPAIGN` card started at 11:00. Mobile traffic goes up 2.5 times;
DDFPRD hits DDFLIMIT's maximum; MOBILE's response time grows, its SLA ticker turns, and an incident opens. Steps:
1. Console: the incident panel names MOBILE. "Who's hurting? Since when?"
2. Monitor III SYSSUM: DDFPRD period 1 is red.
3. SYSINFO for PROD2: the machine has room. "So the work is slow and the machine isn't full. Something is holding it
   back."
4. DELAY for DDFPRD period 1 on PROD2: PRC leads and Primary Reason names CICSAOR2 on the reference route. DLY also
   exceeds the sum of the listed delay columns because it includes capping. The player checks the resource group
   and looks for CAP delay in Workload Activity. See [z/OS 3.1 RMF Report Analysis SC34-2665-60 PDF pp.109–110
   (printed 69–70)](https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/erbb500_v3r1.pdf#page=109) and
   [PDF p.540 (printed 500)](https://www.ibm.com/docs/en/SSLTBW_3.1.0/pdf/erbb500_v3r1.pdf#page=540).
5. Change Desk › WLM › Resource groups: DDFLIMIT, its maximum, and DDFPRD as its member. Ruth tells the story of the
   migration cap. "Every temporary change is permanent unless somebody takes it out."
6. In Workload Activity, pin CAP delay and CP ms/txn on PROD2 DDFPRD period 1, 11:00–11:30. The CAP pin proves
   the mechanism. The CP ms/txn pin carries ended/s as well, so it shows a surge at the same CPU cost. The Evidence
   board shows both pins.

**Beat T4, right after T3, the change.** Still paused.
1. While in the WLM section: **classification rules** decide which class work lands in. The **test bench**: "where
   does a TELLER transaction go?" Run the CICS test bench with transaction name `TL10`, or use `bench CICS TN=TL10`.
   The result includes the service class and the rule path from the editor's policy.
2. The fix. Remove DDFPRD from DDFLIMIT, or delete the group (both the real fix); or raise the maximum (a stopgap).
   All accepted. Ruth: "Raising it gets you through lunch. Taking it out is the fix."
3. **When it happens, and what it costs.** Ruth explains the two ways in:
   - install and activate now, an **emergency change**: it costs trust (×1 while an incident is active, ×3
     otherwise) and carries a small failure risk;
   - ride it out and make the change in tomorrow's briefing, a **normal change** that applies at 06:00 Wednesday, at
     no trust cost. During the live day every change without a lead time is an emergency change
     (`src/game/catalog.ts`); planned changes are made only in the briefing.

   Both are accepted. "In my day, we rode it out and took it to the board. You decide."
4. Either Validate → Install → Activate now, or **Ride it out** (a `TUTOR_ACK` choice). Step done when an emergency
   change is applied whose installed policy leaves DDFPRD uncapped, or raises DDFLIMIT's maximum above the campaign's
   demand (predicate `ddfCapRelieved`), or when the player chose to ride it out. In that case W1 carries the change.

**Beat T5, ~13:00 (or when the campaign ends).**
- If the change went in live: Ruth has the player check the PI heat map and confirm that the listed delay columns
  now account for DLY in DDFPRD's DELAY row.
- If the player rode it out: the campaign ends on its own around 13:00. "Tomorrow morning you make the change in the
  briefing, and the morning after you check it worked. Always check."

**Beat T6, review: RCA #1, fully guided.** This is the scoring lesson. Steps:
1. Open the 11:00 CARDAUTH group, which lists MOBILE under the same cause. One filing covers the campaign group.
   Cards, Retail Banking, Teller and Payments show DEPENDENCY because they waited on downstream Db2 work.
   MOBILE's own CAPPING verdict is the one this lesson follows.
2. **Mechanism**: the resource × the way it failed. Ruth gives it and says why. **Trigger**: what started it. Ruth
   gives it and says why.
   - The expected answers are whatever the truth engine produces for the scripted incident (§11.5). The likely
     answer is CAPPING (a period of the hurt work showed CAP delay), with the campaign or the policy as the trigger.
   - Ruth's dialogue is written against that truth and its full accepted set. When the player picks an accepted
     alternative, Ruth says "that's also defensible, because …", using the accepted-answer reason line.
3. **Evidence**: attach the two DDFPRD pins. CAP delay shows both the symptom and the cap that caused it. The CP
   ms/txn pin shows rising ended/s at a steady CPU cost, proving the trigger.
   - Each recipe checks two predicates. One pin can meet both, as the two pins here demonstrate.
   - a complete recipe for the mechanism earns full evidence points, and half a recipe earns a little;
   - a complete recipe for the trigger as well makes the evidence **strong** (+5 Insight).
4. **Remediation**: link the resource group change.
5. File it. Ruth walks the reply line by line:
   - "accepted" vs "not accepted" for the answer;
   - "proven" vs "your pins did not prove it" for the evidence;
   - each pin counted, or the reason it didn't count.

   Then the scoring summary:
   - 3 points for an accepted mechanism, 2 for an accepted trigger, evidence on top;
   - a correct RCA earns trust and Insight; a wrong one costs a little trust; skipping costs nothing but the reward;
   - one RCA covers every incident with the same cause.
6. The **draft**: pick one of three opportunities. Ruth: "Every evening you get to choose one." The *A mentor* perk is
   left out of prologue drafts (Ruth is the mentor).

### 5.3 Wed 28: "The box"

Goal: the player understands that four systems share one machine, how PR/SM divides it, how to tell a full machine
from work in the way, what LPAR capping does and how it differs from Tuesday's WLM cap, what sets the bill, that a
change can fail, and that a temporary fix comes back out.

**Beat W1, 06:00, briefing.**
1. If the player made Tuesday's change live: "Did yesterday's change work?" The Requests results, and the policy now
   active.
2. If the player rode it out: make the change now, in the briefing. It is a normal change that applies at 06:00
   today, at no trust cost. Step done when the planned change satisfies `ddfCapRelieved`.
3. **(undo)** If the player raised DDFLIMIT's maximum instead of removing it: "You raised it. Now take it out
   properly." Step done when a planned change leaves DDFPRD in no resource group (it applies at 06:00 today).
4. Turn on **Partition Data** (Insight from Monday and Tuesday).

**Beat W2, 07:00, the machine.** A quiet hour. Steps:
1. Partition Data: one CPC, 8 shared CPs, four images, their weights, logical CPs and share. Ruth explains
   **weight → entitlement** in one paragraph with PROD1's numbers.
2. Change Desk › LPARs & hardware › HMC: the live **HiperDispatch polarity preview** (VH/VM/VL). Change a weight in
   the draft and watch the polarity change, then discard the draft. "Vertical highs are engines that are really yours.
   Lows are borrowed." Step done when the preview has shown a change. (F9 and F10 are visible here; Ruth doesn't
   name them.) Headlessly, stage the DEVT CP weight edit with `plan` to show the before/after preview and record
   the step, then use `plan discard`.
3. Monitor III CPC: logical and physical utilisation per partition, PR/SM delay.
4. The zIIP pool: one line in Partition Data and PROCU's IIP column. "Java and DDF can run on zIIPs, which are cheaper.
   When zIIP work runs on a CP, PROCU shows it." (Introduces the idea; F7 stays undiscovered.)

**Beat W3, 08:00, the money.** Steps:
1. Finance tab: the monthly opex budget, the bill to date (seeded for the 1st–25th, §8.4), the R4HA chart, product MSU
   by hour. "Software is billed on the peak four-hour rolling average of the month, not the average. One bad
   afternoon sets the bill. Look where this month's peak is." (The seeded peak, with its date.)
2. Console's R4HA gauge against the month's peak. "Tuesday's campaign got close."
3. DEVT is uncapped, so its busy hours add to the peak. Ruth: "Dev is everyone's favourite thing to cap. It's also
   the developers' whole day."

**Beat W4, 12:28, the cooling fault.** The scripted `POWER_CAP` card lowers the CPC by one capacity setting from
12:27 to 12:31. The fault spans the 12:30 report boundary and leaves time for work to recover before the hour closes.
Retail Banking, Cards, Mobile and Payments all miss their SLA on the reference route, with worst-hour attainment
between 18% and 90%. Retail Banking leads the group's CPU_CAPACITY / HARDWARE_FAULT RCA. Other choices can change
the primary mechanisms. Keeping Tuesday's cap, for example, leaves the Mobile case primarily CAPPING and still
accepts CPU_CAPACITY. Steps (assisted: Ruth names the report and asks):
1. "Same engines. What changed?" The player checks live Monitor III during the beat. The 12:30 Partition Data
   interval also captures the capacity adjustment.
2. "Is the box full, or is someone in the way?" Ruth explains CPU_CAPACITY vs CPU_PRIORITY:
   - if the processor is saturated and nothing displaceable is running, it's capacity;
   - if a less important class is using CPU the hurt work could have had, it's priority.

   The player looks at CPC busy and at what's running at low importance. Ruth accepts either answer if the truth's
   accepted set does (a CPU verdict inside the §10 bands accepts both sides), and explains why the line is blurry.
   Then the contrast with Tuesday: "Yesterday the machine had room and WLM was told to hold DDF back. Today there
   isn't room."
3. Pick a response. Accepted:
   - lower DEVT's weight, or cap it (HMC: initial capping, or a defined capacity);
   - hold discretionary batch;
   - lower TSO's importance;
   - protect importance-1 work.

   Ruth notes that On/Off CoD is billed on a 24-hour basis and asks the player to weigh a day's charges against a
   brief fault.
4. **The change fails.** The first change the player submits in this beat fails on purpose (the scripted failure, §14
   decision 5): the Requests results say so, with the reason ("HMC: image profile update rejected; retry"), and
   the hours are spent. The reason is content on the beat (`TutorBeat.failReason`), so the refusal reads as a cause
   rather than the scripted risk; Ruth: "Happens. Read why, then submit it again." Step done when a resubmitted
   change has succeeded. If the player's response needs no change (riding it out), the failure moves to Thursday's
   first change.

**Beat W5, 12:50, the chiller is fixed (undo).** Capacity is back. Ruth: "Take your cap off.
Remember Tuesday." Step done when every LPAR profile and the WLM policy are back to their start-of-day values for the
parts the player changed in W4 (DEVT weight, caps, TSO importance, held batch released). Two ways, both accepted:
undo it now, which is an emergency change with no incident open (trust ×3; Ruth says so), or leave it overnight and
undo it in Thursday's briefing (a normal change at 06:00), in which case H1 carries the step. A player who leaves it
in past Thursday's briefing gets the handover back-out line (§3.2) and Ruth's "you'll be the next person's
DDFLIMIT".

**Beat W6, review: RCA #2, assisted.** Ruth asks the questions, the player answers:
1. Open the noon RBANK group. The player picks the resource and the trigger.
2. The player uses Monitor III CPC's Go to D3 12:30 and pins Capacity adjusted for both claims. The CLI can pin
   the same metric from Wednesday's 12:00–12:30 Postprocessor interval. On PROD1 DDFPRD period 2 in that
   Workload Activity interval, CPU delay shows the impact of the mechanism and CP ms/txn shows a steady CPU
   cost for the trigger proof.
3. File. If the answer is not accepted, Ruth explains with the reply's own lines and offers **one refile** (a
   prologue-only rule, §14 decision 6), so the player sees a correct reply too.
4. Ruth points at the trust reward for the group, which includes extra credit for each affected service.

### 5.4 Thu 29: "Inside the subsystems" (month-end begins)

Goal: the player knows that RMF shows CPU and delays by class, but the reason inside a subsystem is in the
subsystem's own records; meets each subsystem's view once; learns that a pin has to be about the hurt work.

**Beat H1, 06:00, briefing.**
0. **(undo, carried)** If Wednesday's cooling-fault change is still in, undo it now, a normal change at 06:00 today
   (W5).
1. "Month-end starts today. More traffic, a heavier night."
2. Inbox › **Ask around**: Ruth suggests asking the CICS team whether anything changed recently. It costs a little
   time; the answer arrives later in office hours as one fragment. (Scripted: the reply, around 09:30, mentions a new
   release on PROD2 "using more storage in test".)
3. Turn on **CICS monitoring (SMF 110)** and **CF/DASD reports**. If the player is short of Insight, Ruth turns them
   on anyway ("I'll find the money"). Note their CPU overhead.

**Beat H2, ~10:40, CICS short on storage.** The scripted `CICS_SOS` card starts at 10:00 on the PROD2 AORs. Retail
service slows on PROD2 only. **(As built, PRO-05: the card's SLA breach appears at 11:00, so the beat opens at 11:05;
and the services affected depend on the route. The current reference filing covers Retail Banking and Payments.)** Steps (prompted: Ruth asks, points only on request):
1. Ruth asks the player to check a red ticker before filing. Cards and Mobile can see month-end CPU pressure on
   PROD2. For the Retail Banking and Payments case, look for CICS work queued for a task slot on PROD2 in Monitor
   III SYSWKM or WFEX.
2. SMF › CICS monitoring (110): MXT wait is up on PROD2 and CPU and QR wait are near normal for the affected CICS
   work. The player uses the transaction rows here and returns to the region SOS-time evidence in H5.
3. Ruth explains in two sentences: a region has a storage limit; when tasks no longer fit, CICS stops starting new
   ones, so they queue for a slot even though MXT would allow more.
4. Fixes, all accepted:
   - recycle the PROD2 AORs: an operations fix, immediate, costs Retail trust, and nothing to undo;
   - raise EDSALIM (Change Desk › Systems › CICS);
   - lower MXT to what storage holds;
   - route CICS work to PROD1 (Routing).

   Ruth prefers the recycle "because it leaves nothing behind". She warns before the player raises MXT: "more slots
   doesn't help when it's storage that's short." If the player raises it anyway, that is allowed, and the day shows it
   doesn't help.

**Beat H3, ~14:10, the CICS team ships a fix (undo).** The card ends: the CICS team has fixed the leak. If the player
raised EDSALIM, changed MXT or moved routing, Ruth asks for it back: "Storage is a budget other regions share, and
routing that nobody remembers is how PROD1 ends up doing PROD2's job for a year." Step done when the CICS settings
and routing are back to their start-of-day values: now, as an emergency change with no incident open (trust ×3), or
in Friday's briefing as a normal change, in which case F1 carries the step. Nothing to do after a recycle.

**Beat H4, ~14:40, the subsystem tour.** Ruth lends the three tour tools on her cost centre as the beat opens.
Players who already have a licence keep it, and short Insight never blocks a report. The Db2 loan and its usual
measurement overhead end when Thursday's live day closes.
1. Db2 accounting (`DB2_ACCT`) opens SMF 101 for elapsed time, CPU and class 3 suspensions, and Db2 statistics
   for the count of DBAT requests that waited. In the CLI, use `smf DB2` and `smf DB2_STATS`.
2. Change Desk › Systems › MQ shows the Payments queue depth and its limit with the basic tools. The CLI's
   `status` shows the PAYMQ service level.
3. The CF Activity and DASD reports tool (`CF_DASD`) opens RMF CF Activity. Compare synchronous service times
   on CF01 and CF02. In the CLI, use `report CF`.
4. The same tool opens RMF DASD Activity for response, IOSQ and DISC per LCU. HyperPAV aliases are in Change Desk
   › Systems › DASD. In the CLI, use `report DASD`.
5. CPU Measurement Facility counters (`SMF113`) open the SMF 113 view. Compare L1 cache miss percentages by
   image and discuss cache locality. In the CLI, use `smf SMF113`.

**Beat H5, review: RCA #3, prompted.** Ruth points to the 11:00 RBANK incident on PROD2, the CICS group that also
includes Payments. She calls out the Cards and Mobile CPU cases and the overnight batch miss as separate follow-up.
Before filing, the player compares LCU 10's response time before the leak and later that day. The planted DASD
reading goes on the board. Its response time stays near normal, so the player leaves it off the filing. Ruth prompts
the player to diagnose the delay and supplies the exact readings in optional hints.

The reference files the primary THREAD_LIMIT / APPLICATION_ERROR diagnosis for the group covering Retail Banking
and Payments. All four attachments come from Thursday's 11:00–12:00 CICS interval. CICSAOR2 SOS time supports
both halves. QR wait below 5 ms per transaction on each service completes the game's slot-limit recipe, and
Retail Banking's near-normal CPU per transaction completes the application-error recipe. The reply debriefs
the two halves.

### 5.5 Fri 30: "Nights and the long game" (month-end)

Goal: the player handles an incident alone; meets batch, initiators and the night; sees the planning tools and the
month's bill; is handed over.

**Beat F1, 06:00, briefing.**
0. **(undo, carried)** If Thursday's CICS or routing change is still in, undo it now, a normal change at 06:00 today
   (H3).
1. Ruth's licences: Capacity planner, What-if, Alerts, Automation and AIOps are on for today, on her cost centre.
   "Have a look. They go when the month closes."
2. **What-if**: Ruth asks: "If we hadn't taken that cap out on Tuesday, what would today look like?" The player forks
   today with any basket and compares SLA hours, batch end, R4HA peak and the MLC estimate. One engineer-hour.
3. **Capacity planner**: the R4HA forecast with its widening bands. "This is the conversation you'll have with Finance
   in a few weeks."
4. Change Desk › Projects: multi-day improvements (threadsafe CICS, zIIP-enable Java, SQL tuning). Ruth: "These pay
   off in weeks. You'll want one going by your second week." Booking one is optional; Ruth notes it would start on
   Monday under the player's name, and it isn't carried over (it falls under the handover back-out).
5. Alerts: Ruth's own rule, "page me if a critical job abends", is already defined. Fatigue from night pages.
   **(As built, PRO-06: the rules book starts empty, so the step presents the capability — "you can page yourself
   when a critical job abends" — rather than an existing rule.)**

**Beat F2, ~10:15, the runaway (solo).** The scripted `RUNAWAY` card starts at 09:30: one ad-hoc DDF query burns CPU
for hours. Its zIIP-eligible time runs on PROD2's general CPs, because PROD2 has no zIIP online (F7, shown but not
named): PROCU shows it as IIPCP. With DDFLIMIT gone, it can take more. Ruth points to the 09:00 Cards case and flags
the continuing month-end CPU pressure on PROD2. "This one's yours. I'm getting coffee."
- The hint ladder is available (§6.3).
- AIOps shows its top hypothesis on the incident card, with its confidence. Ruth: "It's right more often than it's
  wrong. That isn't the same as right."
- Accepted fixes:
  - cancel the thread: an operator command that costs hours and Digital trust but no change-board trust, and leaves
    nothing to undo;
  - a WLM change for the ad-hoc work. Ruth: "Good instinct. That's a policy change for the board, not for my last
    day." It is accepted, and it falls under the handover back-out.
- No step tells the player which. The beat completes when the incident closes or the player says they're done.

**Beat F3, Saturday review after the night.** RCA #4, solo, before F6 and F7. Ruth points to the 09:00 CARDAUTH
incident on PROD2 investigated that morning. Later Cards and Mobile CPU misses belong to separate month-end cases.
She leaves the diagnosis and evidence to the player. The post-filing debrief works through Friday's 09:30–10:00
Workload Activity interval on PROD2. STCHI period 1 CPU delay shows the wait and DDFPRD period 2 APPL shows
competing work for the mechanism. APPL above normal and the same DDFPRD row's steady ended/s show the runaway
trigger.

**Beat F4, 18:00, the month-end night.** Steps:
1. Ruth acknowledges that last night's batch may have missed 06:00 under month-end volume. In SMF 30 batch,
   compare initiator queue time with elapsed time on that night's critical path. Tonight's longer chain leaves
   less slack.
2. Change Desk › Batch & operations: review Routing and batch initiators, then select **Checked initiators**.
   Headlessly, `batch-end` includes the job classes and per-system initiator counts.
3. TSO and the team's own goal: "If TSO gets slow, everything we do takes longer." (PT-50.)

**Beat F5, ~01:40, the abend.** The scripted `JOB_ABEND` card: a critical job abends. Ruth's alert pages; the pause is
the page. **(As built, PRO-06: the card starts at 01:40 and the beat opens at 01:50, so the page and the abended job
exist when the player reads them.)** Steps:
1. The console Batch window shows the abended job, the projected critical end, and the slack relative to the
   deadline. Select **Checked batch window** or run `batch-end` again for the current projection.
2. Operations › restart the job. Ruth: "Find out why it abended before it abends again. Tonight, just restart it."
3. Let the night run.
   - If the critical path still misses 06:00 after restart, follow up on the resulting BATCH incident and the
     abend separately from the online RCA lesson.
4. Automation: Ruth shows the rule "if job X abends, restart once" and its cost: it can misfire. **(As built, PRO-06:
   the rules book starts empty, so the step presents what a rule can do; the player is not made to define one.)**

**Beat F6, the month closes.** In the final review (Saturday 06:00, after the month closed at midnight):
1. Finance › Bills: expand the closed month's bill or run `scrt`. The SCRT-style report shows each product's peak
   R4HA, peak hour and charges, and the total.
2. Ruth reads it with the player, from the bill's own data:
   - if the week set the peak: "Tuesday's campaign set this month's bill. Ninety minutes of lunch."
   - if the seeded peak held: "The 12th still holds the peak. Your week didn't move it. That's a good week."
3. "Next month's bill starts Monday. It's yours."

**Beat F7, the handover.**
1. A week report card: the week's score, the RCAs, the changes made and undone.
2. Ruth's **handover note** in the inbox:
   - what she learned, and three habits: look before you touch; check every change the next morning; take your
     temporary changes back out;
   - the **back-out list**: any change still in that isn't in the Day 1 state, by name (§3.2, §11.2), or "Nothing
     left in. Good." when there is none;
   - a short, deliberately vague list of "things I never got round to" ("the reporting granularity is poor": F6;
     "development has more processors than it needs": F9), clearer on Story. It never names F7, F8 or F11, which
     Story fixes at the start (§3.2). Ruth separately gives the last observed CF02 synchronous service time and
     asks the player to compare it with CF01 when they take over.
3. The Codex gains **Ruth's notebook**: one page per lesson, in her voice, linking the Codex entries it used. It
   persists across runs.
4. The unlocks (§8.3) are announced: Ruth's terminal theme and Ruth's pager sound.
5. "Production's yours on Monday." The new-run screen opens on Midwest Mutual with the difficulty picker
   (recommending Story for a first run). Day 1, Monday the 3rd, starts exactly as it does today, day-1 corner tutorial
   included.

## 6. Interaction model

### 6.1 The mentor panel and the spotlight

- A **mentor panel** docks at the bottom right (bottom sheet at phone width): Ruth's portrait, the current step's
  text, the step counter ("Beat T3 · 2/6"), and buttons: **Hint**, **Next** (for read-only steps) and **Skip step**.
- The **spotlight** dims the page and outlines the target: a tab, a section header, a report row, a field, a button.
  - Targets are named anchors (`data-tour="console.pi-heatmap"`, `reports.wlmgl.row:ONLHI#1`), so the content says what
    to point at and the UI finds it.
  - The spotlight opens the tab and expands the section first, scrolls the target into view and moves keyboard focus
    to it.
- The spotlight is advisory: the player can click anywhere. Ruth's panel never blocks the page.
- The panel can be minimised; it reappears at the next beat.

### 6.2 Steps

A step is data: `{ id, say, target?, done, hints[], accepts?, onAlt?, precondition? }`.

- **`done`** is a predicate. Two kinds:
  - *Game-state* predicates over `RunState` (a tool owned, a change planned whose policy satisfies `ddfCapRelieved`,
    a profile back to its start-of-day value, a pin of a given metric and relation in the window, an RCA filed).
    Pure functions in the game layer, tested headlessly.
  - *Navigation* predicates (a tab opened, a Codex entry opened, a report interval selected, the test bench run).
    The UI reports them with a no-op game command, `TUTOR_NOTE { kind, ref }`, which the game layer records on the
    run's tutorial state and the sim never sees (the same pattern as `reportsOpenedToday`). So navigation shows up in
    the run file, and headless play can drive the whole prologue.
- A step is **done however the player gets there**. If they pin the right row before Ruth asks, the step completes
  as soon as it starts, with a short "you're ahead of me".
- **`accepts`** lists the alternatives (any period with PI > 0.9; remove, delete or raise the cap; any of four CICS
  fixes), and **`onAlt`** gives Ruth's comment per alternative. A different valid fix is acknowledged with its
  trade-off, never corrected.
- An **(undo)** step's precondition is "the player changed something the lesson's undo covers". With nothing to undo,
  the beat is skipped with a line ("Nothing to put back. That's the nice thing about a recycle.").
- A step whose precondition no longer holds (the player already did it in a way the script didn't expect) is
  skipped with a line: "Already done. Good."

### 6.3 The hint ladder

Three rungs, each one click on **Hint**, in the voice of the morning hints (SPEC §11.2):

1. **Nudge**: the question. "The machine has room. So what's stopping DDF?"
2. **Pointer**: the place. Spotlights the tab or report.
3. **Show me**: the exact row, field or button. For a change, fills the Change Desk **draft** (never submits it).

On the solo day, hints cost nothing but are counted in the week report card ("solved with 1 hint").
Ruth never makes a change, files an RCA or picks a draft for the player.

### 6.4 Off-script play and temporary changes

The player may make any change at any time after Monday. Rules:

- A change that would defuse a later lesson (capping DEVT on Tuesday before Wednesday's cooling fault) is allowed;
  the later lesson's steps are written to still work ("you already capped dev, so look at what's left").
- Every change the script asks for is one of three kinds:
  - the prologue flaw's fix, which matches Day 1;
  - a fix that leaves nothing behind (an operator command, a recycle, a restart);
  - a temporary change with an (undo) beat when its problem ends.
- Anything else still in on Friday night appears in the handover back-out list (§3.2).
- **Timing follows the change model as it is:** during the live day a change without a lead time is an emergency
  change; a normal change is made in the briefing and applies at that day's 06:00. Every step that asks for a change
  accepts both routes, and a step left for the briefing is carried into the next day's first beat.
- A change that breaks the system badly (an absurd policy) triggers Ruth's "want me to put it back?" offer, which
  reverts to the start-of-day state of the chapter (a reload, not an undo of the sim; §11.4).
- Changes are never blocked by the script, except on Monday, when the Change Desk's submit buttons say "Monday we
  watch" (the draft still works, so the player can explore the forms).

### 6.5 Leaving, skipping, replaying

- First launch offers **Shadow week with Ruth (recommended, ~70 min)** or **Go straight to Day 1**. Both are on the
  new-run screen from then on.
- **Skip chapter** at any beat jumps to the next chapter's 06:00. **Leave the prologue** goes to the new-run screen.
- After finishing (or skipping) once, a chapter list allows replaying any chapter from its 06:00.
- Chapter start states are produced by replaying a reference command log (§11.6), not stored save blobs, so they
  stay correct as the sim changes.

## 7. Teaching root-cause analysis

The RCA is where diagnosis is scored, so it gets four passes with less help each time:

| RCA | Incident | What Ruth does | What it teaches |
|---|---|---|---|
| #1 Tue | MOBILE during the campaign, held by DDFLIMIT | Gives each answer and why; walks the reply | The form; mechanism vs trigger; pins; proof recipes (CAP delay and rising volume at steady CPU cost); points; accepted alternatives |
| #2 Wed | CPU incident during the cooling fault | Asks the question per field; one refile | Capacity vs priority; that the accepted set can hold both; trust per incident in a group |
| #3 Thu | Retail and Payments on PROD2 during CICS SOS | Checks the DASD lead before filing and offers optional CICS hints | Pin relevance, slot-limit proof across both services, and steady CPU cost |
| #4 Fri | The runaway query | Gives the worked evidence after the solo filing | Distinguishing competing CPU use from increased volume |
| (#5 Fri night) | Batch miss, if it happens | Optional; shows SMF 30 pins | Batch incidents exist and have their own evidence |

Two scoring rules are explained explicitly, because players otherwise discover them by surprise:
- **one RCA per root cause:** incidents of the same card group together;
- **a pin outside its relation scores nothing:** another class's CPU delay is not evidence about this class; only its
  APPL share is.

The prologue's RCAs are scored by the real engine: the same truth, accepted sets, proof recipes and reply wording as
any run.

## 8. Economy in the prologue

### 8.1 Resources

| Resource | In the prologue |
|---|---|
| Engineer-hours | 8 a day, the usual costs. Each day's script is budgeted to leave at least 2 hours spare (§11.5 tests it). |
| Trust and facets | Move as usual. The run can't be lost (a silent floor). Reset to the Day 1 values without comment. |
| Insight | Earned as usual (reports read, RCAs) and spent on tools Tuesday–Thursday. Reset on Day 1. |
| Opex, capex, MLC | Real figures; the month's bill closes Friday night (§8.4). No loss condition applies. |
| Fatigue | Real, so Friday's night page shows it. Reset on Day 1. |
| Draft picks | Real effects for the rest of the week. Reset on Day 1. |
| Change failure risk | Zero, except the one scripted failure on Wednesday (§5.3 W4). |

### 8.2 Tools: Ruth's cost centre

During the week, the tools run on Ruth's cost centre.
- On Tuesday to Thursday the player chooses what to turn on with Insight, which teaches the tool tree and its price.
- When a lesson needs a tool the player can't afford, Ruth turns it on anyway, using the draft's existing
  vendor-trial mechanism (`TOOL_TRIAL`) as a tool owned with an expiry.
- On Friday the tier 3–4 tools are on for the day.
- The cost centre closes with the month, so everything goes at the handover. On Monday the player starts with 15
  Insight and nothing bought, as today. Ruth's note: "Finance gave you enough for one tool to start. I'd spend it on
  Monitor III."

This keeps the fog-of-war spine of the main game intact.

### 8.3 What carries into the main game

Only things that don't change the balance (user, 2026-11-25):
- **50 career XP**, once, for finishing the prologue: about five played days on Normal. It is enough to show on the
  career line, too small to move the unlock curve. **(As built, PRO-06: `CareerState.prologueXp` makes it once per
  career; the week does not count in `runs` or `wins`, which are the main game's.)**
- **Ruth's terminal**: an amber-phosphor screen theme beside the existing system, dark, light and 3270 themes. **(As
  built: `data-theme='amber'`, offered in the cycle only once the week is finished, with the contrast test extended.)**
- **Ruth's pager**: an alert sound option beside the existing sounds. **(As built: the sound toggle cycles off →
  chime → pager once the week is finished; an older stored `on` still means the chime.)**
- Ruth's notebook in the Codex, and the Codex entries opened during the prologue. **(As built: five pages, one per
  chapter, discovered by `discover.prologue`; the Codex's own localStorage keeps every discovered entry, so the pages
  stay after the week.)**
- The day-1 corner tutorial stays as it is, for everyone (§14 decision 4).

The theme and the sound are viewer preferences (like the existing theme and sound toggles), not run state.

### 8.4 The month's bill

The bill is the existing model: the sim closes the month at midnight on the 30th (`closeMonth`), and Finance › Bills
shows it.
- The prologue's starting cost state is **seeded** with plausible month-to-date figures for the 1st–25th: hourly
  product MSU, a monthly peak R4HA with its date (say the 12th), and MSU-hours. They are FICTIONAL values in
  `content/prologue/`.
- The seeded peak is tuned a little below what Tuesday's campaign afternoon produces when the cap is removed early,
  and a little above a quiet week. So the player's week visibly decides whether the month's peak moves: the lesson
  of W3 and F6.
- The opex budget is the main game's; the seeded month sits under it, so no overrun warning fires from the seed
  alone.

## 9. Coverage

Every tab, the sections in it, and every modelled subsystem, against the beats that introduce them. A content test
checks this table against the step targets (§11.5), so coverage cannot silently drop.

| Tab / overlay | Sections and views | Introduced |
|---|---|---|
| Briefing | inbox, stakeholder moods, hours, calendar, starting perk (Day 1 only, mentioned) | M1 |
| Ops Console | clock and speed, LPAR busy, SLA tickers, PI heat map, operations log, incidents, batch window, R4HA gauge, AIOps hypothesis | M2–M5, W3, F2 |
| Monitor III | SYSSUM, SYSINFO, DELAY, PROCU, SYSWKM, WFEX, ENCLAVE, CPC, WLM activity log, BREF/FREF | T2–T5, W2, H2, F2 (ENCLAVE in the runaway's hint ladder) |
| RMF Reports | Workload Activity, WLMGL detail, CPU Activity, Partition Data, CF Activity, DASD Activity, interval selector | M6, W2, H4 (CPU Activity in W4's accepted views) |
| SMF analytics | Db2 101, Db2 statistics, Db2 blockers, CICS 110 and region storage, SMF 30 batch, CPU MF 113 | H2, H4, F4 (Db2 blockers named in H4) |
| Evidence board | pins, relations, judged verdicts | T3, T6, H5 |
| Change Desk › WLM | service classes, resource groups, classification rules and test bench, report classes, policies and daily schedule | T3–T4 (report classes and policy schedule named in T4 and F1) |
| Change Desk › LPARs & hardware | HMC image profile, polarity preview, capping, hardware orders, On/Off CoD | W2, W4–W5 |
| Change Desk › Systems, CF & I/O | z/OS options (RMF interval), CF and structures, DASD aliases, Db2, MQ, CICS | M6 (named), H2–H4 |
| Change Desk › Batch & operations | event fixes, job restart, routing, initiators, job classes | H2–H3, F2, F4–F5 |
| Change Desk › Projects | multi-day projects | F1 |
| Change Desk › requests | basket, planned vs emergency, results, a failed change | T4, W1, W4 |
| Finance | budget, bill to date, R4HA, product MSU by hour, bills, SCRT report, TFP (named) | W3, F6 |
| Analytics | Insight, tool tree, overhead, capacity planner, What-if, alerts, automation, AIOps | T1, W1, F1, F5 |
| Codex | entries, CodexHint links, Ruth's notebook | M2, T3, F7 |
| Inbox | messages, forewarnings, Ask around, handover note | M1, H1, F7 |
| Review | report card, RCA, draft | M6, T6, W6, H5, F3, F6 |

| Subsystem / model | Introduced |
|---|---|
| WLM goals, importance, PI, periods | M2–M6 |
| WLM resource groups and capping | T3–T5 |
| WLM classification, policy activation | T4 |
| z/OS dispatcher and CPU delay | T3, W4 |
| Db2 (address spaces, accounting, DBATs) | H4 |
| DDF and enclaves | T3, F2 |
| CICS (regions, MXT, storage, QR) | H2–H3 |
| MQ | H4 |
| Batch / JES2 / initiators / critical path | M5, F4–F5 |
| TSO and the team's goal | F4 |
| PR/SM weights, logical CPs, HiperDispatch | W2 |
| CPC capacity, zIIPs, CoD | W2, W4 |
| LPAR capping, R4HA, MLC, TFP | W3–W5, F6 |
| Coupling facility | H4 |
| DASD, HyperPAV | H4 |
| SMF 113 / LSPR | H4 |
| Measurement overhead | T1 |
| Change failure and change hygiene | W4–W5, H3, F7 |

## 10. Relationship to existing work

- **The day-1 tutorial** (`src/game/tutorial.ts`, `src/ui/Tutorial.tsx`, SPEC §11.1) teaches F1 in six stages, and
  stays as it is for every player (§14 decision 4). The prologue teaches a different flaw (§3.4), so the two don't
  overlap: Monday's corner card is the first thing the player does alone on production.
- **P2** proposed one guided Midwest day. This is P2 spread over five days, with an empty deck and a mentor; its step
  engine is the same thing P2 described.
- **P1** (a weekly cost statement) is related: the prologue's bill lesson (W3, F6) uses the existing bill and estimate
  and doesn't depend on P1.
- **P3 / M9 simplified mode** planned to reuse P2's step engine for a simplified tutorial. The engine here (§11.2)
  is generic enough for that: a simplified prologue would be another script over the same engine, with bundles in
  place of raw changes.
- **Morning hints** (SPEC §11.2) and the hint ladder share their tone and their rule: point at the report and the
  question, never the answer.

## 11. Technical design

### 11.1 Content

`src/content/prologue/`:
- `game-prologue.ts`: the `midwest-prologue` scenario.
  - Midwest's sim scenario is reused as is (no copy, no edits) apart from the calendar start (§11.2).
  - Its `GameContent` (`defineGame`) has `events: []` (no deck), `story` for the inbox beats, a `prologue` flag and
    `maxDays: 6` (PRO-06: Friday's night is played inside day 4 and the review after it is Saturday 06:00, where F7
    ends the week; the day count is only the fallback for a handover that is never taken).
  - It is registered in its own `PROLOGUE_SCENARIOS` map, not in `SCENARIOS`, so every tool that iterates `SCENARIOS`
    (goldens, bench, bots, sweeps, the balance gate) never sees it.
- `flaw.ts`: the **starting commands** that install the prologue flaw: an `ACTIVATE_POLICY` of BASEPOL plus the
  DDFLIMIT resource group with DDFPRD as its member. It is applied at run creation, the same way `startingFixes`
  applies per-difficulty commands today. The group's type and maximum are `// FICTIONAL:` tuning values ("Monday's
  mobile peak just fits; the campaign doesn't").
- `schedule.ts`: the **scheduled cards**: `{ card: 'CAMPAIGN', day: 1, at: '11:00', durationHours?, severity? }`.
  - The cards are the existing Midwest `EventDef`s, so footprints, announcements, fixes, RCA truth and accepted sets
    work unchanged.
  - Overrides (a fixed duration, a severity) are fields on the schedule entry, not edits to the card.
- `cost.ts`: the seeded month-to-date cost state for the 1st–25th (§8.4), `// FICTIONAL:`.
- `script.ts`: chapters → beats → steps (§6.2), with mentor text, targets, predicates by id, hint ladders,
  alternatives and the undo scopes. All mentor text lives here.
- `tuning.ts`: `// FICTIONAL:` prologue knobs: the trust floor and the tools Ruth turns on.
  - The plant's workloads, growth and noise stay Midwest's. The lessons are tuned only through the scheduled cards'
    times and severities, and the flaw's maximum.
  - Workload growth compounds over the five days and restarts on Day 1, so prologue traffic is about 1–2 % above Day
    1's. Accepted as invisible.

Content types gain `GameContent.scheduledCards?`, `GameContent.startingCommands?`, `GameContent.startingCost?` and
`GameContent.prologue?`.
- They are absent on the three scenarios, so their saved states and hashes don't change. Every new `RunState` field
  (`tutor`) is absent on non-prologue runs for the same reason (the `defineGame` rule).
- Each PRO PR backs "no behaviour change" with `npm run compare --base origin/dev` and the Midwest and Harbourline
  bench hashes in its body.

### 11.2 Game layer, and the one sim change

- **Calendar start.** `clockAt` hard-wires a run's first Monday to the 3rd of the month (`dayOfMonth: ((calendarDay +
  2) % 30) + 1`).
  - The scenario gains `monthDayAtStart?` (default 3, so every existing run is unchanged). The prologue sets 26.
  - Weekday arithmetic is untouched, so Monday stays Monday.
  - About 18 call sites read `dayOfMonth` or the other calendar fields and need the scenario's value passed
    through. It is mechanical, and it is the only change under `src/sim`. `npm run compare` must show no difference.
  - **As built (PRO-01):** `clockAt(tick, monthDayAtStart = DEFAULT_MONTH_DAY_AT_START)`; `initState` copies a set
    `Scenario.monthDayAtStart` into `SimState.monthDayAtStart` (absent on the default, so saves and hashes are
    unchanged), and every date reader passes the state's value: arrivals and the batch network (`step`), `closeMonth`
    (`tick/control.ts`), the MLC month fraction and TFP switch, entity sizing, and the game's batch-network callers.
  - With 26, Thursday and Friday get the existing month-end multipliers and batch volumes, and the month closes at
    Friday's midnight through the existing `closeMonth`.
- **Scheduled cards** start through the same path as drawn cards (the daily draw in the game layer). A run with
  `scheduledCards` draws nothing and starts each entry at its tick. The sim sees ordinary commands at fixed ticks,
  so determinism holds (CLAUDE.md rule 2).
- **Tutorial state** on `RunState`: `tutor: { chapter, beat, step, done: string[], hintsUsed, refiles, notes,
  undoBase }`, plain serialisable data.
  - `undoBase` records the start-of-beat values of whatever a lesson's undo covers (profiles, policy, CICS settings,
    routing).
  - `TUTOR_NOTE` and `TUTOR_ACK` (Next / Skip) are game commands with no sim effect.
- **Predicates** live in `src/game/tutor/predicates.ts` as named pure functions over `RunState` (plus the recorded
  notes and `undoBase`). Content names them by id; no closures in content.
- **The back-out list** is a pure function: the end-of-prologue configuration (policy, LPAR profiles, subsystem
  settings, routing, initiators, booked projects) against the canonical Day 1 state, one line per difference, in a
  fixed order. Day 1 is a fresh run from the canonical state either way; the list is what makes that honest.
- **Prologue-only rules**, all gated on `content.prologue` so a normal run can never reach them:
  - the refile (one per prologue RCA);
  - the trust floor and the disabled loss conditions;
  - the scripted change failure: the first change in a named beat fails, overriding the failure roll.

### 11.3 Pausing at a beat

Beats are **stop ticks**. `advance` already chunks at boundaries for history and Monitor III; the next beat's tick
becomes one more boundary, and reaching it sets the speed to 0 and raises the beat. Speed isn't sim state, so this
changes no hash.

Beats triggered by a condition (an incident opening, a card ending) are checked at the hour or chunk boundary where
the game already evaluates incidents. That is coarse but deterministic; the script's condition beats name the
earliest tick they may fire.

### 11.4 UI

- `src/ui/tutor/`: `MentorPanel.tsx`, `Spotlight.tsx`, `anchors.ts` (the target registry).
  - `data-tour` anchors are added to the components the script targets, one commit per area, with no behaviour
    change.
  - The spotlight opens tabs and Change Desk sections through the existing tab state and `Section` ids.
- Top bar: the date ("Mon 26 · Shadow week") in place of "Day N / 40" while the prologue runs.
- Phone width: the panel is a bottom sheet; the spotlight scrolls the target into view above it; nothing needs
  horizontal scroll.
- Accessibility:
  - the outline is not colour alone (a thick outline plus a label);
  - focus moves to the target, and the panel is an ARIA live region;
  - no new single-key shortcuts (1–5 and Space are taken).
- "Put it back" (§6.4) reloads the chapter's start state.
- Cosmetics: the amber theme joins `ThemeToggle`'s cycle and `styles.css`'s palettes, and it must pass the existing
  contrast checks. The pager sound joins `sound.ts`. Both are locked until the prologue is finished (a per-viewer
  flag, like the tutorial's).

### 11.5 Validation the content depends on

The script makes claims ("an incident opens around 11:40", "the expected mechanism is X", "the campaign moves the
month's peak"), and the sim decides whether they're true. So:

- **Do-nothing playthrough** (every navigation step acked, no changes):
  - each scripted incident opens inside its beat's window;
  - the truth engine's primary and accepted answers match the script's `expect` for each RCA;
  - Monday shows DDFPRD warm with no SLA breach.
- **Reference playthrough** (the script's suggested fix at every step, undos included):
  - every step completes, and each day leaves ≥ 2 engineer-hours;
  - the later lessons still have their incidents after the earlier fixes;
  - the back-out list is empty, and the final policy equals BASEPOL;
  - the bill's peak moves or holds as §8.4 says.
- **Alternative playthroughs**, one per `accepts` alternative (the cap raised rather than removed, each CICS fix,
  each cooling-fault response, and every ride-it-out route that carries a change or an undo into the next briefing): the next lessons still fire, and each undo beat triggers exactly when it should.
- **Coverage test**: every tab and section in §9 is the target of at least one step.
- **Anchor test**: every step target names an anchor that exists in the UI registry.
- **Calendar test**: a Midwest run's clock is unchanged; the prologue's Monday is the 26th, its Friday's night closes
  a bill, and its Saturday is the 1st.
- **Isolation**:
  - the prologue's reference run joins the cross-report invariants (`tests/sim/report-invariants.test.ts`) as an
    extra fixture;
  - the prologue is not in `SCENARIOS`, so bots, sweeps, goldens and the balance gate are unchanged;
  - a test asserts that `SCENARIOS` has no prologue entry and that a Midwest run's state has no `tutor` field.

Tuning order:
1. Set the flaw's maximum and the card severities until the do-nothing run produces the intended incidents with the
   intended truth.
2. Set the seeded bill.
3. Write Ruth's RCA and bill dialogue against those results. Never the other way round.

### 11.6 Headless

- `npm run play -- runs/p.json new 12 normal midwest-prologue` starts the prologue.
- `play tutor` prints the current step and its target; `play tutor ack | note <kind> <ref> | hint` drive it. So the
  existing persona agents can playtest it, and a new persona brief ("intern: knows JCL and SDSF, never owned a WLM
  policy") can report confusion step by step.
- `heatmap`, `bench`, `batch-end` and `scrt` record the corresponding view only at the active lesson. The two batch
  lessons require separate reads. Using `tutor ack` on a view lesson records it as skipped.
- The reference command log (`src/game/tutor/reference.ts` as built, PRO-03: the browser replays it too, so it ships with the game) is what produces the chapter start states.

### 11.7 As built (PRO-02)

- **Content.** `src/content/prologue/game-prologue.ts` holds the `midwest-prologue` scenario (Midwest's sim scenario
  with `monthDayAtStart: 26`) and its `GameContent`, registered in `PROLOGUE_SCENARIOS` (`content/packs.ts`;
  `packOf` finds it, `PACKS` and `SCENARIOS` don't list it). Deviation from §11.1: `events` keeps Midwest's deck,
  because every card lookup (begin and end commands, footprints, truth, fixes) reads `content.events`; a run with
  `scheduledCards` draws nothing from it and gets no routine rollouts, which is what `events: []` was for. PRO-02
  ships a two-beat test script (`PROLOGUE_TEST_SCRIPT`); PRO-04 … PRO-06 replace it.
- **Types** (`content/types.ts`): `ScheduledCard { card, day, at, durationHours?, severity? }`, `TutorStep`,
  `TutorBeat { id, at?, when?, steps, failFirstChange?, failReason? }`, `TutorChapter`, `PrologueRules { trustFloor,
  refilesPerRca, chapters }`; `RunState.tutor: TutorState` (`game/types.ts`).
- **Engine** (`game/tutor/engine.ts`): `advance` stops before the tick of the next timed beat, and at the hour
  boundary where the next condition beat's `when` holds; `advanceHours` ends early when a beat is entered. Entering a
  later beat records the skipped steps. Steps complete through `progressTutor` after every game command, at each hour
  boundary and at the end of `advance`. Predicates: `game/tutor/predicates.ts`.
- **Rules** (`game/tutor/rules.ts`): change risk 0 in the prologue except the first change while a `failFirstChange`
  beat is current (risk 1), which prints the beat's `failReason` instead of the risk (§11.13); one refile per RCA,
  which takes the first filing's trust, Insight and score back before filing again; a silent trust floor at each
  day's end and no loss condition.
- **Back-out list** (`game/tutor/backout.ts`): a leaf diff of the policy, hardware, LPARs, groups, CFs, Db2, CICS,
  initiators, DASD, RMF interval, routing and projects against a fresh Day 1 run, one `section key field: before →
  after` line each, in section order. PRO-06 words it as Ruth's note.
- **Chapter start states** (`game/tutor/replay.ts`): `replayToChapter(log, chapterId)` replays a `ReplayLog` of game
  commands, `ADVANCE` and `CHAPTER` markers; the reference log is `src/game/tutor/reference.ts` (moved from `tests/fixtures/prologue/` in PRO-03, because skip and put-it-back replay it in the browser).
- **Headless:** `play new <seed> normal midwest-prologue`, `play tutor [ack | hint | note <kind> <ref>]`.
- Not yet: the `undoBase` capture (PRO-05).

### 11.8 As built (PRO-03)

- **Panel** (`ui/tutor/MentorPanel.tsx`): Ruth's words in an ARIA live region; Hint (one rung per click, the rungs
  shown so far listed), Next on a read-only step, Skip step otherwise; **Show me** once the last rung is shown, when
  the step has a `showMe` draft (`TutorStep.showMe { label, commands }`), which fills the Change Desk basket and never
  submits; Skip chapter (the next chapter's start, or leave after the last); Leave the prologue; Put it back. Minimised,
  it comes back at the next beat. Bottom right, a bottom sheet at ≤ 600 px; the page and the briefing get bottom
  padding so nothing sits under it.
- **Spotlight** (`ui/tutor/Spotlight.tsx`): shown for every step with a `target` while the live day runs or the
  overlay is closed (not only on the pointer rung). It opens the anchor's tab through the plain tab setter (not a
  `TUTOR_NOTE`, since it isn't the player's navigation) and its Change Desk `<details>`, scrolls the target to the top
  and focuses it, then draws a fixed 4 px outline with a text label and a dimmed surround, all `pointer-events: none`.
  A step that waits for a tab note (`opensTab`) points at that tab's button until the player opens it, so the
  spotlight never does the step for them.
- **Anchors** (`ui/tutor/anchors.ts`): `tab.<tab>`, `changes.<Section id>` and `console.pi-heatmap`; a parameterised
  target falls back to its prefix. `data-tour` sits on the tab buttons, every Change Desk `Section` and the PI heat map.
  PRO-04 … PRO-06 add the anchors their steps name.
- **Navigation notes:** the player's tab changes (clicks and Alt+N) send `TUTOR_NOTE { tab }` in a prologue run.
- **Top bar and briefing:** "Mon 26 · Shadow week" replaces "Day N / 40" and the weekday; the day-1 corner tutorial,
  the first-day pickers and the starting perk are hidden in the prologue.
- **Entry point** (`ui/tutor/PrologueOffer.tsx`, flag `goalmode.prologue` in localStorage): the first Day 1 briefing
  and the end-of-run form offer "Shadow week with Ruth (recommended, ~70 min)" or "Go straight to Day 1"; afterwards a
  smaller button, plus a chapter list once the week was finished or skipped. On the Day 1 briefing (a run that hasn't
  ended, possibly imported or Ironman) starting the week or a chapter asks for confirmation first. A new prologue uses the reference log's
  seed and difficulty, so a fresh start and a chapter replay are the same week.
- **Put it back** (`putBackOffered`, `game/tutor/rules.ts`): offered when, after a change made this chapter took
  effect (its tick is kept in `tutor.appliedTicks`), an SLA incident opens today whose worst hour is below
  `putBackAttainmentPct` (`// FICTIONAL:` 50 %, strictly below). An incident already open when the change went in
  doesn't count. It reloads the chapter's start state from the reference log (`PROLOGUE_CHAPTER`).
- **Worker:** `TUTOR_ACK`, `TUTOR_HINT`, `TUTOR_NOTE`, `PROLOGUE_CHAPTER`; the clock goes to speed 0 when a beat is
  entered, and the day trace records the tutor commands.
- **Tests:** `tests/ui/prologueAnchors.test.ts` renders each targeted step's state from the reference replay
  (`replayStates`), from the target's tab and from another one, and asserts the spotlight's anchor is in the DOM,
  not in a closed section, and focused. Checked in Chromium at 1280 and 390 px: the test script plays to the end with
  no horizontal scroll.

### 11.9 As built (PRO-04)

- **Content.** `tuning.ts` (the trust floor, the refile allowance, the put-back line, the flaw's maximum and the
  campaign's time), `flaw.ts` (`PROLOGUE_POLICY` = BASEPOL + DDFLIMIT; `PROLOGUE_STARTING_COMMANDS`), `schedule.ts`
  (the scheduled `CAMPAIGN`, its forewarning moved to a Monday story beat) and `script.ts` (M1–M6, T1–T6). The
  engine's two-beat script stays as `PROLOGUE_TEST_SCRIPT`/`MIDWEST_PROLOGUE_TEST_GAME` for the engine tests.
- **The flaw's maximum: type 2, 50 %.** Measured on seed 12: Monday has no incident and DDFPRD period 1 is 0.129 s at the
  lunch peak with CAP delay on 0.01 % of samples — and the same 0.129 s without the cap, so the cap effectively is
  not binding (the row is just the normal lunch peak); Tuesday 11:00–13:00 shows CAP delay on 24–35 % of
  samples and MOBILE's incident is CAPPING / `CAMPAIGN@1`, with PROD2 not full. A cap that actually delays DDFPRD on
  Monday opens a CARDAUTH CPU_PRIORITY incident in the same hour (46–49 %, seeds 3, 6, 7, 12), so "PI near 1 with CAP
  delay and no breach" is not a state this model can produce. Monday's quiet is a property of the reference week
  (seed 12, which every new prologue uses): seeds 3, 6 and 10 are also quiet at 50 %, while seed 7 opens that Cards
  incident even at 50 %. Monday's beat is worded to what the player sees, and the campaign is what makes the cap
  visible. Any later retune must keep this measurement in the PR.
- **The draft**: `openReview` excludes the MENTOR perk whenever the content has a prologue, so Ruth stays the mentor.
- **Steps that are read-only in the UI** (`M3.warm`'s heat-map row, `M6.wlmgl`'s interval, `T4.rules`' test bench) are
  `ack` steps with a spotlighted target: the UI records tab navigation, not row selections or bench runs. Recorded
  here as a deliberate simplification, not as a completion predicate.
- **Review beats.** A beat at the day boundary (`{ day: n+1, time: '06:00' }`) whose `when` is the REVIEW phase is
  entered by `advance` when the day closes (M6, T6), because the clock has stopped and no hour boundary follows.
- **Alternatives.** Reaching T4's end means DDFPRD is out of DDFLIMIT, DDFLIMIT's maximum is above the shipped one,
  or the player pressed **Ride it out** (`TutorStep.choice`, a `TUTOR_NOTE { kind: 'choice', ref: 'ride' }`); the
  predicate is `anyOf` over those three, so content stays closure-free.
- **Monday we watch.** On the prologue's day 0 the Change Desk's submit and install buttons are disabled and read
  "Monday we watch"; the draft, the basket and every editor still work (§5.1, §6.4).
- **Ruth's notebook.** Two prologue-only Codex entries (`ruth-notebook-mon`, `ruth-notebook-tue`), discovered only
  when the run has a tutor, so a normal run's Codex is unchanged; the resource-groups entry keeps its own page-level
  sources.
- **Reference log.** `PROLOGUE_REFERENCE` now plays Monday and Tuesday (seed 12): every step, the emergency fix in
  T4, both pins and the RCA; the chapter markers stay at each 06:00. PRO-05 … PRO-06 extend it.

### 11.10 As built (PRO-05)

- **Content.** `cost.ts` (the seeded 1st–25th, §8.4), `schedule.ts` (the Wednesday `POWER_CAP` with the PT-28 window
  in §5.3, and the four-hour `CICS_SOS` at Thursday 10:00, both with no forewarning) and `script.ts`
  (W1–W6, H1–H5), plus `rcaExpect` for Wednesday (CPU_CAPACITY / HARDWARE_FAULT, accepting DEPENDENCY) and Thursday
  (THREAD_LIMIT / APPLICATION_ERROR, accepting STORAGE).
- **Seeded bill.** `prologueCost` writes an hourly sample per product for the 1st–25th and a peak on the 12th at
  14:00 with a calendar label (`ProductPeak.peakLabel`, display only; a played peak drops it). `CostState.seededHours`
  marks those leading samples, so the Finance chart labels them by calendar date (`12 14:00` at the peak sample)
  instead of counting back from the run's own clock; played samples keep the day labels, and `closeMonth` clears the
  mark with the samples. Measured on seed 12:
  ZOS 1037 sits between a quiet Monday–Wednesday (1036.7) and the uncapped Tuesday campaign (1037.9, against 1036.6
  capped), so at Wednesday's W3 the cap decision visibly decides whether the month's peak moved; the window is only
  ~1 MSU (0.1 %), and the month-end days later exceed the seed in every route. The bill closes at Friday's midnight
  through the existing `closeMonth` and stays under the opex budget (which the seed alone does not move).
- **The scripted failure once a week.** `failFirstChange` still marks the beat current, but the failure is used once:
  a beat whose change never came (W4's "ride it out") carries the flag to Thursday's first change (H2). The reference
  route's Wednesday change fails as designed and its retry applies.
- **Undo beats and `undoBase`.** A beat with `captureUndo` records the start-of-beat values of what its lesson may
  ask for (`game/tutor/undo.ts`): the hardware scope (LPAR pools, defined capacity, memory, the WLM classes and
  resource groups, job classes) is captured at W2; the subsystem scope (CICS region settings and every workload's
  effective routing and policy) at H2. `undoPending` / `undoDone` compare only those keys, and the CICS card's
  `leak` field is excluded (it is the event, not a setting). W5 and H3 each offer "undo now" (an emergency change)
  or "leave it for tomorrow" (a `choice` note, carried into H1; F1 carries H3's in PRO-06). A precondition is now
  judged *when the step starts* (`TutorState.enteredStep`), so a step cannot turn into a skip because the player has
  just done what it asked — without it, W5's undo skipped itself the moment it succeeded.
- **Briefing beats.** `applyGameCommand` enters a beat due at the briefing's own 06:00 (W1, H1) after any command, so
  a chapter's first beat is current before the player presses Start; the SIM is untouched.
- **Ruth's cost centre.** A step's `choice` may name a `trialTool`: the choice installs it like the draft's
  TOOL_TRIAL (`toolTrials` with an expiry, no Insight, and the same measurement overhead a bought tool carries, so
  H1's "note their CPU overhead" is true); `expireToolTrials` resets that overhead with the tool. H1 uses it for CICS monitoring (SMF 110) and the CF/DASD reports, W1 for
  Partition Data, and H4's beat lends Db2 accounting, the CF/DASD reports and SMF 113 for the tour (`grantTools`,
  ignored for a tool already owned). The Db2 loan (`extraDays: 0`) ends with Thursday's live day; the other trials
  end after the handover.
- **The CICS question.** `INQUIRY_TOPICS` gains the prologue-only `CICS_CHANGES` (three-hour, scripted answer: a new
  release on the PROD2 AORs "using more storage in test"), shown only when the content has a prologue; H1's step
  records the question in `InquiryState.asked`.
- **Spotlight areas.** A Change Desk anchor now names its area (`Anchor.area`), and the spotlight asks the desk to
  switch areas when the target's section is not rendered; without it a step targeting the HMC, CICS or MQ section
  could not be highlighted. The request is once per `stepKey|target|tab` (a ref), not on each 200 ms update: otherwise
  the loop pulled the desk back out of the area a step's own alternative lives in (W4's hold-batch and TSO rows, H2's
  recycle). The tab is in the key because the desk is mounted only while its tab is open, so the first request after
  the spotlight opens that tab is the one that counts; the effect is passive for the same reason (the desk's listener
  is registered by a sibling's effect).
- **Reference log.** `PROLOGUE_REFERENCE` plays Monday to Thursday: the campaign fix, the cooling-fault change (its
  scripted failure is the log's first `EXPECT_FAIL` entry, so a replay that succeeds is as stale as a refused one),
  its undo, the recycle of the PROD2 AORs and both new RCAs. At PRO-05, the live DASD pin was attached to RCA #3 and
  judged "value is unremarkable". PT-27 uses it for the pre-filing comparison in §5.4.
- **Measured on seed 12 (do nothing).** The cooling fault opens Cards, Mobile, Teller and Payments incidents at
  Wednesday 12:00. Thursday's leak opens its first CICS incident at 11:00. PRO-05's reference identified Cards.
  The current reference files the grouped CICS incident under Retail Banking (see §5.4).
- **Review response (pr-fixer hold).** The Finance chart's seeded labels use `seededHours` (§8.4 above); the
  spotlight's area request is once per step; W6's pin targets Monitor III CPC, where the control is; `expireToolTrials`
  clears a lent tool's measurement overhead; W2 names its PR/SM delay as the game's reading (real RMF has no such
  field; the view's footnote says so); PRO-05's H5 quoted the reply's "value is unremarkable" before PT-27 moved
  the comparison to the pre-filing check; and MXT and routing join the alternative playthroughs.
- **Not yet:** PRO-06 adds Friday (F1's carried undos, the handover, rewards) and finishes the reference log.

### 11.11 As built (PRO-06)

- **Content.** `schedule.ts` adds `RUNAWAY` at Friday 09:30 (its own five hours) and `JOB_ABEND` at Friday's 01:40
  (the night of day 4); `script.ts` adds chapter FRI: F1 at 06:00 (the carried undo, Ruth's five licences, the
  what-if, the planner, Projects and the alert rule), F2 at 10:15, F4 at 18:00, F5 at 01:50, and F3/F6/F7 in the
  review after the month closed. `rcaExpect.FRI` is the reference route's truth (CPU_PRIORITY / RUNAWAY_WORK,
  accepting CPU_CAPACITY, ROUTING / POLICY).
- **The review's beats.** Several review beats can share Saturday's 06:00; the command wrapper enters the next one
  only when the current beat's steps are finished, so a jump cannot skip an open beat's steps.
- **The end of the week.** F7's beat has `endRun`; when its last step completes the run is VICTORY with the
  prologue's own title and reason (`PrologueRules.end`, "Production is yours") instead of "Quarter closed". The
  Regulator's batch-miss message drops the "second consecutive miss will trigger a formal review" sentence in the
  prologue, which cannot have a formal review.
- **The handover note.** Entering F7 writes Ruth's note to the inbox: what she learned, the three habits, the
  back-out list, and the two "never got round to" flaws (F6, F9). The list compares the run with the canonical Day 1
  state (`initState` of the scenario) section by section (`backout.ts`); the WLM entry compares the policy's content
  — classes, report classes, resource groups, subsystems, I/O priority management and the CICS region mode — not its
  display name (an activation names it BASEPOL2, which is not a setting to back out). The reference week's
  list is empty, so the note says "Nothing left in. Good."
- **Rewards.** The week pays 50 career XP once (`CareerState.prologueXp`), does not count in `runs`/`wins`, and
  unlocks Ruth's amber theme and pager sound, both viewer preferences gated on the existing prologue flag. A tutor
  command can end the run, and the worker's frame loop stops on a non-live phase, so `settle` records the career at
  the phase change itself. The end screen offers no endless continuation: the handover is the end.
- **What-if.** The worker records `TUTOR_NOTE { kind: 'whatif' }` when the simulation runs, so F1's step completes
  from the run rather than from a click the sim cannot see.
- **Measured on seed 12 (the reference route).** The runaway opens a CARDAUTH incident in the 09:00 hour with
  CPU_PRIORITY / RUNAWAY_WORK (the incident is dated to its hour; the card starts at 09:30); the abend stops one
  critical job (STL009) at 01:40 and the restart clears it; the month's bill closes at Friday's midnight with the ZOS
  peak at Friday 14:00 (1110 MSU, the runaway), above the seed's 1037. The reference route skips five steps for stated
  reasons (W1's two repairs, H1/H3/F1's undos) and ends with the back-out list empty.
- **Report invariants.** The suite gains a `prologue-reference` fixture: the handover configuration from the
  reference week applied to a fresh Day 1, so the identities compare reports with a clean sim.

### 11.12 Playtest tooling (PRO-07)

- **The intern.** `.claude/agents/goal-mode-intern.md` (and the Codex role) is the prologue's target reader: JCL and
  SDSF known, WLM never owned. It plays headlessly and logs every step where the guidance loses it;
  `docs/playtests/prologue-headless.md` is the first round.
- **The what-if.** `tools/play.ts` gains `whatif [label]`: the worker's two forks (the day as planned, and with no
  extra changes; the forks don't include a `plan` draft), advanced with its chunk size, printing the comparison and
  recording the tutor note. It runs in the briefing, like the browser, and F1 asks for the empty-basket comparison.
- **The reference's start.** F1, W1 and H1 are briefing beats, and the reference log starts each day before their
  steps. For W1 and H1 that is harmless (their decisive steps are read-only or skipped on this route), but it left
  F1.whatif current in LIVE, where the what-if refuses. Friday's log now starts after F1; the other days' order is
  unchanged.
- **CLI honesty.** An unknown `json` command is refused instead of crashing; `capacity` lists FAILED changes and
  their refusal reason; `status` labels the heat line as live WLM samples (PT-32) and the interval list as
  `latest 4:`. The closed RMF interval PI has its own time range. `tutor` says when `tutor ack` would skip
  an action step, and `discard` says when nothing was pending.

### 11.13 As built (PT-26)

- **The scripted failure's reason.** `TutorBeat.failReason` (content: W4's HMC rejection, H2's change-board conflict)
  is the text the scripted refusal prints. `prologueScriptedFailure` in `game/tutor/rules.ts` returns the pending
  beat and its reason (a generic change-board line when content names none); `prologueChangeRisk` and
  `markScriptedFailure` read the same helper, so the pending condition cannot drift between them.
- **Where it prints.** The emergency path in `game/run/changes.ts` and the planned-activation path in `game/run.ts`
  print the reason instead of the "risk 100 %" script and keep it on the FAILED `PlannedChange.failure`. The Change
  Desk's Results panel prints it in the message and its Requests history row repeats it under the change's label;
  the CLI's `capacity` gains a `failure` column when a listed change has one, so the player can re-read the refusal.
- **The words.** `W4.fail` names the change board's reason in the results. Normal runs keep their own roll and
  message; the prologue's post-failure changes stay at risk 0.

## 12. Realism

Every statement Ruth makes about z/OS behaviour is a statement about z/OS behaviour (CLAUDE.md realism policy).
- Most of what she says restates mechanics already modelled and cited in SPEC (§5, §8, §9, §10) and
  `docs/research.md`. Those lines cite the same source in `script.ts` comments.
- A new claim goes through the `zos-docs` skill before it ships, or is marked unverified and softened. Examples:
  - the capping contribution to DLY and the meaning of Primary Reason when PRC leads, checked against RMF Report
    Analysis (§5.2);
  - how type 2 resource groups behave when the LPAR's share changes;
  - why a slow CF can look like CPU.
- Each lesson's Codex links must point at entries with their own sources. The resource groups entry is checked for
  that before T3 relies on it.
- The forgotten migration cap is a story, not a claim about any real shop; Ruth's "every temporary change is
  permanent" is advice, not a fact.

## 13. Delivery plan (BACKLOG list `prologue`)

Scoped into BACKLOG.md list `prologue` on 2026-11-25; the entries there are the source of truth for scope and
"Done when":

1. **PRO-01 calendar start**: `monthDayAtStart` through `clockAt` and its callers. The only sim change; `npm run
   compare` shows no difference, and the bench hashes are unchanged.
2. **PRO-02 engine**: `scheduledCards`, `startingCommands`, `startingCost`, the `prologue` flag, tutorial state on
   `RunState`, `TUTOR_NOTE`/`TUTOR_ACK`, stop ticks, predicates, the back-out list, the prologue-only rules, and
   headless `play tutor`. Game layer only; goldens unchanged.
3. **PRO-03 UI shell**: mentor panel, spotlight, anchor registry, date in the top bar, new-run choice. No content
   beyond a test chapter.
4. **PRO-04 Mon 26 + Tue 27**: the DDFLIMIT flaw, content, tuning, the do-nothing / reference tests, Codex notebook
   pages.
5. **PRO-05 Wed 28 + Thu 29**: the scripted failure, the undo beats, the seeded bill.
6. **PRO-06 Fri 30 + handover**: the bill reading, the back-out note, Ruth's tools, the transition to Day 1, 50 XP,
   the amber theme and the pager sound.
7. **PRO-07 playtests**: the intern persona agent through all five chapters; one human playtest
   (`docs/playtests/`); fixes.

Each content PR runs the §11.5 tests. Only PRO-01 touches the sim, and it doesn't change behaviour.

## 14. Decisions (user, 2026-11-25)

1. **Audience:** zero *mainframe* experience, with experience of other software or platforms (§2).
2. **Flaws:** teach one flaw: the prologue-only DDFLIMIT resource group cap (§3.4). F1 stays with the day-1 corner
   tutorial; F3 and F7–F11 are shown at most, never named.
3. **Rewards:** a small XP award (50, once) and two cosmetics: Ruth's terminal (amber theme) and Ruth's pager (alert
   sound) (§8.3).
4. **Day-1 corner tutorial:** kept as it is.
5. **A scripted change failure:** yes, on Wednesday (§5.3 W4).
6. **Refile:** yes, one refile per prologue RCA.
7. **Length:** five days, about 70 minutes.
8. **Plant and isolation:** a separate optional scenario id on the Midwest plant as is; no golden or sweep impact.
9. **Month-end bill:** yes. Plausible seeded values for the 1st–25th plus the week as played (§8.4).
10. **Framing:** a real production handover in the last week of the prior month, Monday 26th to Friday 30th (§3.2,
    §3.3). Scripted events are not justified in the story. The reset of trust and the other resources on Day 1 gets
    no story.
11. **Continuity:** the script guides the player to undo temporary changes (the (undo) beats); anything else still in
    on Friday is listed in Ruth's handover note as backed out.
12. **Story's starting fixes** (author's design call on review finding B1, 2026-11-25; the user may override): Ruth's
    text never claims F7, F8 or F11 is undone, so Story's previous-team message on Day 1 stays consistent and Day 1's
    content is unchanged (§3.2).
13. **Change timing** (author's design call on review finding B2, 2026-11-25): no new "plan for tomorrow" mechanic.
    During a beat, the player either makes an emergency change now or rides it out and makes the change in the next
    briefing, as the change model already works. Undo steps offer the same two routes, and a step chosen for the
    briefing is carried into the next day's first beat (§5).
