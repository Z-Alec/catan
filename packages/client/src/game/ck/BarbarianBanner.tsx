import { useEffect, useRef, useState } from 'react';
import type { GameView } from '@hexlands/engine';
import { PlayerName, peopleFromView } from '../../ui/people';
import type { BarbarianOutcome } from '../describe';

const BANNER_MS = 6500;

type Shown = { outcome: BarbarianOutcome; key: number };

function latestAttack(view: GameView, from: number): Shown | null {
  for (let i = view.log.length - 1; i >= from; i--) {
    const event = view.log[i]!.event;
    if (event.type === 'barbarianAttack') return { outcome: event, key: i };
  }
  return null;
}

export function BarbarianBanner({ view }: { view: GameView }) {
  const seen = useRef(view.log.length);
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    const fresh = latestAttack(view, seen.current);
    seen.current = view.log.length;
    if (!fresh) return;
    setShown(fresh);
    const id = window.setTimeout(() => setShown(null), BANNER_MS);
    return () => window.clearTimeout(id);
  }, [view]);

  if (!shown) return null;
  const { outcome } = shown;
  const people = peopleFromView(view);
  const lost = outcome.losers.length > 0;
  return (
    <div className={`barbarian-banner${outcome.won ? ' held' : ' fell'}`} role="status" onClick={() => setShown(null)}>
      <strong>{outcome.won ? 'The island holds!' : 'The barbarians win'}</strong>
      <span>
        Strength {outcome.strength} against {outcome.defense} knight ranks.
      </span>
      {outcome.won && outcome.defender && (
        <span>
          <PlayerName id={outcome.defender} people={people} /> is Defender of the island (+1 VP).
        </span>
      )}
      {outcome.won && !outcome.defender && (
        <span>{outcome.defense === 0 ? 'No knight stood guard, so nobody is rewarded.' : 'Top defenders tied and each draws a progress card.'}</span>
      )}
      {!outcome.won && lost && (
        <span>
          {outcome.losers.map((id, i) => (
            <span key={id}>
              {i > 0 && (i === outcome.losers.length - 1 ? ' and ' : ', ')}
              <PlayerName id={id} people={people} />
            </span>
          ))}{' '}
          {outcome.losers.length === 1 ? 'loses' : 'lose'} a city.
        </span>
      )}
      {!outcome.won && !lost && <span>No plain city stood to fall.</span>}
    </div>
  );
}
