// The prologue's seeded month-to-date cost state: the 1st–25th of the month before Day 1 (PRO-05, §8.4).
// Every value here is FICTIONAL: a plausible monthly shape, not a replay of anything. The peak is tuned by the runs
// it produces (PRO-05 measured on seed 12): a little below the 1037.9 MSU that Tuesday's campaign afternoon reaches
// with the cap removed early, and a little above the 1036.7 MSU that a quiet Monday–Wednesday reaches. The window is
// only about 1 MSU (0.1 %), so the seed holds the capped Tuesday and the quiet midweek but the month-end days later
// move it in every route (F6's lesson). The month closes at Friday's midnight through the existing `closeMonth` (§11.1).
import type { CostState, ProductPeak } from '../../sim/cost/mlc';
import type { ProductDef } from '../pricing';
import { tickOfPlayedHour } from '../../sim/core/clock';
import { TICKS_PER_DAY } from '../../sim/core/units';

/** FICTIONAL peak 4HRA MSU per product, on the 12th at 14:00. */
const SEED_PEAK: Record<string, number> = { ZOS: 1037, DB2: 1024, CICS: 990, MQ: 990 };

/** FICTIONAL share of each product's peak by LPAR, from the measured peak hour of the midweek campaign. */
const SEED_SPLIT: Record<string, Record<string, number>> = {
  ZOS: { PROD1: 0.4006, PROD2: 0.4972, DEVT: 0.0895, SYSP: 0.0127 },
  DB2: { PROD1: 0.4057, PROD2: 0.5038, DEVT: 0.0906 },
  CICS: { PROD1: 0.5838, PROD2: 0.4162 },
  MQ: { PROD1: 0.5838, PROD2: 0.4162 },
};

const DAYS = 25;

/** The calendar weekday of a day of the month (the 26th, Day 1, is a Monday). */
const weekday = (dom: number): number => (((dom - 26) % 7) + 7) % 7;

/** FICTIONAL business-day shape, 1 at 14:00 on a weekday. */
function shape(dom: number, hour: number): number {
  const workday = [0.46, 0.4, 0.36, 0.35, 0.36, 0.42, 0.6, 0.8, 0.9, 0.93, 0.95, 0.97, 0.98, 0.99, 1, 0.96, 0.93, 0.88, 0.78, 0.68, 0.6, 0.56, 0.52, 0.48][hour]!;
  // The month builds to a mid-month high and eases off; weekends are quiet.
  const trend = 1 - 0.15 * Math.abs(dom - 12) / 24;
  const weekend = weekday(dom) >= 5 ? 0.55 : 1;
  return workday * trend * weekend;
}

/** FICTIONAL monthly state: an hourly sample per product for the 1st–25th, and the month's peak on the 12th. */
export function prologueCost(products: readonly ProductDef[]): CostState {
  const peaks: ProductPeak[] = [];
  const hourly: Record<string, number[]> = {};
  const usage: Record<string, number> = {};
  for (const p of products) {
    const peak = SEED_PEAK[p.id] ?? 0;
    const values: number[] = [];
    let max = 0;
    for (let dom = 1; dom <= DAYS; dom++) {
      for (let hour = 0; hour < 24; hour++) {
        const v = peak * shape(dom, hour);
        values.push(Math.round(v * 10) / 10);
        max = Math.max(max, v);
      }
    }
    // Rescale so the month's highest sample is the tuned peak on the 12th at 14:00, and the shape is unchanged.
    const scale = max > 0 ? peak / max : 0;
    const scaled = values.map((v) => Math.round(v * scale * 10) / 10);
    hourly[p.id] = scaled;
    usage[p.id] = Math.round(scaled.reduce((a, v) => a + v, 0));
    const byLpar = Object.fromEntries(Object.entries(SEED_SPLIT[p.id] ?? {}).map(([id, f]) => [id, Math.round(peak * f * 10) / 10]));
    peaks.push({
      product: p.id,
      peakMsu: peak,
      // The 12th counted from the month's 1st, which is what a tick means to the clock; `peakLabel` is what the Finance
      // tab and the SCRT report show, because the run's own tick 0 is the 26th.
      peakTick: 11 * TICKS_PER_DAY + tickOfPlayedHour(14),
      peakLabel: 'the 12th, 14:00',
      peakByLpar: byLpar,
    });
  }
  // `seededHours` dates the samples for the Finance chart: the 1st–25th are calendar days, not played hours.
  return { month: 0, peaks, hourly, usage, usageHours: DAYS * 24, seededHours: DAYS * 24, bills: [] };
}
