// Pager chime on each new incident and a faint tick each sim hour. Ruth's pager is a second cue, unlocked by finishing
// the shadow week (PRO-06, design §8.3). Split from `App.tsx` (CL-38).

import { useEffect, useRef } from 'react';
import type { ViewModel } from '../../game/view';
import { hourTick, pagerChime, ruthPager } from '../sound';
import { usePrologueFlag } from '../tutor/prologueFlag';
import { useStored } from '../useStored';

type Mode = 'off' | 'chime' | 'pager';
type Stored = Mode | 'on';

/** Pager chime on each new incident and a faint tick each sim hour; off until the player turns it on. After the
 *  shadow week, Ruth's pager joins the cycle. An older stored `on` is the default chime. */
export function SoundToggle({ v }: { v: ViewModel }) {
  const [stored, setSound] = useStored<Stored>('goalmode.sound', 'off');
  const [flag] = usePrologueFlag();
  const unlocked = flag === 'done';
  const raw: Mode = stored === 'on' ? 'chime' : stored;
  const mode: Mode = raw === 'pager' && !unlocked ? 'chime' : raw;
  const next: Mode = stored === 'on' ? 'off' : mode === 'off' ? 'chime' : mode === 'chime' ? (unlocked ? 'pager' : 'off') : 'off';
  const lastIncident = useRef<number | null>(null);
  const lastHour = useRef<number | null>(null);
  const newestId = v.incidents.at(-1)?.id ?? 0;
  const hour = Math.floor((v.day * v.ticksPerDay + v.tickOfDay) / 360);
  useEffect(() => {
    if (mode !== 'off' && lastIncident.current !== null && newestId > lastIncident.current) {
      if (mode === 'pager') ruthPager();
      else pagerChime();
    }
    lastIncident.current = newestId;
  }, [newestId, mode]);
  useEffect(() => {
    if (mode !== 'off' && v.phase === 'LIVE' && lastHour.current !== null && hour !== lastHour.current) hourTick();
    lastHour.current = hour;
  }, [hour, mode, v.phase]);
  return (
    <button
      style={{ marginLeft: 'auto' }}
      aria-pressed={mode !== 'off'}
      title="Pager chime on incidents, tick each hour"
      onClick={() => setSound(next)}
    >
      {mode === 'off' ? '🔕 muted' : mode === 'pager' ? '📟 pager' : '🔔 sound'}
    </button>
  );
}
