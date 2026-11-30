// @vitest-environment jsdom
// PRO-03 (docs/prologue-design.md §11.4, §11.5 anchor test): every step target names an anchor in the registry, and in
// each test step's own state the spotlight brings its anchor on screen and moves focus to it, whichever tab the
// player was on.
import { readFileSync } from 'node:fs';
import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROLOGUE_SCENARIOS } from '../../src/content/packs';
import { PROLOGUE_REFERENCE } from '../../src/game/tutor/reference';
import { replayStates } from '../../src/game/tutor/replay';
import { tutorView } from '../../src/game/tutor/view';
import { buildView, type ViewModel } from '../../src/game/view';
import { Page, TabButtons } from '../../src/ui/app/Page';
import type { Tab } from '../../src/ui/app/shortcuts';
import { ANCHORS, anchorOf } from '../../src/ui/tutor/anchors';
import { Spotlight, spotlightTarget } from '../../src/ui/tutor/Spotlight';
import type { GameHandle } from '../../src/ui/useGame';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pack = PROLOGUE_SCENARIOS['midwest-prologue']!;
const rules = pack.game.prologue!;
const steps = rules.chapters.flatMap((c) => c.beats.flatMap((b) => b.steps));
const game = { history: [], basket: [], results: [], send: () => {}, setBasket: () => {} } as unknown as GameHandle;

/** The first state of the reference replay at which each targeted step is current. */
function stepStates(): Map<string, ViewModel> {
  const out = new Map<string, ViewModel>();
  for (const { run } of replayStates(PROLOGUE_REFERENCE)) {
    const s = tutorView(run, pack.game)?.step;
    if (s?.target && !out.has(s.id)) out.set(s.id, buildView(run, pack.scenario));
  }
  return out;
}

function Harness({ v, start }: { v: ViewModel; start: Tab }) {
  const [tab, setTab] = useState<Tab>(start);
  const s = v.tutor!.step!;
  return createElement(
    'div',
    null,
    createElement('div', { className: 'tabs' }, createElement(TabButtons, { v, tab, setTab })),
    createElement(Page, { v, game, tab, setTab }),
    createElement(Spotlight, { target: spotlightTarget(s.target, s.opensTab, tab), stepKey: s.id, tab, showTab: setTab }),
  );
}

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
});

describe('the spotlight does not fight the player (PRO-05)', () => {
  it('asks the Change Desk for a step target’s area once, not on every update tick (B3)', () => {
    vi.useFakeTimers();
    const areas: unknown[] = [];
    const onArea = (e: Event) => areas.push((e as CustomEvent).detail);
    window.addEventListener('prologue:desk-area', onArea);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => {
      act(() => root.unmount());
      container.remove();
      window.removeEventListener('prologue:desk-area', onArea);
      vi.useRealTimers();
    };
    const show = (stepKey: string) =>
      act(() => root.render(createElement(Spotlight, { target: 'changes.hmc', stepKey, tab: 'changes' as Tab, showTab: () => {} })));
    show('W4.response');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(areas).toEqual(['lpars']);
    // The player may switch to the area W4's own alternative lives in; the update loop must not drag them back.
    show('W4.response');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(areas).toEqual(['lpars']);
    // A new step may ask again.
    show('W5.note');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(areas).toEqual(['lpars', 'lpars']);
  });

  it('W6’s capacity pin points at the tab that has the control (B4)', () => {
    // The CPC capacity-adjusted pin lives in Monitor III CPC (src/ui/monitor/Cpc.tsx); RMF Reports has no such pin.
    const pin = steps.find((s) => s.id === 'W6.pin')!;
    expect(pin.target).toBe('tab.monitor');
    expect(anchorOf(pin.target!)!.tab).toBe('monitor');
  });
});

describe('prologue anchors (PRO-03)', () => {
  it('every step target names a registered anchor', () => {
    const missing = steps.filter((s) => s.target && !anchorOf(s.target)).map((s) => `${s.id} → ${s.target}`);
    expect(missing).toEqual([]);
  });

  it('every Change Desk section anchor is a Section id in the Change Desk', () => {
    const src = readFileSync('src/ui/Actions.tsx', 'utf8');
    const ids = new Set([...src.matchAll(/<Section id="([^"]+)"/g)].map((m) => m[1]));
    const sections = Object.values(ANCHORS).flatMap((a) => (a.section ? [a.section] : []));
    expect(sections.filter((s) => !ids.has(s))).toEqual([]);
  });

  it('a target on another tab: the spotlight opens that tab itself', () => {
    const [, v] = [...stepStates()][0]!;
    const step = { ...v.tutor!.step!, opensTab: null };
    const nv = { ...v, tutor: { ...v.tutor!, step } };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => {
      act(() => root.unmount());
      container.remove();
    };
    act(() => root.render(createElement(Harness, { v: nv, start: 'finance' })));
    act(() => {});
    const el = container.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    expect(el).not.toBeNull();
    expect(document.activeElement).toBe(el);
  }, 120_000);

  const states = stepStates();
  it('the reference log reaches every targeted step of the script (except the ones that route skips)', () => {
    // The reference removes the cap on Tuesday and recycles the AORs, so W1's two repair steps and H1/H3/F1's undo
    // steps never apply; W4.fail completes in the same pass as the successful retry, so it is never the current step.
    // Their targets are still registered (the first test).
    const skipped = new Set(['W1.fix', 'W1.raise', 'H1.undo', 'H3.undo', 'F1.undo', 'W4.fail']);
    expect([...states.keys()].sort()).toEqual(steps.filter((s) => s.target && !skipped.has(s.id)).map((s) => s.id).sort());
  });

  for (const [id, v] of states) {
    for (const start of ['console', 'finance'] as Tab[]) {
      it(`${id}: from the ${start} tab, the spotlight's anchor is on screen and focused`, () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);
        cleanup = () => {
          act(() => root.unmount());
          container.remove();
        };
        act(() => root.render(createElement(Harness, { v, start })));
        act(() => {});
        const s = v.tutor!.step!;
        // A step that waits for the player to open a tab points at that tab's button until it's open.
        const want = s.opensTab && s.opensTab !== start ? `tab.${s.opensTab}` : s.target!;
        const el = container.querySelector<HTMLElement>(`[data-tour="${want}"]`);
        expect(el, `[data-tour="${want}"]`).not.toBeNull();
        expect(el!.closest('details:not([open])')).toBeNull();
        expect(document.activeElement).toBe(el);
      });
    }
  }
});
