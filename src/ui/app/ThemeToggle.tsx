// System, dark, light and 3270 green screen; styles.css keys the palette off `data-theme` on <html>.
// Split from `App.tsx` (CL-38).

import { useEffect } from 'react';
import { useStored } from '../useStored';
import { usePrologueFlag } from '../tutor/prologueFlag';

type Theme = 'system' | 'dark' | 'light' | '3270' | 'amber';
const BASE: Theme[] = ['system', 'dark', 'light', '3270'];

/** System → dark → light → 3270 green screen, then Ruth's amber terminal once the shadow week is finished; styles.css
 *  keys the palette off `data-theme` on <html>. */
export function ThemeToggle() {
  const [theme, setTheme] = useStored<Theme>('goalmode.theme', 'system');
  const [flag] = usePrologueFlag();
  const order = flag === 'done' ? [...BASE, 'amber' as Theme] : BASE;
  const current: Theme = order.includes(theme) ? theme : 'system';
  const next = order[(order.indexOf(current) + 1) % order.length]!;
  useEffect(() => {
    const root = document.documentElement;
    if (current === 'system') delete root.dataset.theme;
    else root.dataset.theme = current;
  }, [current]);
  return (
    <button title="Colour theme (click to change)" aria-label={`Theme: ${current}`} onClick={() => setTheme(next)}>
      {current === 'system' ? '◐ auto' : current === 'dark' ? '● dark' : current === 'light' ? '○ light' : current === '3270' ? '▮ 3270' : '▤ amber'}
    </button>
  );
}
