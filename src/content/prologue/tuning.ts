// The prologue's tuning (PRO-02, PRO-04; docs/prologue-design.md §3.4, §8.1, §11.1). Every value here is FICTIONAL
// tuning unless it restates a model constant; the measurements behind them are in PROGRESS and PRO-04's PR.
import type { ResourceGroupDef } from '../../sim/wlm/types';

/** Ruth's rules: the trust floor, the refile allowance and the put-it-back line (§8.1, §6.4, §14 decision 6). */
export const PROLOGUE_TUNING = {
  // FICTIONAL: high enough that no prologue day can end near a loss; the week's trust still moves visibly.
  trustFloor: 20,
  refilesPerRca: 1,
  // FICTIONAL: "breaks the system badly" (§6.4): an SLA hour this far down is no tuning slip.
  putBackAttainmentPct: 50,
} as const;

/**
 * The flaw Ruth leaves: a type 2 resource-group cap on DDFPRD, 50 % of each image's entitlement (§3.4).
 *
 * FICTIONAL, tuned by the set of runs it produces (PRO-04 measured, seed 12, normal):
 * - Tuesday's `CAMPAIGN` (MOBILE rate ×2.5, 11:00–13:00) pushes DDFPRD into the cap: WLMGL shows CAP delay 24–35 %
 *   of samples and MOBILE breaks its SLA with a CAPPING verdict caused by `CAMPAIGN@1`;
 * - Monday is a normal day on the reference week (seed 12; every new prologue uses that seed): no incident, and the
 *   cap does not bind (Monday's lunch response time is the same with and without it), so the mobile peaks fit.
 * The design's "Monday runs warm with CAP delay" cannot be had with a binding cap at all: a cap that delays DDFPRD
 * on Monday also opens a CARDAUTH CPU_PRIORITY incident in the same hour (measured at 46–49 % on seeds 3, 6, 7, 12),
 * because capping DDF changes which work the shared CEC's PROD2 share carries. Monday's quiet is a property of the
 * reference week, not of every seed (seed 7 opens that Cards incident even at 50 %); Monday's lesson is "nothing has
 * complained yet", and Tuesday's campaign is what makes the cap visible (§11.5 tuning order).
 */
export const DDF_LIMIT: ResourceGroupDef = { id: 'DDFLIMIT', type: 2, min: null, max: 50 };

/** Tuesday's forewarned campaign (the existing `CAMPAIGN` card, §5.2 T3): 11:00 for two hours. */
export const CAMPAIGN_AT = { day: 1, at: '11:00', durationHours: 2 } as const;
// FICTIONAL: a brief fault across the 12:30 report boundary. The live lesson and the closed report both see the
// capacity loss while the reference services have time to recover before the next hour.
export const POWER_CAP_AT = { day: 2, at: '12:27', durationHours: 4 / 60 } as const;
/** Thursday's CICS storage leak (§5.4 H2): the card's own four hours on the PROD2 AORs, from 10:00. */
export const CICS_SOS_AT = { day: 3, at: '10:00' } as const;
/** Friday's runaway (§5.5 F2): the card's own five hours, from 09:30; the beat opens at 10:15, when it is visible. */
export const RUNAWAY_AT = { day: 4, at: '09:30' } as const;
/** Friday night's critical job abend (§5.5 F5): 01:40 is after midnight, so it belongs to Friday's night (the card's
 *  startHour 21:00–02:00); the beat opens at 01:50, once the page has happened. */
export const JOB_ABEND_AT = { day: 4, at: '01:40' } as const;
