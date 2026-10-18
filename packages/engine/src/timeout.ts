import { runAction } from './apply.js';
import { bundleFromCards, cardsInHand } from './cards.js';
import { legalPlacements } from './hints.js';
import { pick, shuffleInPlace } from './rng.js';
import { currentPlayer } from './rules.js';
import type { Action, GameState, Phase, PlayerId, TurnTimer } from './types.js';

type TimedTimer = Exclude<TurnTimer, 'off'>;
type TimerBucket = 'setup' | 'turn' | 'robber' | 'discard';

const SECONDS: Record<TimerBucket, Record<TimedTimer, number>> = {
  setup: { slow: 60, normal: 45, fast: 30 },
  turn: { slow: 120, normal: 90, fast: 60 },
  robber: { slow: 45, normal: 30, fast: 20 },
  discard: { slow: 30, normal: 30, fast: 30 },
};

const BUCKET: Partial<Record<Phase['kind'], TimerBucket>> = {
  setup: 'setup',
  preRoll: 'turn',
  main: 'turn',
  roadBuilding: 'turn',
  moveRobber: 'robber',
  steal: 'robber',
  discard: 'discard',
};

export function turnSeconds(state: GameState): number | null {
  const timer = state.settings.turnTimer;
  const bucket = BUCKET[state.phase.kind];
  if (timer === 'off' || bucket === undefined) return null;
  return SECONDS[bucket][timer];
}

function mustApply(state: GameState, player: PlayerId, action: Action, now: number): GameState {
  const result = runAction(state, player, action, now, true);
  if (!result.ok) throw new Error(`auto action ${action.type} failed: ${result.error}`);
  return result.state;
}

function randomDiscard(state: GameState, player: PlayerId, count: number): Action {
  const cards = cardsInHand(state.players.find((p) => p.id === player)!.hand);
  return { type: 'discard', cards: bundleFromCards(shuffleInPlace(state.rng, cards).slice(0, count)) };
}

function defaultActionFor(state: GameState, player: PlayerId): Action {
  const phase = state.phase;
  const hints = () => legalPlacements(state, player);
  switch (phase.kind) {
    case 'setup':
      return phase.step === 'settlement'
        ? { type: 'placeSettlement', vertex: pick(state.rng, hints().settlements) }
        : { type: 'placeRoad', edge: pick(state.rng, hints().roads) };
    case 'preRoll':
      return { type: 'roll' };
    case 'moveRobber':
      return { type: 'moveRobber', tile: pick(state.rng, hints().robberTiles) };
    case 'steal':
      return { type: 'steal', victim: pick(state.rng, phase.candidates) };
    case 'main':
      return { type: 'endTurn' };
    default:
      throw new Error(`no default action for phase ${phase.kind}`);
  }
}

export function autoAct(state: GameState, now: number): { state: GameState; actor: PlayerId } {
  const draft: GameState = { ...structuredClone({ ...state, log: [] }), log: state.log };
  const phase = draft.phase;

  if (phase.kind === 'discard') {
    const pending = Object.entries(phase.pending) as [PlayerId, number][];
    let next = draft;
    for (const [player, count] of pending) next = mustApply(next, player, randomDiscard(next, player, count), now);
    return { state: next, actor: pending[0]![0] };
  }

  const actor = currentPlayer(draft);
  if (phase.kind === 'roadBuilding') {
    draft.phase = phase.then;
    return { state: mustApply(draft, actor, { type: 'endTurn' }, now), actor };
  }
  if (phase.kind === 'moveRobber') {
    const moved = mustApply(draft, actor, defaultActionFor(draft, actor), now);
    if (moved.phase.kind !== 'steal') return { state: moved, actor };
    return { state: mustApply(moved, actor, defaultActionFor(moved, actor), now), actor };
  }
  return { state: mustApply(draft, actor, defaultActionFor(draft, actor), now), actor };
}
