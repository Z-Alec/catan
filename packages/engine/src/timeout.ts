import { runAction } from './apply.js';
import { bundleFromCards, cardsInHand } from './cards.js';
import { legalPlacements } from './hints.js';
import { pick, shuffleInPlace } from './rng.js';
import { addressees } from './rules.js';
import { RESOURCES, type Action, type GameState, type Phase, type PlayerId } from './types.js';

type TimerBucket = 'setup' | 'turn' | 'robber' | 'discard' | 'quick';

const SETUP_SECONDS = 60;

const SHARE_OF_TURN: Record<Exclude<TimerBucket, 'setup'>, { ratio: number; floor: number }> = {
  turn: { ratio: 1, floor: 0 },
  robber: { ratio: 1 / 3, floor: 15 },
  discard: { ratio: 1 / 2, floor: 15 },
  quick: { ratio: 1 / 4, floor: 15 },
};

const BUCKET: Record<Phase['kind'], TimerBucket | null> = {
  setup: 'setup',
  preRoll: 'turn',
  main: 'turn',
  roadBuilding: 'turn',
  moveRobber: 'robber',
  steal: 'robber',
  discard: 'discard',
  specialBuild: 'quick',
  ckDiscardProgress: 'discard',
  ckChooseProgress: 'quick',
  ckLoseCity: 'quick',
  ckChooseAqueduct: 'quick',
  ckPlaceMetropolis: 'quick',
  ckDisplacedKnight: 'quick',
  ckSpy: 'quick',
  ckMasterMerchant: 'quick',
  ckGiveCards: 'quick',
  ckHarborOffer: 'quick',
  ckHarborAnswer: 'quick',
  ckDeserter: 'quick',
  ckPlaceKnight: 'quick',
  ckReplaceRoad: 'quick',
  gameOver: null,
};

export function turnSeconds(state: GameState): number | null {
  const turn = state.settings.turnTimer;
  const bucket = BUCKET[state.phase.kind];
  if (turn === 'off' || bucket === null) return null;
  if (bucket === 'setup') return SETUP_SECONDS;
  const { ratio, floor } = SHARE_OF_TURN[bucket];
  return Math.max(floor, Math.round(turn * ratio));
}

function mustApply(state: GameState, player: PlayerId, action: Action, now: number): GameState {
  const result = runAction(state, player, action, now, true);
  if (!result.ok) throw new Error(`auto action ${action.type} failed: ${result.error}`);
  return result.state;
}

function seatOf(state: GameState, player: PlayerId) {
  return state.players.find((p) => p.id === player)!;
}

function randomCards(state: GameState, player: PlayerId, count: number) {
  return bundleFromCards(shuffleInPlace(state.rng, cardsInHand(seatOf(state, player).hand)).slice(0, count));
}

export function defaultActionFor(state: GameState, player: PlayerId): Action {
  const phase = state.phase;
  const hints = () => legalPlacements(state, player);
  switch (phase.kind) {
    case 'setup':
      if (phase.step === 'settlement') return { type: 'placeSettlement', vertex: pick(state.rng, hints().settlements) };
      if (phase.step === 'city') return { type: 'placeCity', vertex: pick(state.rng, hints().cities) };
      return { type: 'placeRoad', edge: pick(state.rng, hints().roads) };
    case 'preRoll':
      return { type: 'roll' };
    case 'discard':
      return { type: 'discard', cards: randomCards(state, player, phase.pending[player]!) };
    case 'moveRobber':
      return { type: 'moveRobber', tile: pick(state.rng, hints().robberTiles) };
    case 'steal':
      return { type: 'steal', victim: pick(state.rng, phase.candidates) };
    case 'main':
      return { type: 'endTurn' };
    case 'specialBuild':
    case 'ckHarborOffer':
    case 'ckPlaceKnight':
    case 'ckReplaceRoad':
      return { type: 'skip' };
    case 'ckDiscardProgress':
      return { type: 'discardProgress', card: pick(state.rng, seatOf(state, player).ck!.progressCards) };
    case 'ckChooseProgress':
      return { type: 'chooseProgressTrack', track: pick(state.rng, ['trade', 'politics', 'science'] as const) };
    case 'ckLoseCity':
      return { type: 'loseCity', vertex: pick(state.rng, hints().loseCity) };
    case 'ckChooseAqueduct':
      return { type: 'chooseAqueduct', card: pick(state.rng, RESOURCES.filter((r) => state.bank[r] > 0)) };
    case 'ckPlaceMetropolis':
      return { type: 'placeMetropolis', vertex: pick(state.rng, hints().metropolis) };
    case 'ckDisplacedKnight':
      return { type: 'relocateKnight', to: pick(state.rng, hints().relocate) };
    case 'ckSpy':
      return { type: 'stealProgress', card: pick(state.rng, seatOf(state, phase.victim).ck!.progressCards) };
    case 'ckMasterMerchant':
      return { type: 'takeCards', cards: randomCards(state, phase.victim, phase.count) };
    case 'ckGiveCards':
      return { type: 'giveCards', cards: randomCards(state, player, phase.pending[player]!) };
    case 'ckHarborAnswer': {
      const hand = seatOf(state, player).hand;
      const commodity = (['cloth', 'coin', 'paper'] as const).find((c) => hand[c] > 0)!;
      return { type: 'answerHarbor', commodity };
    }
    case 'ckDeserter':
      return { type: 'removeKnight', vertex: pick(state.rng, seatOf(state, player).ck!.knights.map((k) => k.vertex)) };
    case 'roadBuilding':
    case 'gameOver':
      throw new Error(`no default action for phase ${phase.kind}`);
  }
}



export function autoAct(state: GameState, now: number): { state: GameState; actor: PlayerId } {
  const draft: GameState = { ...structuredClone({ ...state, log: [] }), log: state.log };
  const phase = draft.phase;
  const waiting = addressees(draft);
  const actor = waiting[0]!;

  if (phase.kind === 'roadBuilding') {
    draft.phase = phase.then;
    return { state: mustApply(draft, actor, defaultActionFor(draft, actor), now), actor };
  }
  if (phase.kind === 'discard' || phase.kind === 'ckGiveCards') {
    let next = draft;
    for (const player of waiting) next = mustApply(next, player, defaultActionFor(next, player), now);
    return { state: next, actor };
  }
  let next = mustApply(draft, actor, defaultActionFor(draft, actor), now);
  if (phase.kind === 'moveRobber' && next.phase.kind === 'steal') {
    next = mustApply(next, actor, defaultActionFor(next, actor), now);
  }
  return { state: next, actor };
}


