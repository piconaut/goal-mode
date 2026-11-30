# Human playtest checklist (M8.6)

Build: the published artifact (see PROGRESS.md "Published build"), or `npm run dev`. Play Midwest on Normal,
seed of your choice (type it in the briefing's Seed box), with the tutorial on. Aim for days 1–5 in one sitting (≈1 hour), then one later-act day
if time allows. Jot the time of day and the sim clock (`D3 10:40`) next to every note.

## Before you start
- [ ] Note your z/OS background (expert / some / none). It decides how to read the rest.
- [ ] Desktop browser at normal width; one session on a phone (or browser at ~390 px wide) later.

## First 15 minutes (onboarding)
- [ ] Does the tutorial explain what "winning a day" means (SLAs, trust, MLC/budget)?
- [ ] Without the tutorial: could you tell what to look at first?
- [ ] Time until you made your first deliberate change: ____ min. Was it because of something you *read in a report*?
- [ ] Any word or abbreviation you didn't understand, and whether the Codex hint covered it.

## Diagnosis loop (the core gameplay)
For each incident or alert that mattered, note:
- [ ] Symptom you noticed first, and where (alert, Ops console, chart, inbox).
- [ ] Which report gave the clue (WLMGL, Partition Data, CF Activity, DELAY, SYSINFO, SYSWKM, SMF…).
      Did you find it unaided, via a hint, or not at all?
- [ ] What you changed, and whether the effect was visible within an hour of sim time.
- [ ] Did the outcome make sense afterwards? Anything that felt like a hidden gotcha?
- [ ] Number of decisions that felt meaningful per day: ____ (target 3–6 alerts that matter, 1–2 incidents in Act II+).
- [ ] Moments of nothing to do (fast-forwarded) vs. moments of overload.

## Change Desk and costs
- [ ] Is batching several edits into one change request obvious? Did you ever submit an emergency change?
- [ ] Did the trust / fail-risk cost of emergency changes actually make you hesitate? (open question in PROGRESS)
- [ ] Did a draft ever go stale under you (e.g. CF failed after you typed the change)? Was that confusing?
- [ ] Every lever you used: did it have a cost or trade-off you noticed? Any lever that felt strictly better?

## Tools, insight and money
- [ ] Did you buy analytics tools? Was the insight cost / benefit clear before buying?
- [ ] Is MLC / R4HA / budget pressure understandable from the Finance view?
- [ ] TFP offer (if seen): did the choice feel real, or obvious?

## Specific things to watch
- [ ] CICS issues: is diagnosing CICS CPU through the AOR classes / Monitor III SYSWKM understandable?
- [ ] If CICS_SOS appears: what did you try? (Known issue: raising MXT clears it, which real z/OS wouldn't — note
      whether you'd have tried that.)
- [ ] Batch window around days 27–28 (if reached): was the pressure foreseeable from earlier data?
- [ ] WLM log: does it explain why WLM moved dispatch priorities?

## UI and comfort
- [ ] Phone width: settings rows (known to scroll inside panels), Change Desk, reports. Anything unusable?
- [ ] Keyboard controls, theme/contrast, sound: anything annoying or missing?
- [ ] Autosave / reload: reload mid-day, press **Continue saved run** and confirm you resume within a few sim
  minutes of where you were (the live day saves every 30 seconds).
- [ ] At the end of the session press **⇩ export** and attach the run file to your notes (it replays headlessly).
- [ ] Any error, frozen UI, or console error (F12) — note the sim clock.

## Wrap-up (answer in a sentence each)
- [ ] Fun? Would you start another run tomorrow?
- [ ] The most satisfying moment, and the most frustrating one.
- [ ] One thing you'd want explained in plain language (input for M9 simplified mode).
- [ ] End report: did the day/run score feel fair?

## The guided prologue (the shadow week)

Play this **instead of** the checklist above when the subject is the prologue, not a normal run. Start a new career
(or use the prologue offer), play the shadow week on Normal, seed 12 or your own, with Ruth's guidance on. Aim for
one sitting (the reference week is about an hour). Note the time and the sim clock next to every note.

### Onboarding and guidance
- [ ] Did you understand who Ruth is and what the five days are for before Monday's first step?
- [ ] At each step: did you know which tab or screen Ruth meant **without** pressing the hint? Record every step
      where you pressed it, and whether the hint then made it obvious.
- [ ] Did the spotlight's pointer and the Next button make the step's next action clear? Anything that looked
      clickable but was not, or a step that completed without you doing what it asked?
- [ ] Any word in Ruth's text you did not know, and whether the Codex entry covered it.

### Understanding, not just clicking
- [ ] Before each change (the cap, MXT/EDSALIM, routing, the undo), could you say in your own words why it was
      needed? Write your reason from the reports first, then compare it with Ruth's.
- [ ] Did the emergency change failure on Wednesday (the ride-it-out route) make sense, or did it look like a bug?
- [ ] Did the Thursday recycle and Friday's carried undo make the "put it back" point?
- [ ] Friday: did you understand the difference between the runaway's priority story and the abend's batch chain?

### The tools and the reports
- [ ] Could you find each report Ruth named (RMF Reports, Monitor III, the Change Desk sections, Finance) on your
      own on the first try? Which one took the longest?
- [ ] Did the licences F1 turns on (Capacity planner, What-if, Alerts, Automation, AIOps) look worth having?
- [ ] The what-if: did its comparison chart tell you something you could act on?

### The handover and the end
- [ ] Could you explain Ruth's handover note and the back-out list to someone else? Was "Nothing left in. Good."
      what you expected?
- [ ] Did the end screen tell you what to do next (a real run), and did the XP, theme and pager unlock register?
- [ ] Did any chapter feel too long, too short, or like a test rather than a job?

### Wrap-up (a sentence each)
- [ ] Would you have wanted this week before Day 1 of a real run, or would you rather have started cold?
- [ ] The moment you felt most like an operator, and the moment you felt most lost.
- [ ] One thing you would change in how Ruth explains it.
