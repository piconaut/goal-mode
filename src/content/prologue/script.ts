// Ruth's script, Monday 26 to Thursday 29 (PRO-04, PRO-05; docs/prologue-design.md §5.1–§5.4, §6.2, §11.1). All mentor
// text lives here. A step names its completion predicate by id (no closures); a beat stops the clock at its `at` (or
// at the first hour boundary where `when` holds). CAPPING and resource groups are cited in SPEC §5.5.6 and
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
  end: { title: 'Production is yours', reason: 'Ruth retires today. The month is closed and the plant is handed over; on Monday it is yours.' },
  rcaExpect: [
    {
      chapter: 'TUE',
      mechanism: 'CAPPING',
      trigger: 'DEMAND_SURGE',
      accepted: { mechanisms: ['CAPPING', 'ROUTING'], triggers: ['DEMAND_SURGE'] },
    },
    {
      chapter: 'WED',
      mechanism: 'CPU_CAPACITY',
      trigger: 'HARDWARE_FAULT',
      accepted: { mechanisms: ['CPU_CAPACITY', 'DEPENDENCY'], triggers: ['HARDWARE_FAULT'] },
    },
    {
      chapter: 'THU',
      mechanism: 'THREAD_LIMIT',
      trigger: 'APPLICATION_ERROR',
      accepted: { mechanisms: ['THREAD_LIMIT', 'STORAGE'], triggers: ['APPLICATION_ERROR'] },
    },
    {
      chapter: 'FRI',
      mechanism: 'CPU_PRIORITY',
      trigger: 'RUNAWAY_WORK',
      accepted: { mechanisms: ['CPU_PRIORITY', 'CPU_CAPACITY', 'ROUTING'], triggers: ['RUNAWAY_WORK', 'POLICY'] },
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
            { id: 'M1.moods', say: 'Six people care about this plant: Retail, Cards, Digital, Payments, Finance and the Regulator. They do not care about the same things.', done: { id: 'ack' }, hints: [] },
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
            { id: 'M3.warm', say: 'Something on the heat map is warmer than it was at seven. Read a cell and tell me what you see.', target: 'console.pi-heatmap',
              done: { id: 'noted', args: { kind: 'heat', ref: 'M3.warm' } }, hints: ['Click a cell, or run heatmap in the CLI.', 'The teller row is the one to watch this morning.'] },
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
            // RMF Report Analysis 3.1 SC34-2665-60 PDF pp.109–110 (printed 69–70): capping can add to DLY,
            // and Primary Reason names the job using the processor most frequently when PRC leads.
            {
              id: 'T3.delay', say: 'In DELAY, look at DDFPRD period 1 on PROD2. When PRC leads, Primary Reason names the competing CPU user. Now add the delay columns and compare that with DLY. Capping can account for the gap. Let\'s check the resource group.',
              target: 'tab.monitor', done: { id: 'ack' }, hints: ['Select DELAY and PROD2 in Monitor III. On the reference run Primary Reason reads CICSAOR2. Add PRC, DEV and STR. The other delay columns show zero.'],
            },
            {
              id: 'T3.group', say: 'Change Desk, WLM, Resource groups: DDFLIMIT, its maximum, and DDFPRD as its member. Last quarter somebody capped DDF during a Db2 migration and never took it out.', target: 'changes.wlm',
              done: { id: 'noted', args: { kind: 'tab', ref: 'changes' } },
              hints: ['The Change Desk is a tab; WLM is an area in it.', 'Open Change Desk, then WLM, then Resource groups.', 'When it is time to remove the cap, run json \'{"cmd":"wlm","edit":{"op":"SET_RESOURCE_GROUP","classId":"DDFPRD","group":null}}\' in the CLI. Then activate the policy.'],
            },
            // WLMGL CAP delay and END/S are in RMF Report Analysis SC34-2665-60 PDF pp.530, 540 (printed 490, 500).
            {
              id: 'T3.pin1', say: 'In RMF Reports, Workload Activity, pin CAP delay for DDFPRD period 1 on PROD2 in the 11:00–11:30 interval. That one pin proves the capping mechanism. A pin is a reading on a row at a specific time.', target: 'tab.reports',
              done: { id: 'pinned', args: { source: 'WLMGL', metric: 'DELAY_CAP' } },
              hints: [
                'Select Tuesday 11:00–11:30 and PROD2. In Pin from this interval, select DDFPRD#1 and CAP delay %, then click Pin DDFPRD#1.',
                'In the CLI reference week, run pin WLMGL 354 PROD2 DDFPRD#1 DELAY_CAP.',
              ],
            },
            {
              id: 'T3.pin2', say: 'On the same row, pin CP ms/txn. The pin carries ended/s too: more work at about the same CPU cost per transaction proves the campaign surge.', target: 'tab.reports',
              done: { id: 'pinned', args: { source: 'WLMGL', metric: 'CPU_PER_TXN' } },
              hints: ['Workload Activity, PROD2, DDFPRD period 1.', 'Choose CP ms/txn in the pin menu.'],
            },
          ],
        },
        {
          id: 'T4',
          at: { day: 1, time: '12:00' },
          steps: [
            { id: 'T4.rules', say: 'While you are in WLM: classification rules decide which class work lands in. Run the test bench once. Where does a TELLER transaction go?', target: 'changes.wlm',
              done: { id: 'noted', args: { kind: 'bench', ref: 'T4.rules' } }, hints: ['Choose CICS, enter TL10 under TN and select Classify. In the CLI, run bench CICS TN=TL10.'] },
            {
              id: 'T4.fix', say: 'Now the fix. Take DDFPRD out of DDFLIMIT, or delete the group: that is the real fix. Raising the maximum gets you through lunch and is a stopgap. Install and activate it now, as an emergency, or ride it out and take it to tomorrow\'s board meeting.', target: 'changes.wlm',
              done: CAP_RELIEVED_OR_RIDE,
              choice: { label: 'Ride it out', noteKind: 'choice', ref: 'ride' },
              hints: ['Remove DDFPRD from DDFLIMIT in the WLM editor. In the CLI, use SET_RESOURCE_GROUP with "classId":"DDFPRD" and "group":null.', 'Submit the change and install it, or ride it out.'],
            },
            { id: 'T4.cost', say: 'An emergency change costs trust, and this one is checked, so nothing rolls the dice today. A normal change waits for the briefing at six and costs nothing but the wait. In my day we rode it out and took it to the board. You decide.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'T5',
          at: { day: 1, time: '13:30' },
          steps: [
            { id: 'T5.recover', say: 'If the change went in, check the heat map and return to DELAY. The listed delay columns now account for DLY on DDFPRD period 1 on PROD2. If you rode it out, the campaign ends on its own.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Compare DLY with the delay columns again for DDFPRD period 1 on PROD2.'] },
            { id: 'T5.check', say: 'Tomorrow morning you make the change in the briefing, and the morning after you check it worked. Always check.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'T6',
          at: { day: 2, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          steps: [
            { id: 'T6.form', say: 'Tuesday\'s review, and your first RCA. Choose the 11:00 CARDAUTH incident that lists MOBILE under Same cause. One filing covers the campaign\'s affected services. Cards, Retail Banking, Teller and Payments can show DEPENDENCY in the reply because they waited on the same downstream Db2 work. We will follow MOBILE, where the cap showed up.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.mechanism', say: 'Mechanism: the resource and the way it failed. The CAP delay pin shows that the resource-group limit held DDFPRD, so the mechanism is CAPPING. ROUTING is also defensible: the work was held on one image.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.trigger', say: 'Trigger: what started it. The campaign multiplied mobile traffic by two and a half onto a class that was already capped, so the trigger is DEMAND_SURGE.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.evidence', say: 'Attach both DDFPRD pins. CAP delay shows what held the work. The CP ms/txn pin shows ended/s rose while CPU cost per transaction stayed near normal. That proves what set it off. A complete mechanism recipe earns full evidence points, and proving the trigger too makes the evidence strong.', done: { id: 'ack' }, hints: [] },
            { id: 'T6.file', say: 'File it. Read the reply line by line: accepted or not, proven or not, and each pin counted or explained.', done: { id: 'rcaFiled', args: { workload: 'MOBILE' } }, hints: ['Use the RCA form in the review.'] },
            { id: 'T6.draft', say: 'Last, the draft: pick one of three opportunities. Every evening you get to choose one.', done: { id: 'drafted' }, hints: ['The draft is at the bottom of the review.'] },
          ],
        },
      ],
    },
    {
      id: 'WED',
      day: 2,
      title: 'Wed 28 · The box',
      beats: [
        {
          id: 'W1',
          at: { day: 2, time: '06:00' },
          steps: [
            {
              id: 'W1.check', say: 'Did yesterday\'s change work? Open the Change Desk results and the active policy. A change is only done when the work is running without the cap.', target: 'changes.wlm',
              precondition: { id: 'ddfCapRelieved', args: { class: 'DDFPRD', reliefMax: 90 } },
              skipSay: 'Nothing to check: the cap is still on.', done: { id: 'ack' }, hints: ['The Requests results are under the Change Desk.'],
            },
            {
              id: 'W1.fix', say: 'You rode it out, so make the change now, in the briefing. Take DDFPRD out of DDFLIMIT, or delete the group: a normal change applies at 06:00 today and costs no trust.', target: 'changes.wlm',
              precondition: { id: 'ddfCapCapped', args: { class: 'DDFPRD', reliefMax: 90 } },
              skipSay: 'The cap is already off DDFPRD.', done: { id: 'ddfCapOut', args: { class: 'DDFPRD' } },
              hints: ['Remove DDFPRD from DDFLIMIT in the WLM editor.', 'Then install the policy.'],
            },
            {
              id: 'W1.raise', say: 'You raised the maximum instead of removing it. Raising a cap is a stopgap: the work will touch it again. Take DDFPRD out of DDFLIMIT properly, as a normal change at 06:00.', target: 'changes.wlm',
              precondition: { id: 'ddfCapStopgap', args: { class: 'DDFPRD', reliefMax: 90 } },
              skipSay: 'There is no raised maximum left to remove.', done: { id: 'ddfCapOut', args: { class: 'DDFPRD' } },
              hints: ['Remove DDFPRD from the group, then install the policy.'],
            },
            {
              id: 'W1.partition', say: 'Today the machine itself. Turn on Partition Data: it is PR/SM\'s view of the four images sharing one box, and we will need it at seven.', target: 'tab.analytics',
              done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'toolOwned', args: { tool: 'PARTITION_DATA' } }, { id: 'noted', args: { kind: 'choice', ref: 'ruth-partition' } }]) } },
              choice: { label: 'Ruth finds the money', noteKind: 'choice', ref: 'ruth-partition', trialTool: 'PARTITION_DATA' },
              hints: ['Analytics, then buy Partition Data with Insight.'],
            },
          ],
        },
        {
          id: 'W2',
          at: { day: 2, time: '07:00' },
          captureUndo: 'hardware',
          steps: [
            { id: 'W2.partition', say: 'Partition Data: one CPC, eight shared CPs, four images with their weights, logical CPs and share. Weight buys entitlement: PROD1 at 500 of 1,000 weight gets half of eight engines, whether or not it asks for them.', target: 'tab.reports', done: { id: 'ack' }, hints: ['RMF Reports, Partition Data.'] },
            {
              id: 'W2.polarity', say: 'Change Desk, LPARs and hardware, the HMC. Change DEVT\'s weight in the draft and watch the polarity preview. Vertical highs are engines that are really yours; lows are borrowed. Then discard the draft.', target: 'changes.hmc',
              done: { id: 'noted', args: { kind: 'polarity' } },
              hints: [
                'Open the HMC, then edit DEVT\'s CP weight. In the CLI, use `plan` to stage the edit and see the preview.',
                `Watch the VH/VM/VL counts. In the CLI, try \`plan '{"cmd":"change","req":{"label":"DEVT weight","commands":[{"kind":"SET_WEIGHT","lparId":"DEVT","pool":"CP","weight":250}]}}'\`, then use \`plan discard\`.`,
              ],
            },
            { id: 'W2.cpc', say: 'Monitor III CPC: logical and physical utilisation per partition, and its PR/SM delay reading. That delay is the share the machine gave you, before z/OS decides who runs. On a real system there is no such field: you infer it when average MVS utilisation sits above average CPU utilisation in SYSINFO.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Monitor III, the CPC view.'] },
            { id: 'W2.ziip', say: 'One line on the zIIP pool: Java and DDF can run on zIIPs, which are cheaper. When zIIP work has to run on a CP, PROCU shows it.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'W3',
          at: { day: 2, time: '08:00' },
          steps: [
            { id: 'W3.bill', say: 'Finance: the monthly budget, the bill to date, and the R4HA chart. Software is billed on the peak four-hour rolling average of the month, not the average. One bad afternoon sets the bill. Look where this month\'s peak is.', target: 'tab.finance', done: { id: 'ack' }, hints: ['Finance, then the R4HA chart.'] },
            { id: 'W3.r4ha', say: 'The console has the same gauge. Yesterday\'s campaign got close to the peak; the gauge shows how much room the month has left.', target: 'tab.console', done: { id: 'ack' }, hints: ['The R4HA gauge on the Ops Console.'] },
            { id: 'W3.dev', say: 'DEVT is uncapped, so its busy hours add to the peak. Dev is everyone\'s favourite thing to cap. It is also the developers\' whole day.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'W4',
          at: { day: 2, time: '12:28' },
          failFirstChange: true,
          failReason: 'HMC: image profile update rejected; retry',
          steps: [
            { id: 'W4.what', say: 'Same machine, less of it. Facilities says the CPC is running on reduced capacity. Check live Monitor III while the fault is active. The 12:30 Partition Data interval will capture it too.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Open Monitor III CPC or SYSINFO.'] },
            { id: 'W4.verdict', say: 'Is the box full, or is someone in the way? Capacity is when the processor is saturated and nothing displaceable is running. Priority is when less important work is using CPU the hurt work could have had. Look at CPC busy and at what is running at low importance.', done: { id: 'ack' }, hints: ['Monitor III CPC and the service-class rows.'] },
            {
              id: 'W4.response', say: 'Pick a response. Lower DEVT\'s weight or cap it in the HMC, hold discretionary batch, lower TSO\'s importance, or protect importance-1 work. Or ride it out while Facilities restores capacity.', target: 'changes.hmc',
              done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'undoPending', args: { scope: 'hardware' } }, { id: 'noted', args: { kind: 'choice', ref: 'ride-cooling' } }]) } },
              choice: { label: 'Ride it out', noteKind: 'choice', ref: 'ride-cooling' },
              hints: ['DEVT\'s weight is in the HMC.', 'A change made now, during the day, is an emergency: trust and failure risk are real.'],
            },
            {
              id: 'W4.fail', say: 'A failed change is information, not a disaster. The change board puts its reason in the results; read it, then submit it again.', target: 'changes.wlm',
              done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'scriptedFailed', args: { beat: 'W4' } }, { id: 'noted', args: { kind: 'choice', ref: 'ride-cooling' } }]) } },
              hints: ['The Requests results say why.'],
            },
            {
              id: 'W4.onoff', say: 'One more lever: On/Off CoD, temporary capacity billed for at least a day. For this brief fault, weigh a full day of charges against the time the fault will last.', done: { id: 'ack' }, hints: [],
            },
          ],
        },
        {
          id: 'W5',
          at: { day: 2, time: '12:50' },
          steps: [
            {
              id: 'W5.undo', say: 'Check that the machine is back, then take your temporary cap or weight change out. A live undo costs trust. If you leave it overnight, put it back in tomorrow\'s briefing.', target: 'changes.hmc',
              precondition: { id: 'undoPending', args: { scope: 'hardware' } },
              skipSay: 'You changed nothing this afternoon, so there is nothing to put back.', done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'undoDone', args: { scope: 'hardware' } }, { id: 'noted', args: { kind: 'choice', ref: 'leave-hardware' } }]) } },
              choice: { label: 'Leave it for tomorrow', noteKind: 'choice', ref: 'leave-hardware' },
              hints: ['Put the LPAR weight or cap back, and any policy change with it.'],
            },
            { id: 'W5.note', say: 'A temporary fix nobody removes is how you end up being the next person\'s DDFLIMIT. Write down what you changed and what puts it back.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'W6',
          at: { day: 3, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          steps: [
            { id: 'W6.form', say: 'Wednesday\'s review, RCA #2. Choose the noon RBANK incident. The same fault also affected Cards, Mobile and Payments, so the cases share one RCA.', done: { id: 'ack' }, hints: [] },
            { id: 'W6.which', say: 'Which resource? Was the machine full, or did something take the CPU? What started it?', done: { id: 'ack' }, hints: ['CPU Activity: the change reason is MACHINE.', 'Partition Data: same engines, less MSU per image.'] },
            // The game's CPC pin derives from SMF70CAI (z/OS 3.1 MVS SMF SA38-0667-60 PDF p.589, printed 561).
            {
              id: 'W6.pin', say: 'In Monitor III CPC, use Go to D3 12:30 and pin the game\'s capacity-adjusted reading. It supports both reduced capacity and the hardware fault.', target: 'tab.monitor',
              done: { id: 'pinned', args: { source: 'CPC', metric: 'CAPACITY_ADJ' } },
              hints: ['Monitor III, the CPC view. Type D3 12:30 in Go to and press Go.', 'Use the pin control on the "capacity adjusted" line.', 'In the CLI reference week, use pin CPC PROD2 CAPACITY_ADJ 654 for the 12:00–12:30 interval.'],
            },
            {
              id: 'W6.file', say: 'In Workload Activity for Wednesday 12:00–12:30, pin CPU delay and CP ms/txn for PROD1 DDFPRD period 2. The delay shows the mechanism\'s impact, and steady CPU cost supports the hardware trigger. Attach these and the CPC pin. If the answer is rejected, read the reply and try once more.',
              done: { id: 'rcaFiledToday' },
              hints: ['Use the RCA form in the review.'],
            },
            { id: 'W6.trust', say: 'One filing earns the group\'s trust reward, with some extra credit for each service that was affected.', done: { id: 'ack' }, hints: [] },
          ],
        },
      ],
    },
    {
      id: 'THU',
      day: 3,
      title: 'Thu 29 · Inside the subsystems',
      beats: [
        {
          id: 'H1',
          at: { day: 3, time: '06:00' },
          steps: [
            {
              id: 'H1.undo', say: 'Before anything else: yesterday\'s temporary change is still in. Put it back now, as a normal change at 06:00. This is the briefing I told you about.', target: 'changes.hmc',
              precondition: { id: 'undoPending', args: { scope: 'hardware' } },
              skipSay: 'Nothing was left in overnight.', done: { id: 'undoDone', args: { scope: 'hardware' } },
              hints: ['Restore the LPAR weight or cap you changed, and the policy if you touched it.'],
            },
            { id: 'H1.monthend', say: 'Month-end starts today: more traffic and a heavier night. Friday night the month closes and Finance writes the bill.', done: { id: 'ack' }, hints: [] },
            {
              id: 'H1.ask', say: 'Ask around before you dig. The CICS team changed something recently; ask them what. It costs a little time; the answer comes during office hours.', target: 'tab.inbox',
              done: { id: 'asked', args: { topic: 'CICS_CHANGES' } },
              hints: ['Inbox, Ask around.', 'Ask the CICS team whether anything changed recently.'],
            },
            {
              id: 'H1.cics', say: 'Turn on CICS monitoring (SMF 110): per-region dispatch, QR TCB and MXT waits. If Insight is short, I will find the money.', target: 'tab.analytics',
              done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'toolOwned', args: { tool: 'CICS_MON' } }, { id: 'noted', args: { kind: 'choice', ref: 'ruth-cics' } }]) } },
              choice: { label: 'Ruth finds the money', noteKind: 'choice', ref: 'ruth-cics', trialTool: 'CICS_MON' },
              hints: ['Analytics, buy CICS monitoring.'],
            },
            {
              id: 'H1.cf', say: 'And CF and DASD reports: a coupling-facility or disk problem can look like a CPU problem, and these are the views that tell them apart.', target: 'tab.analytics',
              done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'toolOwned', args: { tool: 'CF_DASD' } }, { id: 'noted', args: { kind: 'choice', ref: 'ruth-cf' } }]) } },
              choice: { label: 'Ruth finds the money', noteKind: 'choice', ref: 'ruth-cf', trialTool: 'CF_DASD' },
              hints: ['Analytics, buy CF Activity and DASD reports.'],
            },
          ],
        },
        {
          id: 'H2',
          at: { day: 3, time: '11:05' },
          captureUndo: 'cics',
          failFirstChange: true,
          failReason: 'Change board: a conflicting change is in flight; retry',
          steps: [
            { id: 'H2.where', say: 'Month-end puts CPU pressure on Cards and Mobile on PROD2. Check a red ticker before you decide whether to file an RCA. Our case is Retail Banking and Payments. Where are those CICS tasks waiting? Check SYSWKM or WFEX on PROD2.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Monitor III, SYSWKM or WFEX, the PROD2 regions.'] },
            { id: 'H2.wait', say: 'What are those CICS tasks waiting for? Open SMF 110 with CICS monitoring. MXT wait is up on PROD2 and the affected transactions have near-normal CPU and QR wait.', target: 'tab.reports', done: { id: 'ack' }, hints: ['RMF Reports, SMF analytics, CICS 110. In the CLI, use smf CICS.'] },
            { id: 'H2.why', say: 'A region has a storage limit. When in-flight tasks no longer fit, CICS stops starting new ones, so they queue for a slot even though MXT would allow more. More slots does not help when it is storage that is short.', done: { id: 'ack' }, hints: [] },
            {
              id: 'H2.fix', say: 'Pick a fix: recycle the PROD2 AORs, raise EDSALIM, lower MXT to what storage holds, or route the CICS work to PROD1. The recycle is immediate and leaves nothing behind. Routing that nobody remembers is how PROD1 ends up doing PROD2\'s job for a year.', target: 'changes.cics',
              done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'undoPending', args: { scope: 'cics' } }, { id: 'recycled', args: { lparId: 'PROD2' } }]) } },
              hints: ['Change Desk, Systems, CICS: EDSALIM and MXT.', 'Or Batch and operations: recycle the PROD2 AORs.'],
            },
            { id: 'H2.check', say: 'Look again: did it help? If you raised MXT and retail is still queued, the storage is still the wall. If you recycled, the regions are learning the leak again.', done: { id: 'ack' }, hints: ['The same two readings.'] },
          ],
        },
        {
          id: 'H3',
          at: { day: 3, time: '14:10' },
          steps: [
            {
              id: 'H3.undo', say: 'The CICS team has fixed the leak. If you raised EDSALIM, changed MXT or moved routing, put it back: storage is a budget the other regions share. Do it now as an emergency change, or in Friday\'s briefing.', target: 'changes.cics',
              precondition: { id: 'undoPending', args: { scope: 'cics' } },
              skipSay: 'The recycle left nothing behind, so there is nothing to undo.', done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'undoDone', args: { scope: 'cics' } }, { id: 'noted', args: { kind: 'choice', ref: 'leave-cics' } }]) } },
              choice: { label: 'Leave it for Friday', noteKind: 'choice', ref: 'leave-cics' },
              hints: ['Put the CICS settings and the routing back to their start-of-day values.'],
            },
            { id: 'H3.note', say: 'A recycle is a clean fix: it changes a region\'s memory, not its settings. That is why I like it.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'H4',
          at: { day: 3, time: '14:40' },
          grantTools: [{ id: 'DB2_ACCT', extraDays: 0 }, 'CF_DASD', 'SMF113'],
          steps: [
            { id: 'H4.db2', say: 'My cost centre covers any missing licences for the tour. The Db2 accounting loan (DB2_ACCT) runs until the day ends. Compare class 1 elapsed time, CPU per transaction and class 3 suspensions in SMF 101. Then check how many DBAT requests waited in Db2 statistics.', target: 'tab.reports', done: { id: 'ack' }, hints: ['RMF Reports, SMF analytics, Db2 101 and Db2 statistics. In the CLI, use smf DB2 and smf DB2_STATS. No Insight purchase needed today.'] },
            { id: 'H4.mq', say: 'Change Desk, Systems, MQ is open with the basic tools. Read the Payments queue depth and its maximum. The CLI status command shows the PAYMQ service level.', target: 'changes.mq', done: { id: 'ack' }, hints: ['Change Desk, Systems, MQ. In the CLI, find PAYMQ in status.'] },
            { id: 'H4.cf', say: 'Open RMF CF Activity with the CF Activity and DASD reports tool (CF_DASD). Compare synchronous service time on CF01 and CF02. A slow synchronous request can keep a CP busy waiting.', target: 'tab.reports', done: { id: 'ack' }, hints: ['RMF Reports, CF Activity. In the CLI, use report CF. My cost centre covers the tool if you do not own it.'] },
            { id: 'H4.dasd', say: 'The same CF_DASD tool opens DASD Activity. Compare response time, IOSQ and DISC per LCU. HyperPAV aliases are in Change Desk, Systems, DASD.', target: 'tab.reports', done: { id: 'ack' }, hints: ['RMF Reports, DASD Activity. In the CLI, use report DASD.'] },
            { id: 'H4.cpumf', say: 'Open CPU Measurement Facility counters in SMF analytics. My cost centre covers the SMF113 tool. Compare the L1 cache miss percentages across images. When work moves between engines, it can lose cache locality.', target: 'tab.reports', done: { id: 'ack' }, hints: ['RMF Reports, SMF analytics, SMF 113. In the CLI, use smf SMF113.'] },
          ],
        },
        {
          id: 'H5',
          at: { day: 4, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          steps: [
            { id: 'H5.form', say: 'Thursday\'s review, RCA #3. Choose the 11:00 RBANK incident on PROD2, the CICS case that includes Payments. The Cards and Mobile CPU cases and the overnight batch miss each need their own follow-up.', done: { id: 'ack' }, hints: [] },
            // RMF Report Analysis SC34-2665-60 PDF p.422 (printed 382) defines average device response time.
            {
              id: 'H5.pin', say: 'Before you file, check the disk lead from our tour. Compare LCU 10\'s response time before the leak and later that day. Pin the later reading. It barely changed, so keep it on the board for comparison and leave it off the RCA. A pin counts only when it is about the hurt work, its server or its host, inside the incident window, and notable against its own normal.', target: 'tab.reports',
              done: { id: 'pinnedFrom', args: { source: 'DASD' } },
              hints: ['In DASD Activity, compare LCU 10 at D4 09:30–10:00 and D4 13:00–13:30. In the later interval choose LCU 10 and device response time, then click Pin 10.'],
            },
            // CICS TS 6 CICS Statistics Reference PDF p.310 (printed 300) defines total SOS time.
            // CICS TS 6 Monitoring CICS PDF p.295 (printed 287) defines QR redispatch wait, and PDF p.253 (printed 245) defines transaction CPU time.
            {
              id: 'H5.file', say: 'Fill this one in yourself. What held the tasks up, and what started it?',
              done: { id: 'rcaFiledToday' },
              hints: [
                'In SMF analytics, open CICS monitoring (110) for D4 11:00–12:00. Check the region storage and transaction rows.',
                'For the task-slot mechanism, pin SOS time for CICSAOR2 and QR wait for both RBANK and PAYMQ. Each QR wait is under 5 ms per transaction.',
                'For the application error, reuse the SOS pin and pin RBANK\'s CPU vs baseline from that same hour. Attach all four CICS pins in the review.',
              ],
            },
            { id: 'H5.reply', say: 'The storage leak made the region run short on storage, so tasks queued for a slot. The SOS pin supports both the mechanism and the application error. Low QR redispatch wait on both services points away from a QR bottleneck and completes the slot-limit proof. Retail Banking\'s near-normal CPU per transaction completes the application-error proof.', done: { id: 'ack' }, hints: [] },
            { id: 'H5.draft', say: 'The draft: pick one opportunity, or skip it. Every evening you get to choose one.', done: { id: 'drafted' }, hints: ['The draft is at the bottom of the review.'] },
          ],
        },
      ],
    },
    {
      id: 'FRI',
      day: 4,
      title: 'Fri 30 · Nights and the long game',
      beats: [
        {
          id: 'F1',
          at: { day: 4, time: '06:00' },
          grantTools: ['CAP_PLANNER', 'WHAT_IF', 'ALERTS', 'AUTOMATION', 'AIOPS'],
          steps: [
            {
              id: 'F1.undo', say: 'Before anything else: yesterday\'s CICS settings are still changed. Put them back now, as a normal change at 06:00. A temporary fix is not a fix.', target: 'changes.cics',
              precondition: { id: 'undoPending', args: { scope: 'cics' } },
              skipSay: 'The recycle left nothing behind, so there is nothing to put back.', done: { id: 'undoDone', args: { scope: 'cics' } },
              hints: ['Restore the region settings and the routing to their start-of-day values.'],
            },
            { id: 'F1.tools', say: 'My last Friday. Capacity planner, What-if, Alerting rules, Automation and AIOps are on today, on my cost centre. They go when the month closes, so have a look at them now.', done: { id: 'ack' }, hints: [] },
            {
              id: 'F1.whatif', say: 'If we hadn\'t taken that cap out on Tuesday, what would today look like? Run the what-if with an empty basket and read the comparison: SLA hours, the batch end, the R4HA peak and the MLC estimate. It costs an engineer-hour.',
              done: { id: 'noted', args: { kind: 'whatif' } },
              hints: ['The briefing has the What-if button.', 'Run it as planned, with no extra changes.'],
            },
            { id: 'F1.planner', say: 'Capacity planner: the R4HA forecast with its widening bands. This is the conversation you will have with Finance in a few weeks.', target: 'tab.analytics', done: { id: 'ack' }, hints: ['Analytics, the planner chart.'] },
            { id: 'F1.projects', say: 'Change Desk, Projects: multi-day improvements. Threadsafe CICS, zIIP-enable Java, SQL tuning. They pay off in weeks, not hours. Booking one is optional: it would start Monday under your name, and it is not carried over.', target: 'changes.projects', done: { id: 'ack' }, hints: ['Change Desk, Projects.'] },
            { id: 'F1.alerts', say: 'Monitor III, Alerting rules: you can page yourself when a critical job abends, or when a PI crosses a line. A page at night costs the team its sleep; that is the price of being told.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Monitor III, then Alerting rules.'] },
          ],
        },
        {
          id: 'F2',
          at: { day: 4, time: '10:15' },
          steps: [
            { id: 'F2.card', say: 'PROD2 is still tight at month-end. For this case, follow the 09:00 Cards incident. An ad-hoc query on the BI thread is burning a CP. This one is yours. I am getting coffee.', target: 'tab.console', done: { id: 'ack' }, hints: ['The incidents panel names the service.'] },
            { id: 'F2.aiops', say: 'AIOps puts its top hypothesis on the incident card, with a confidence. It is right more often than it is wrong. That is not the same as right.', target: 'tab.console', done: { id: 'ack' }, hints: ['Read the hypothesis and its confidence on the card.'] },
            { id: 'F2.diag', say: 'PROCU: the ad-hoc work\'s IIPCP time is on PROD2\'s general CPs. There is no zIIP there, so zIIP-eligible Db2 time pays general rates. The machine is not short: one thread is taking CPU the rest of the work could have had. That is a priority story, not a capacity one.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Monitor III, PROCU.'] },
            {
              id: 'F2.fix', say: 'Stop it or shape it: cancel the thread from the card, or make a WLM change for the ad-hoc work. Either is a fair answer. The cancel costs hours and some Digital trust; the change lands on the handover back-out list. Or say you will let it run out.',
              // The card ends when the player cancels the thread, when a WLM change makes it tolerable and it runs
              // out, or when the player says they are done watching (design §5.5 F2: "no step tells the player which").
              done: { id: 'anyOf', args: { refs: JSON.stringify([{ id: 'cardEnded', args: { card: 'RUNAWAY' } }, { id: 'noted', args: { kind: 'choice', ref: 'let-runaway-run' } }]) } },
              choice: { label: 'Let it run out', noteKind: 'choice', ref: 'let-runaway-run' },
              hints: ['The card offers the cancel.', 'Or Change Desk, WLM: cap or lower the ad-hoc work for the day.'],
            },
            { id: 'F2.check', say: 'Look again: is the CP back? If you changed the policy, check the work is running in it; if you cancelled, the thread is gone and the BI end rate is flat again.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Monitor III, PROCU and the heat map.'] },
          ],
        },
        {
          id: 'F4',
          at: { day: 4, time: '18:00' },
          steps: [
            { id: 'F4.batch', say: 'If last night\'s batch missed six, start with month-end volume. In SMF 30 batch, read last night\'s critical path and compare initiator queue time with elapsed time. Tonight\'s chain is longer, so watch how much slack is left.', target: 'tab.reports', done: { id: 'ack' }, hints: ['RMF Reports, SMF analytics, batch (SMF 30).'] },
            { id: 'F4.classes', say: 'Check where the critical work can run and how many initiators it can reach. The current settings are in Routing and batch initiators.', target: 'changes.routing',
              done: { id: 'noted', args: { kind: 'batch-end', ref: 'F4.classes' } }, hints: ['Read the job classes in Batch & operations, then select Checked initiators. In the CLI, run batch-end.'] },
            { id: 'F4.tso', say: 'And TSO: the team\'s own goal. If TSO gets slow, everything we do takes longer, including the work that keeps the bank running.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'F5',
          at: { day: 4, time: '01:50' },
          steps: [
            { id: 'F5.page', say: 'That is the page. A critical job abended at 01:40 and operations will not restart it without you.', target: 'tab.console', done: { id: 'ack' }, hints: ['The batch panel shows the abended job.'] },
            { id: 'F5.diag', say: 'Which job, and how much slack is left before the six o\'clock deadline? Read the window before you touch it.', target: 'console.batch',
              done: { id: 'noted', args: { kind: 'batch-end', ref: 'F5.diag' } }, hints: ['Check the projection in the console Batch window, then select Checked batch window. In the CLI, run batch-end again.'] },
            {
              id: 'F5.restart', say: 'Find out why it abended before it abends again. Tonight, just restart it.', target: 'changes.ops',
              precondition: { id: 'cardStarted', args: { card: 'JOB_ABEND' } },
              skipSay: 'The abend card never started in this week.',
              done: { id: 'jobRestarted' },
              hints: ['The batch panel, the abended job, Restart.', 'A restarted job rejoins the critical path where it stopped.'],
            },
            { id: 'F5.auto', say: 'Automation: one rule can restart a critical job once when it abends. It can misfire, and it is still cheaper than waking you for a restart.', target: 'tab.monitor', done: { id: 'ack' }, hints: ['Monitor III, Automation rules.'] },
            { id: 'F5.night', say: 'Now let the night run. If batch still misses six after the restart, follow up on the critical job abend separately. The RCA lesson in the review is for the online query.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'F3',
          at: { day: 5, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          steps: [
            { id: 'F3.form', say: 'Friday\'s review, RCA #4. Choose the 09:00 CARDAUTH incident on PROD2 that you investigated this morning. Later Cards and Mobile CPU misses are separate month-end cases. This one is yours.', done: { id: 'ack' }, hints: [] },
            { id: 'F3.file', say: 'File it.', done: { id: 'rcaFiledToday' }, hints: [] },
            // WLMGL END/S, APPL and CPU delay are in RMF Report Analysis SC34-2665-60 PDF pp.530, 534, 540 (printed 490, 494, 500).
            { id: 'F3.reply', say: 'Read the reply, then check Workload Activity for D5 09:30–10:00 on PROD2. STCHI period 1 CPU delay shows the wait. DDFPRD period 2 APPL shows the competing work. Together they prove the priority mechanism. The same APPL spike and that row\'s steady ended/s prove the runaway trigger. The fix is the query or the policy.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'F6',
          at: { day: 5, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          steps: [
            { id: 'F6.bill', say: 'The month closed at midnight. Open its bill in Finance to see the peak R4HA, the hour that set it, the products, and the SCRT-style totals.', target: 'tab.finance',
              done: { id: 'noted', args: { kind: 'scrt', ref: 'F6.bill' } }, hints: ['Expand the closed month in Finance, Bills. In the CLI, run scrt.'] },
            {
              id: 'F6.peak', say: 'Read the peak from the bill itself: the hour that set it, and the work that was running then. If your week set it, say which hour and own it. If the 12th still holds it, your week did not move it, and that is a good week.',
              done: { id: 'ack' }, hints: ['The bill names the hour that set the peak.'],
            },
            { id: 'F6.monday', say: 'Next month\'s bill starts Monday. It is yours.', done: { id: 'ack' }, hints: [] },
          ],
        },
        {
          id: 'F7',
          at: { day: 5, time: '06:00' },
          when: { id: 'phase', args: { phase: 'REVIEW' } },
          handover: true,
          endRun: true,
          steps: [
            { id: 'F7.card', say: 'The week report card: the score, the RCAs you filed, the changes you made and the ones you took back out.', done: { id: 'ack' }, hints: [] },
            { id: 'F7.note', say: 'My handover note is in your inbox: what I learned, the three habits, what is still in, and what I never got round to. It is addressed to you; read it.', target: 'tab.inbox', done: { id: 'ack' }, hints: ['Inbox, Ruth\'s handover note.'] },
            { id: 'F7.notebook', say: 'My notebook is in the Codex now: one page per lesson, in my words. It stays with you after this week.', target: 'tab.codex', done: { id: 'ack' }, hints: ['Codex, Ruth\'s notebook.'] },
            { id: 'F7.unlocks', say: 'Two things from my desk are yours: the amber terminal and my pager. They are in the settings, and they are yours to keep.', done: { id: 'ack' }, hints: [] },
            { id: 'F7.end', say: 'Production is yours on Monday. The new-run screen is behind this one: start with Story, and take the corner tutorial. I will be on a beach.', done: { id: 'ack' }, hints: [] },
          ],
        },
      ],
    },
  ],
};
