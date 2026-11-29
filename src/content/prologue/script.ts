// Ruth's script, Monday 26 and Tuesday 27 (PRO-04, docs/prologue-design.md §5.1–§5.2, §6.2, §11.1). All mentor text
// lives here. A step names its completion predicate by id (no closures); a beat stops the clock at its `at` (or at
// the first hour boundary where `when` holds). CAPPING and resource groups are cited in SPEC §5.5.6 and
// docs/research.md; the RCA wording follows docs/rca-design.md §4.
import type { PrologueRules } from '../types';
import { PROLOGUE_TUNING } from './tuning';

/** Either the cap was relieved, or the player chose to ride it out into Wednesday's briefing (§5.2 T4). */
const CAP_RELIEVED_OR_RIDE = {
  id: 'anyOf',
  args: {
    refs: JSON.stringify([
      { id: 'ddfCapRelieved', args: { class: 'DDFPRD', reliefMax: 90 } },
      { id: 'noted', args: { kind: 'choice', ref: 'ride' } },
    ]),
  },
};

export const PROLOGUE_SCRIPT: PrologueRules = {
  ...PROLOGUE_TUNING,
  rcaExpect: [
    {
      chapter: 'TUE',
      mechanism: 'CAPPING',
      trigger: 'DEMAND_SURGE',
      accepted: { mechanisms: ['CAPPING', 'ROUTING'], triggers: ['DEMAND_SURGE'] },
    },
  ],
  chapters: [
    {
      id: 'MON',
      day: 0,
      title: 'Mon 26 · Look before you touch',
      beats: [
        {
          id: 'M1',
          at: { day: 0, time: '06:00' },
          steps: [
            { id: 'M1.hello', say: 'Morning. This week you sit next to me; next Monday it is yours. Today we only watch.', done: { id: 'ack' }, hints: [] },
            {
              id: 'M1.inbox', say: 'Start with the Inbox. Everything the business wants to tell you arrives there, usually before it hurts.', target: 'tab.inbox',
              done: { id: 'noted', args: { kind: 'tab', ref: 'inbox' } },
              hints: ['Where would a message from Digital land?', 'The Inbox tab.', 'Click Inbox, top left.'],
            },
            { id: 'M1.moods', say: 'Five people care about this plant: Retail, Cards, Digital, Finance and the Regulator. They do not care about the same things.', done: { id: 'ack' }, hints: [] },
            { id: 'M1.hours', say: 'Eight engineer-hours a day. That is the budget you will run out of first: every change, restart and visit to a report costs some.', done: { id: 'ack' }, hints: [] },
            { id: 'M1.calendar', say: 'Thursday and Friday are month-end. Friday night the month closes and Finance writes the bill.', done: { id: 'ack' }, hints: [] },
            { id: 'M1.forewarn', say: 'Digital says marketing is pushing a mobile promo tomorrow. Remember that one: the inbox predicts things. Today we only watch: the Change Desk will not submit anything.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'M2',
          at: { day: 0, time: '06:10' },
          steps: [
            {
              id: 'M2.console', say: 'This is the Ops Console. Clock and speed first: pause, half speed to eight, and Space pauses too.', target: 'tab.console',
              done: { id: 'noted', args: { kind: 'tab', ref: 'console' } },
              hints: ['The console is the first tab.', 'Click Ops Console.'],
            },
            { id: 'M2.lpars', say: 'Four images on one machine. These strips say how busy each one is, not whether anyone is happy.', done: { id: 'ack' }, hints: [] },
            { id: 'M2.sla', say: 'These tickers are the business services: what the bank sees. Green means inside its promise.', done: { id: 'ack' }, hints: [] },
            { id: 'M2.pi', say: 'The heat map: rows are service-class periods. A PI below 1 means the class meets its goal; above 1 it misses. Click a row label to open the Codex.', done: { id: 'ack' }, hints: [] },
            {
              id: 'M2.codex', say: 'The Codex has every term you will meet. Look up performance index, then come back.', target: 'tab.codex',
              done: { id: 'noted', args: { kind: 'tab', ref: 'codex' } },
              hints: ['It is a tab of its own.', 'Click Codex and read the PI entry.'],
            },
            { id: 'M2.log', say: 'The operations log and the incidents panel. Empty today, which is the best kind of day.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'M3',
          at: { day: 0, time: '10:45' },
          steps: [
            { id: 'M3.warm', say: 'Something on the heat map is warmer than it was at seven. Click it and tell me what you see.', done: { id: 'ack' }, hints: ['Look for a PI closer to 1 than the rest.', 'The teller row is the one to watch this morning.'] },
            { id: 'M3.sla', say: 'Is anyone outside this room unhappy? Check the tickers. A class missing its goal is not yet an incident; an SLA breach is.', done: { id: 'ack' }, hints: ['Green on every ticker.', 'Nothing is red: the bank has not noticed.'] },
          ],
        },
        {
          id: 'M4',
          at: { day: 0, time: '12:40' },
          steps: [
            { id: 'M4.ddf', say: 'That row has been warm at lunch for months. Nobody has complained, so nobody has looked. We will look tomorrow.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'M5',
          at: { day: 0, time: '18:00' },
          steps: [
            { id: 'M5.batch', say: 'The batch window: the critical path, the six o\'clock deadline, the projected finish. This is what gets you phoned at three in the morning.', done: { id: 'ack' }, hints: [] },
            { id: 'M5.owner', say: 'Who owns it? The Regulator does, and Retail does when it misses. Let the night run.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'M6',
          at: { day: 1, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          steps: [
            { id: 'M6.card', say: 'The report card: each service\'s attainment, the trust deltas, the bill so far. A quiet day is the best kind: no incidents, so no RCA.', done: { id: 'ack' }, hints: [] },
            {
              id: 'M6.rmf', say: 'Open RMF Reports and the Workload Activity report. Postprocessor reports only cover intervals that have ended, which is why you read them in the evening.', target: 'tab.reports',
              done: { id: 'noted', args: { kind: 'tab', ref: 'reports' } },
              hints: ['RMF Reports is a tab of its own.', 'Click RMF Reports, then Workload Activity.'],
            },
            { id: 'M6.wlmgl', say: 'Now the WLMGL detail. Find ONLHI period 1 and read its goal, its actual, its PI, and its using and delay samples.', done: { id: 'ack' }, hints: ['The WLMGL report is under RMF Reports.', 'Pick the interval around half past ten.'] },
            { id: 'M6.interval', say: 'The reports are every 30 minutes. I have asked for 15; we will see whether that happens before I leave.', done: { id: 'ack' }, hints: [] },
            { id: 'M6.insight', say: 'The counter at the top went up when you opened the reports. Reading pays, and you will spend that tomorrow.', done: { id: 'ack' }, hints: [] },
          ],
        },
      ],
    },
    {
      id: 'TUE',
      day: 1,
      title: 'Tue 27 · Who is waiting, and for what',
      beats: [
        {
          id: 'T1',
          at: { day: 1, time: '06:00' },
          steps: [
            {
              id: 'T1.tools', say: 'Analytics first: the tool tree, Insight, and the price of measurement. Monitors burn CPU too. My cost centre has a little left; you pick what we turn on. Turn on RMF Monitor III.', target: 'tab.analytics',
              done: { id: 'toolOwned', args: { tool: 'RMF_MON3' } },
              hints: ['Analytics is the tab with the tools.', 'Buy Monitor III with Insight.'],
            },
            { id: 'T1.hours', say: 'About eight hours today, and I estimate the day\'s work at three or four. That is what a plan looks like.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'T2',
          at: { day: 1, time: '08:30' },
          steps: [
            {
              id: 'T2.syssum', say: 'Monitor III is live. SYSSUM shows goals against actuals. Quiet morning, so everything looks normal.', target: 'tab.monitor',
              done: { id: 'noted', args: { kind: 'tab', ref: 'monitor' } },
              hints: ['Monitor III is a tab.', 'Click Monitor III and find SYSSUM.'],
            },
            { id: 'T2.sysinfo', say: 'SYSINFO is the LPAR view: the z/OS side of CPU, not the business side.', done: { id: 'ack' }, hints: [] },
            { id: 'T2.delay', say: 'DELAY splits using, delayed and unknown. Unknown is mostly time inside Db2, CICS and the CF; RMF cannot see it, and that is normal while the PI is fine.', done: { id: 'ack' }, hints: [] },
            { id: 'T2.bref', say: 'BREF and FREF step back one interval and forward again. Monitor III keeps history: you can look at what happened ten minutes ago.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'T3',
          at: { day: 1, time: '10:30' },
          when: { id: 'incidentOpened', args: { workload: 'MOBILE' } },
          steps: [
            { id: 'T3.console', say: 'The campaign is here and the incident panel names MOBILE. Who is hurting, and since when?', target: 'tab.console', done: { id: 'ack' }, hints: ['The incidents panel sits under the heat map.'] },
            { id: 'T3.sum', say: 'SYSSUM: DDFPRD period 1 is red. That is the work behind the mobile app.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Find DDFPRD in SYSSUM.'] },
            { id: 'T3.sysinfo', say: 'SYSINFO for PROD2: the machine has room. So the work is slow and the machine is not full. Something is holding it back.', done: { id: 'ack' }, hints: ['Compare PROD2\'s CP busy with the queue in DDFPRD.'] },
            { id: 'T3.delay', say: 'DELAY for DDFPRD: delayed, and the primary reason is RG-Cap. WLM is putting DDF to sleep on purpose. Somebody told it to.', done: { id: 'ack' }, hints: ['Read the reason column of the delayed row.'] },
            {
              id: 'T3.group', say: 'Change Desk, WLM, Resource groups: DDFLIMIT, its maximum, and DDFPRD as its member. Last quarter somebody capped DDF during a Db2 migration and never took it out.', target: 'changes.wlm',
              done: { id: 'noted', args: { kind: 'tab', ref: 'changes' } },
              hints: ['The Change Desk is a tab; WLM is an area in it.', 'Open Change Desk, then WLM, then Resource groups.'],
            },
            {
              id: 'T3.pin1', say: 'Pin DDFPRD\'s delay row: the cap delay on the hurt work. A pin is a reading, at a time, on a row; you attach these to the RCA.', target: 'tab.monitor',
              done: { id: 'pinned', args: { source: 'WLMGL', metric: 'DELAY_CAP' } },
              hints: ['In WLMGL, find DDFPRD\'s CAP delay column.', 'Use the pin control on that row.'],
            },
            {
              id: 'T3.pin2', say: 'And pin PROD2\'s busy: the machine was not full. Two readings, one story.', target: 'tab.reports',
              done: { id: 'pinned', args: { source: 'CPC', metric: 'CPC_BUSY' } },
              hints: ['Partition Data under RMF Reports has the busy percentage.', 'Pin PROD2\'s row.'],
            },
          ],
        },
        {
          id: 'T4',
          at: { day: 1, time: '12:00' },
          steps: [
            { id: 'T4.rules', say: 'While you are in WLM: classification rules decide which class work lands in. Run the test bench once: where does a TELLER transaction go?', done: { id: 'ack' }, hints: ['The test bench is beside the classification rules.'] },
            {
              id: 'T4.fix', say: 'Now the fix. Take DDFPRD out of DDFLIMIT, or delete the group: that is the real fix. Raising the maximum gets you through lunch and is a stopgap. Install and activate it now, as an emergency, or ride it out and take it to tomorrow\'s board meeting.', target: 'changes.wlm',
              done: CAP_RELIEVED_OR_RIDE,
              choice: { label: 'Ride it out', noteKind: 'choice', ref: 'ride' },
              hints: ['Remove DDFPRD from DDFLIMIT in the WLM editor.', 'Submit the change and install it, or ride it out.'],
            },
            { id: 'T4.cost', say: 'An emergency change costs trust, and this one is checked, so nothing rolls the dice today. A normal change waits for the briefing at six and costs nothing but the wait. In my day we rode it out and took it to the board. You decide.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'T5',
          at: { day: 1, time: '13:30' },
          steps: [
            { id: 'T5.recover', say: 'Either way, look at it now. If the change went in, the heat map recovers and DELAY has no RG-Cap left on DDFPRD. If you rode it out, the campaign ends on its own.', done: { id: 'ack' }, hints: ['Check the same two readings you pinned.'] },
            { id: 'T5.check', say: 'Tomorrow morning you make the change in the briefing, and the morning after you check it worked. Always check.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'T6',
          at: { day: 2, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          steps: [
            { id: 'T6.form', say: 'Tuesday\'s review, and your first RCA. The affected service and the window are prefilled. An incident is an SLA breach episode, not a busy hour.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.mechanism', say: 'Mechanism: the resource and the way it failed. DDFPRD was delayed with the cap as its reason, so the mechanism is CAPPING. If you had accepted ROUTING, that is defensible too: the work was held on one image.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.trigger', say: 'Trigger: what started it. The campaign multiplied mobile traffic by two and a half onto a class that was already capped, so the trigger is DEMAND_SURGE.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.evidence', say: 'Attach your two pins. The recipe is the symptom on the right subject, then the reading that rules out the look-alike: the machine had room, so this was not capacity. A complete recipe earns full evidence points.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.file', say: 'File it. Read the reply line by line: accepted or not, proven or not, and each pin counted or explained.', done: { id: 'rcaFiled', args: { workload: 'MOBILE' } }, hints: ['Use the RCA form in the review.'] },
            { id: 'T6.draft', say: 'Last, the draft: pick one of three opportunities. Every evening you get to choose one.', done: { id: 'drafted' }, hints: ['The draft is at the bottom of the review.'] },
          ],
        },
      ],
    },
  ],
};
