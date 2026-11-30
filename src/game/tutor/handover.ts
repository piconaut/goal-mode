// Ruth's handover note (PRO-06, docs/prologue-design.md §3.2, §5.5 F7): what she learned, the three habits, the
// back-out list computed from the run against the canonical Day 1 state, and the deliberately vague things she never
// got round to. Pure; the engine writes it to the inbox when the handover beat opens.
import { packOf } from '../../content/packs';
import type { RunState } from '../types';
import { backoutList } from './backout';

/** The note's body: four paragraphs, the back-out list in the third. */
export function handoverNote(run: RunState): string {
  const list = backoutList(run, packOf(run.scenarioId).scenario);
  const still = list.length
    ? `These are still in from this week: ${list.join('; ')}. They are under my name and I will not be here to own them, so operations are backing them out tonight. If they were right, take them to the board on Monday under yours.`
    : 'Nothing left in. Good.';
  return [
    'What I learned in thirty years: the plant does not care how hard you work, only what you left in it. Read the room before you touch anything, and let the quiet days stay quiet.',
    'Three habits. Look before you touch. Check every change the next morning. Take your temporary changes back out.',
    still,
    'Things I never got round to: the reporting granularity is poor, and development has more processors than it needs. Someone will ask you about both.',
  ].join('\n\n');
}
