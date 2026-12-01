import { EVIDENCE } from '../content/evidence';
import type { PinRequest } from '../game/evidence';
import type { ViewModel } from '../game/view';
import type { GameHandle } from './useGame';
import { Empty } from './Empty';

/** Small pin button next to a value: sends the locator; the worker reads the value itself. */
export function PinButton({ game, req, label }: { game: GameHandle | null; req: PinRequest; label: string }) {
  if (!game) return null;
  return (
    <button className="pin" title={`Pin as RCA evidence: ${label}`} aria-label={`Pin ${label}`} onClick={() => game.send({ type: 'PIN', req })}>
      📌
    </button>
  );
}

/** Pinned evidence, attachable to root-cause analyses at the end of the day. */
export function EvidenceBoard({ v, game }: { v: ViewModel; game: GameHandle }) {
  return (
    <div className="panel">
      <h3>Evidence board ({v.pins.length})</h3>
      {v.pins.length === 0 ? (
        <Empty>Pin values that explain an incident (📌 next to report values). Attach up to {EVIDENCE.perRca} to each root-cause analysis: evidence that points at the real cause earns extra points.</Empty>
      ) : (
        <ul className="diff">
          {[...v.pins].reverse().map((p) => (
            <li key={p.id}>
              <span>{p.text}</span>
              <button aria-label={`Unpin ${p.text}`} onClick={() => game.send({ type: 'UNPIN', id: p.id })}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
