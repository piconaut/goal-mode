// The prologue's scripted cards (PRO-04, docs/prologue-design.md §3.4, §5.2, §11.1): the existing Midwest `EventDef`s
// at fixed times, so their footprints, announcements, fixes and RCA truth are unchanged. Only the schedule is ours.
import type { ScheduledCard } from '../types';
import type { ScriptedBeat } from '../events/midwest-events';
import { CAMPAIGN_AT, CICS_SOS_AT, JOB_ABEND_AT, POWER_CAP_AT, RUNAWAY_AT } from './tuning';

/** The campaign's inbox warning arrives Monday morning (M1), so the card's own is silenced: a scheduled card is
 *  drawn at the end of the day before, which would say "today" on Monday evening (§5.1 M1). */
const FOREWARNING =
  'Digital: "Heads up, marketing is pushing a mobile promo tomorrow. Could be big. Mostly phones."';

/** Tuesday's marketing campaign: forewarned Monday, MOBILE rate ×2.5 for two hours. Wednesday's facilities fault and
 *  Thursday's CICS storage leak are the existing cards at fixed times; their announcements (or absence) stay theirs. */
export const PROLOGUE_CARDS: ScheduledCard[] = [
  { card: 'CAMPAIGN', ...CAMPAIGN_AT, forewarning: null },
  { card: 'POWER_CAP', ...POWER_CAP_AT, forewarning: null },
  { card: 'CICS_SOS', ...CICS_SOS_AT, forewarning: null },
  { card: 'RUNAWAY', ...RUNAWAY_AT, forewarning: null },
  { card: 'JOB_ABEND', ...JOB_ABEND_AT, forewarning: null },
];

/** Monday's inbox: the forewarning the player is meant to remember (M1 step 2). */
export const PROLOGUE_STORY: ScriptedBeat[] = [
  { day: 0, id: 'CAMPAIGN_FOREWARNING', from: 'Digital', title: 'For tomorrow', body: FOREWARNING },
];
