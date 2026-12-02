# Headless prologue playtest: the intern (2026-11-29)

Persona: `.claude/agents/goal-mode-intern.md` — a new hire who knows JCL and SDSF from a previous shop and has never
owned a WLM policy. Played the guided prologue through `tools/play.ts` on `new 12 normal midwest-prologue` (the
reference seed), Normal, one session, no chapter skips.

Outcome: **VICTORY**, day 6/6 Saturday 06:00, score 316, trust 61.0 at the handover; 84 logged steps, 0 hints used.
The full step log is `runs/intern.log.md` (git-ignored); the findings below are the durable record.

## What the week got right

- The three habits carried: the intern could say, unprompted, "look before you touch, check the change the next
  morning, take temporary fixes back out".
- By Friday the reports had taught themselves: WLMGL PI against delayed samples, SYSINFO against business tickers,
  PR/SM delay against weight, the R4HA peak hour, a resource-group cap against a crowded CEC, CICS MXT/SOS, a CF
  service time, batch stretch against the initiator queue.
- The cooling-fault chapter (W4) was the clearest: the reduced CPC was found unaided in both SYSINFO and Partition
  Data, and the two agreed (787/1148 = 68.6 %).
- The handover landed: the note's three habits, the changes it named as still in (initiators PROD1 12→18, PROD2
  10→16, the RMF interval 30→15, the SQL_TUNING project, "operations are backing them out tonight"), the two things
  Ruth never got round to, and "Production is yours on Monday" were understood.

## Where the guidance lost the intern (worst first)

1. **W4.response/W4.fail — a failed change with no readable reason, and no way to know the fault caused it.** Every change
   during the cooling fault was refused with `Change failed during implementation (risk 100%)`; nothing said the
   fault made every change fail, the refusal gave no duration or alternative, and the failed change left no trace in
   `capacity`. Ruth's "read the reason in the results, then submit it again" had nothing to read, and "again" failed
   identically for four sim-hours. Filed as **PT-26**.
2. **W2.polarity — "change it in the draft, then discard".** The CLI has no Change Desk draft: the request applied for real
   (0.5 h, 1.5 trust), the weight changed an hour later, and restoring it cost another 0.5 h and 1.5 trust.
   `discard` only discards a WLM policy. Filed as **PT-25**.
3. **H5.form/H5.pin — the CICS incident's own truth disagrees with what Ruth teaches.** Ruth and the day card lead to
   storage (SOS, DSALIM/EDSALIM); the RCA scored `STORAGE/CHANGE_REGRESSION` 0 and named
   `THREAD_LIMIT / APPLICATION_ERROR` as the primary. Filed as **PT-28**.
4. **Evidence pins on every RCA.** The pins Ruth names prove the mechanism; the trigger needs a different predicate
   (CPU delay ≥ 10 % on the hurt class, ended/s ≥ 1.25×, APPL ≥ 50 points over normal). Scores: Tuesday 8 points
   (3 from evidence), Thursday 0.5, Friday's runaway 0.5, the batch RCA 0. Filed as **PT-27**.
5. **T3.delay — "the primary reason is RG-Cap" was not the column's value.** `mon3` showed `CICSAOR2` on both DDFPRD
   periods; the cap was only deducible from the delay decomposition and `policy`. Filed as **PT-30**.
6. **F1.whatif — no what-if verb, and the JSON path crashed.** `whatif` was an unknown verb and
   `json '{"cmd":"whatif"}'` threw a TypeError stack trace; the step was then skipped. Fixed in this PR: the CLI now
   has `whatif [label]` (runs both forks, prints the comparison, records the note). The step was also current in
   LIVE, where the browser's what-if refuses: the reference log started the day before F1's steps. Fixed here by
   starting Friday after them (F1 is a briefing beat).
7. **W2.partition — "500 of 1,950 weight".** The plant's weights are 500+350+100+50 = 1,000, so PROD1 gets half of eight
   engines, not a quarter. Fixed here (the sentence now says 1,000 and half).
8. **M3.warm — the heat map is not renderable in the CLI.** `report WLM_SUMMARY` was refused (no intervals before
   06:00), `PI > 1 now` showed none, and `ack` passed the step without checking which row was picked. Filed as
   **PT-29** (with T4.rules's test bench and F6.bill's SCRT report, which are also browser-only).
9. **H4.db2…H4.cpumf — the Thursday tool chapter asks for data it does not lend the tool for.** `SMF113` was on trial with
   no step explaining it; Db2 accounting (SMF 101) needs `DB2_ACCT` (14 Insight, against the 9.5 the intern had left); "EDSA
   at EDSALIM" never appears in `smf CICS`; and CF02's 1,367.7 µs sync service (75× CF01, 75 % busy all week) is
   never mentioned again. Filed as **PT-31**.
10. **F4.classes/F5.diag — "look, do not change" and "how much slack is left".** `batch` gives spans and stretch but no
    projected critical end, so "slack before six" is unanswerable from the CLI. Filed with **PT-29** (browser-only
    views, including the batch projection).
11. **T3.group — removing a cap.** `{"max":null,"min":null}` is refused; the way out is `{"group":null}`. Filed with
    **PT-29** (a hint should name the shape).
12. **T4.rules — the classification test bench is browser-only.** Filed as **PT-29**.
13. **W3.r4ha — "if you had removed the cap at lunch…"** assumed the ride-it-out route; the intern took T4.fix's
    emergency route and had removed it. Fixed here (the sentence is now true whichever route was taken).
14. **F6.bill — "…and the SCRT report".** `finance` prints products, peaks and charges; there is no SCRT report in the
    CLI. Filed with **PT-29**.
15. **M1.moods — "Five people care about this plant"** but `status` shows six (Payments). Fixed here.

## Suspected bugs found while playing

Fixed in this PR:

- `json` with an unknown `cmd` crashed with a TypeError instead of refusing (`tools/playCore.ts` had no `default`).
- `capacity` hid FAILED changes, so a refusal had no trace.
- `status` labelled the interval list `latest <oldest of four>` and the heat line `PI > 1 now`, although the
  accumulators are the last reported interval (up to 30 minutes stale). Relabelled `latest 4:` and
  `PI > 1 (last reported interval)`.
- `tutor` printed nothing for a step that needs an action, so `tutor ack` (which skips it) looked like Next; it now
  says `(do the step; tutor ack skips it)`.
- `discard` said "Pending policy discarded" when nothing was pending.
- The reference route started each day before the 06:00 steps, which made F1's what-if impossible (LIVE) — Friday
  now starts after F1.

Filed:

- **PT-29** browser-only views the CLI cannot answer (heat map, test bench, SCRT, batch projection).
- **PT-32** `status`'s PI line is still the last reported interval even though it is the only "now" reading; the CLI
  says so, the UI should too (the intern compared 4.00 with Monitor III's live 0.60).
- **PT-33** a pin can be rejected for not matching the clock hour even when the interval is the incident's window
  (PIN30: 97 % at 20:15–20:30, truth "63.2 % average").
- **PT-34** `advance N` can return the same clock time when it opens a beat (it printed "Advanced to D2 12:00:00"
  and applied nothing), which reads as a lost action.

Rejected after checking the code (not filed): `revertDay -` on a plain change is correct (only hardware with a
duration reverts), and `tutor` skipping a step whose precondition is false is the designed skip (the new text now
says so).

## Method note

The intern played with the rules in the brief: no reading `src/content/prologue/`, `src/game/tutor/`, `src/sim/`,
`tests/`, `docs/prologue-design.md` or scenario files; `docs/agents.md`, `src/game/wlmEdit.ts` (for edit shapes, as
the player briefs allow), the Codex and the CLI's own output only.
The 0-hint run is the useful signal: a step that needed a hint would have been recorded, and none did — the losses
were tooling gaps and wrong words, not missing hints.

## Review notes (2026-11-30)

- Finding 1 (W4) was the play CLI dropping failed changes, not the cooling fault: `tools/play.ts` saves only
  successful commands, so the scripted failure was never recorded and every retry failed again. That is filed as
  **PT-58**. PT-26 is narrowed to the message the player sees once.
- Finding 3 (H5) was most likely an RCA filed against an unscripted month-end CPU incident on PROD2, not the CICS
  leak, whose truth accepts STORAGE. PT-28 is rescoped to the week's unscripted incidents (a triage beat, a softer
  Wednesday, and a test of every incident per day).

## PT-32 follow-up (2026-12-02)

The Console and CLI heat map both read the current smoothed WLM samples. Both now label those readings as live
WLM samples. The CLI’s separate closed RMF interval reading shows its own time range and can have a different PI.

## PT-33 follow-up (2026-12-02)

The 97 % reading from 20:15–20:30 can meet the recipe’s processor-busy predicate. The capacity verdict uses the
first breached clock hour, 20:00–21:00, which averaged 63.2 %. The RCA reply gives the hour and identifies the
pin that met the evidence line.
