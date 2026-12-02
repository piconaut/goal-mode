// The prologue's step engine (PRO-02, docs/prologue-design.md §6.2, §11.2–§11.3). Beats are stop ticks: `advance`
// stops the clock when the next beat is due, and the beat's steps complete as their predicates hold, however the
// player gets there. Pure functions over `RunState.tutor`; the sim never sees any of it.
import type { PrologueRules, TutorBeat, TutorStep } from '../../content/types';
import { tickOfPlayedHour } from '../../sim/core/clock';
import { TICKS_PER_DAY } from '../../sim/core/units';
import { hourOfText } from '../run/events';
import type { RunState, TutorState } from '../types';
import { holds } from './predicates';
import { captureUndo } from './undo';
import { handoverNote } from './handover';
import { grantToolTrial } from '../tools';
import { msg } from '../run/shared';

export const newTutor = (): TutorState => ({
  chapter: 0, beat: -1, step: 0, done: [], hintsUsed: 0, hintRung: 0, refiles: {}, notes: [], undoBase: null, scriptedFailures: [], appliedTicks: {},
});

/** Every beat in script order, with its chapter's index. */
export const beatsOf = (rules: PrologueRules): { chapter: number; beat: TutorBeat }[] =>
  rules.chapters.flatMap((c, chapter) => c.beats.map((beat) => ({ chapter, beat })));

/** The tick a beat's `at` names (its played day plus the wall-clock time), or null for a pure condition beat. */
export const beatTick = (beat: TutorBeat): number | null =>
  beat.at ? beat.at.day * TICKS_PER_DAY + tickOfPlayedHour(hourOfText(beat.at.time)) : null;

/** The current beat and step, or null before the first beat and after the script. */
export function currentStep(run: RunState, rules: PrologueRules): { beat: TutorBeat; step: TutorStep | null; chapter: number } | null {
  const t = run.tutor;
  if (!t || t.beat < 0) return null;
  const b = beatsOf(rules)[t.beat];
  if (!b) return null;
  return { beat: b.beat, step: b.beat.steps[t.step] ?? null, chapter: b.chapter };
}

/**
 * The beat due at the clock's current tick, if any: the first later timed beat whose tick has come, or the next beat
 * when it is a condition beat whose condition holds at an hour boundary (and its `at`, if any, has come). Entering a
 * later beat skips the ones between, so a condition that never came cannot hold the script.
 */
export function dueBeat(run: RunState, rules: PrologueRules, atHourBoundary: boolean): number | null {
  const t = run.tutor;
  if (!t) return null;
  const beats = beatsOf(rules);
  const tick = run.sim.tick;
  for (let j = t.beat + 1; j < beats.length; j++) {
    const b = beats[j]!.beat;
    const at = beatTick(b);
    if (!b.when) {
      if (at !== null && at <= tick) return j;
      return null;
    }
    if (j === t.beat + 1 && atHourBoundary && (at === null || at <= tick) && holds(run, b.when)) return j;
  }
  return null;
}

/** Make beat `index` current and complete whatever of it already holds. */
export function enterBeat(run: RunState, rules: PrologueRules, index: number): RunState {
  const t = run.tutor!;
  const beats = beatsOf(rules);
  const skipped = beats.slice(t.beat + 1, index).flatMap((b) => b.beat.steps.map((s) => `skipped:${s.id}`));
  const rest = currentStep(run, rules)?.beat.steps.slice(t.step).map((s) => `skipped:${s.id}`) ?? [];
  const beat = beats[index]!.beat;
  // A lesson's undo base is the configuration at the beat that opens before its changes (W2, H2): capture it once.
  const undoBase = beat.captureUndo ? { ...(t.undoBase ?? {}), ...captureUndo(run, beat.captureUndo) } : t.undoBase;
  const tutor: TutorState = { ...t, beat: index, step: 0, hintRung: 0, chapter: beats[index]!.chapter, done: [...t.done, ...rest, ...skipped], undoBase };
  // Ruth lends the tools before the beat's first step.
  const lent = (beat.grantTools ?? []).reduce((r, tool) =>
    typeof tool === 'string' ? grantToolTrial(r, tool) : grantToolTrial(r, tool.id, tool.extraDays), run);
  // The handover's note is written when its beat opens, so the player reads it, not a summary of it (§5.5 F7).
  const noted = beat.handover ? msg(lent, 'Ruth', 'Handover notes', handoverNote(lent)) : lent;
  return progressTutor({ ...noted, tutor }, rules);
}

/** Complete the current beat's steps while their predicates hold; skip a step whose precondition does not hold *as it
 *  starts* (§6.2). The precondition is judged once, when the step becomes current: a step like an undo must not turn
 *  into a skip merely because the player has just done what it asked. */
export function progressTutor(run: RunState, rules: PrologueRules): RunState {
  let t = run.tutor;
  if (!t || t.beat < 0) return run;
  const beat = beatsOf(rules)[t.beat]?.beat;
  if (!beat) return run;
  while (t.step < beat.steps.length) {
    const s: TutorStep = beat.steps[t.step]!;
    const r = { ...run, tutor: t };
    const fresh = t.enteredStep !== s.id;
    if (fresh && s.precondition && !holds(r, s.precondition)) {
      t = { ...t, step: t.step + 1, hintRung: 0, done: [...t.done, `skipped:${s.id}`] };
      continue;
    }
    if (holds(r, s.done)) {
      t = { ...t, step: t.step + 1, hintRung: 0, done: [...t.done, s.id] };
      continue;
    }
    if (fresh) t = { ...t, enteredStep: s.id };
    break;
  }
  const next = t === run.tutor ? run : { ...run, tutor: t };
  // The handover ends the shadow week when its last step completes (§5.5 F7): the run becomes the VICTORY the end
  // screen shows, and the worker records the career reward once.
  if (beat.endRun && t.step >= beat.steps.length && next.phase !== 'VICTORY')
    return { ...next, phase: 'VICTORY', endReason: rules.end?.reason ?? 'The shadow week is over.' };
  return next;
}

/** Next (a read-only step) or Skip step: the current step completes, skipped unless it waits for Next. */
export function tutorAck(run: RunState, rules: PrologueRules): { run: RunState; ok: boolean; message: string } {
  const cur = currentStep(run, rules);
  if (!cur?.step) return { run, ok: false, message: 'Nothing to acknowledge: no step is waiting.' };
  const s = cur.step;
  const t = run.tutor!;
  const id = s.done.id === 'ack' ? s.id : `skipped:${s.id}`;
  const next = progressTutor({ ...run, tutor: { ...t, step: t.step + 1, hintRung: 0, done: [...t.done, id] } }, rules);
  return { run: next, ok: true, message: s.done.id === 'ack' ? 'Next.' : `Skipped step ${s.id}.` };
}

/** Navigation the UI reports (a tab, a Codex entry, a report interval): recorded, then the steps re-checked. */
export function tutorNote(run: RunState, rules: PrologueRules, kind: string, ref: string): RunState {
  const t = run.tutor;
  if (!t) return run;
  // A choice that lends a tool puts it on Ruth's cost centre for a few days (a trial, §8.2), then records the choice.
  const choice = currentStep(run, rules)?.step?.choice;
  const lent = choice && choice.noteKind === kind && choice.ref === ref && choice.trialTool ? grantToolTrial(run, choice.trialTool) : run;
  return progressTutor({ ...lent, tutor: { ...t, notes: [...t.notes, { kind, ref, tick: run.sim.tick }] } }, rules);
}

/** The next rung of the current step's hint ladder (§6.3). Past the last rung the last one repeats, uncounted. */
export function tutorHint(run: RunState, rules: PrologueRules): { run: RunState; ok: boolean; message: string } {
  const s = currentStep(run, rules)?.step;
  if (!s || s.hints.length === 0) return { run, ok: false, message: 'No hint for this step.' };
  const t = run.tutor!;
  const rung = Math.min(t.hintRung, s.hints.length - 1);
  const fresh = t.hintRung < s.hints.length;
  const tutor = fresh ? { ...t, hintRung: t.hintRung + 1, hintsUsed: t.hintsUsed + 1 } : t;
  return { run: { ...run, tutor }, ok: true, message: s.hints[rung]! };
}

/** The prologue's text for the CLI and tests: the chapter, beat and step counter, the step's words and target. */
export function tutorText(run: RunState, rules: PrologueRules): string {
  const cur = currentStep(run, rules);
  if (!run.tutor) return 'Not a prologue run.';
  if (!cur) return run.tutor.beat < 0 ? 'Ruth: waiting for the first beat.' : 'The script is finished.';
  const chapter = rules.chapters[cur.chapter]!;
  const where = `${chapter.title} · beat ${cur.beat.id}`;
  if (!cur.step) return `${where}: all steps done; the clock runs to the next beat.`;
  return `${where} · ${run.tutor.step + 1}/${cur.beat.steps.length}\nRuth: ${cur.step.say}${cur.step.target ? `\ntarget: ${cur.step.target}` : ''}${cur.step.done.id === 'ack' ? '\n(tutor ack to continue)' : '\n(do the step; tutor ack skips it)'}`;
}
