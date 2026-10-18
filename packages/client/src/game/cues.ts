import { useEffect, useRef } from 'react';
import type { GameEvent, GameView, PlayerId } from '@hexlands/engine';
import { play, type Cue } from '../ui/sound';
import { isMyTurn } from './rules';

const PRIORITY: Cue[] = ['victory', 'achievement', 'robber', 'trade', 'card', 'offer', 'build', 'roll'];

function cueFor(event: GameEvent, you: PlayerId | null, view: GameView): Cue | null {
  switch (event.type) {
    case 'rolled':
      return 'roll';
    case 'placed':
      return 'build';
    case 'robberMoved':
    case 'stole':
      return 'robber';
    case 'boughtDev':
    case 'playedDev':
    case 'monopoly':
    case 'yearOfPlenty':
      return 'card';
    case 'playerTrade':
    case 'bankTrade':
      return 'trade';
    case 'tradeOffered': {
      const offer = view.trades.find((t) => t.id === event.trade);
      return offer && offer.from !== you && (offer.to === 'anyone' || offer.to === you) ? 'offer' : null;
    }
    case 'longestRoad':
    case 'largestArmy':
      return event.player === null ? null : 'achievement';
    case 'knight':
    case 'improved':
      return 'build';
    case 'metropolis':
    case 'vpCardRevealed':
      return 'achievement';
    case 'barbarianAttack':
      return event.won ? 'achievement' : 'alert';
    case 'progressPlayed':
    case 'progressDrawn':
    case 'aqueduct':
      return 'card';
    case 'cityLost':
      return event.player === you ? 'alert' : null;
    case 'gameOver':
      return 'victory';
    default:
      return null;
  }
}

function loudest(cues: Cue[]): Cue | null {
  return PRIORITY.find((c) => cues.includes(c)) ?? null;
}

export function useGameCues(view: GameView) {
  const mine = isMyTurn(view);
  const owesDiscard = view.phase.kind === 'discard' && view.you !== null && Boolean(view.phase.pending[view.you]);
  const turnKey = mine ? view.turnNumber : null;
  const last = useRef({ turnKey, owesDiscard, logLength: view.log.length });

  useEffect(() => {
    const fresh = view.log.slice(last.current.logLength).map((e) => cueFor(e.event, view.you, view));
    const cue = loudest(fresh.filter((c): c is Cue => c !== null));
    if (cue) play(cue);
    if (turnKey !== null && turnKey !== last.current.turnKey) window.setTimeout(() => play('turn'), cue ? 250 : 0);
    if (owesDiscard && !last.current.owesDiscard) play('alert');
    last.current = { turnKey, owesDiscard, logLength: view.log.length };
  }, [view, turnKey, owesDiscard]);

  useEffect(() => {
    const base = document.title.replace(/^• /, '');
    document.title = mine && document.hidden ? `• ${base}` : base;
    const clear = () => {
      if (!document.hidden) document.title = document.title.replace(/^• /, '');
    };
    document.addEventListener('visibilitychange', clear);
    return () => document.removeEventListener('visibilitychange', clear);
  }, [mine, view.turnNumber]);
}
