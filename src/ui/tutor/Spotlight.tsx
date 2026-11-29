// The prologue's spotlight (PRO-03, docs/prologue-design.md §6.1, §11.4): opens the target's tab and Change Desk
// section, scrolls the target into view, moves focus to it and outlines it with a label. Advisory only: the outline
// and the dimming never take a click.
import { useEffect, useRef, useState } from 'react';
import type { Tab } from '../app/shortcuts';
import { anchorOf } from './anchors';

/** The anchor the spotlight shows: a step that waits for the player to open a tab points at that tab until it's open. */
export function spotlightTarget(target: string | null, opensTab: string | null, tab: Tab): string | null {
  if (opensTab && opensTab !== tab) return `tab.${opensTab}`;
  return target;
}

// Anchor ids are registry keys (letters, dots, colons, #), never quotes, so the selector needs no escaping.
const find = (id: string) => document.querySelector<HTMLElement>(`[data-tour="${id}"]`);

/** Open the target's Change Desk section (a closed `<details>` hides it, and another area does not render it at all).
 *  `askArea` is called only when the section is missing; the caller decides when asking again is allowed. */
function openSection(section: string | undefined, area: string | undefined, askArea: () => void): boolean {
  if (!section) return true;
  const d = find(`changes.${section}`);
  if (d instanceof HTMLDetailsElement && !d.open) d.open = true;
  // The Change Desk renders one area at a time; ask it for the section's area (PRO-05's HMC, CICS and MQ steps).
  if (!d && area) askArea();
  return d !== null;
}

export function Spotlight({ target, stepKey, tab, showTab }: { target: string | null; stepKey: string; tab: Tab; showTab: (t: Tab) => void }) {
  const anchor = target ? anchorOf(target) : null;
  const [rect, setRect] = useState<DOMRect | null>(null);
  // Bumped after asking the Change Desk for another area: the section does not exist until that render has happened.
  const [retry, setRetry] = useState(0);
  const focused = useRef('');
  // The area is requested once per target: the 200 ms update loop must not drag a player back out of the area a step's
  // own alternative lives in (W4's hold-batch and TSO rows, H2's recycle), while a new step may ask again.
  const areaAsked = useRef('');
  const onTabBar = !!target?.startsWith('tab.');

  // The spotlight's own navigation is not the player's, so it goes through the plain tab setter (no TUTOR_NOTE).
  useEffect(() => {
    if (anchor && !onTabBar && anchor.tab !== tab) showTab(anchor.tab);
  }, [anchor, onTabBar, tab, showTab]);

  // A passive effect, not a layout one: the area request has to reach the Change Desk's listener, which the page
  // registers in its own effect (a sibling earlier in the tree), and a layout effect would dispatch before it.
  useEffect(() => {
    if (!target || !anchor) {
      setRect(null);
      return;
    }
    const key = `${stepKey}|${target}`;
    // The desk is mounted only while its tab is open, so a request made before the tab switch lands nowhere: the key
    // includes the tab, and the first request after the desk mounts is the one that counts.
    const areaKey = `${key}|${tab}`;
    const askArea = () => {
      if (areaAsked.current === areaKey) return;
      areaAsked.current = areaKey;
      window.dispatchEvent(new CustomEvent('prologue:desk-area', { detail: anchor.area }));
    };
    if (!openSection(anchor.section, anchor.area, askArea) && anchor.section && anchor.area && retry < 10) setRetry((n) => n + 1);
    // The anchor may appear only after the Change Desk switches area, so focus is retried with the rect.
    const update = () => {
      openSection(anchor.section, anchor.area, askArea);
      const e = find(target);
      if (e && focused.current !== key) {
        focused.current = key;
        e.scrollIntoView?.({ block: 'start' });
        if (e.tabIndex < 0 && !e.hasAttribute('tabindex')) e.setAttribute('tabindex', '-1');
        e.focus({ preventScroll: true });
      }
      setRect(e ? e.getBoundingClientRect() : null);
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    // Layout shifts (a report loading, a section opening) move the target without a scroll or resize.
    const timer = window.setInterval(update, 200);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      window.clearInterval(timer);
    };
  }, [target, anchor, stepKey, tab, retry]);

  if (!anchor || !rect || rect.width === 0) return null;
  return (
    <div
      className="spotlight"
      aria-hidden="true"
      style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
    >
      <span className={`spotlight-label${rect.top < 32 ? ' below' : ''}`}>▶ {anchor.label}</span>
    </div>
  );
}
