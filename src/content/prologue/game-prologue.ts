// The optional guided prologue, the shadow week (docs/prologue-design.md, BACKLOG list `prologue`). PRO-02 shipped the
// engine; PRO-03 the UI shell; PRO-04 the first two chapters, Ruth's flaw and Tuesday's campaign. The scenario is
// registered in `PROLOGUE_SCENARIOS`, never in `SCENARIOS` or `PACKS`, so goldens, bench, bots, sweeps and the balance
// gate never see it.
import type { Scenario } from '../../sim/core/scenario';
import { MIDWEST_GAME } from '../game-midwest';
import { MIDWEST } from '../scenarios';
import type { GameContent, PrologueRules } from '../types';
import { PROLOGUE_STARTING_COMMANDS } from './flaw';
import { prologueCost } from './cost';
import { PROLOGUE_CARDS, PROLOGUE_STORY } from './schedule';
import { PROLOGUE_SCRIPT } from './script';

/** Midwest's plant as is (§11.1); only the calendar moves: Monday the 26th of the month before Day 1. */
export const MIDWEST_PROLOGUE: Scenario = { ...MIDWEST, id: 'midwest-prologue', monthDayAtStart: 26 };

/** The engine's own test script: one chapter, two beats. PRO-04 shipped the real chapters above; this stays because
 *  the engine tests exercise beats at controlled times, not the content's. */
export const PROLOGUE_TEST_SCRIPT: PrologueRules = {
  trustFloor: 20,
  refilesPerRca: 1,
  putBackAttainmentPct: 50,
  chapters: [{
    id: 'MON',
    day: 0,
    title: 'Mon 26 · Shadow week',
    beats: [
      {
        id: 'M1',
        at: { day: 0, time: '06:00' },
        steps: [
          { id: 'M1.hello', say: 'Morning. This week you sit next to me; next Monday it is yours. Today we only watch.', done: { id: 'ack' }, hints: [] },
          {
            id: 'M1.console', say: 'Open the Console and find the PI heat map.', target: 'console.pi-heatmap',
            done: { id: 'noted', args: { kind: 'tab', ref: 'console' } },
            hints: ['Where would you look first to see who is waiting?', 'The Console tab.', 'Click Console, top left.'],
          },
        ],
      },
      {
        id: 'M2',
        at: { day: 0, time: '11:00' },
        steps: [
          { id: 'M2.peak', say: 'The mobile peak is building. Watch, do not touch.', done: { id: 'ack' }, hints: [] },
        ],
      },
    ],
  }],
};

export const MIDWEST_PROLOGUE_GAME: GameContent = {
  ...MIDWEST_GAME,
  // The cards stay Midwest's defs (footprints, truth, fixes) but only the schedule starts them.
  otherTeamChanges: undefined,
  startingFixes: undefined,
  story: PROLOGUE_STORY,
  // Five played days, and Friday's night is played inside day 4; the review after it is Saturday 06:00, where F7
  // ends the week. The day count is a fallback only (handover never taken).
  maxDays: 6,
  scheduledCards: PROLOGUE_CARDS,
  startingCommands: PROLOGUE_STARTING_COMMANDS,
  // The 1st–25th of the month before Day 1, seeded so the bill has a history (§8.4). FICTIONAL; no other pack sets it.
  startingCost: prologueCost(MIDWEST.products),
  prologue: PROLOGUE_SCRIPT,
};

/** The engine's test content: the same pack with the controlled two-beat script and neither the flaw nor the
 *  campaign, so an engine test starts from the plant as it is (the chapter tests own the content). */
export const MIDWEST_PROLOGUE_TEST_GAME: GameContent = {
  ...MIDWEST_PROLOGUE_GAME,
  prologue: PROLOGUE_TEST_SCRIPT,
  startingCommands: undefined,
  scheduledCards: [],
  startingCost: undefined,
};
