import { addressees, type Action, type EdgeId, type GameView, type PlacementHints, type PlayerId, type TileId, type VertexId } from '@hexlands/engine';
import {
  enemyKnightsOnNetwork,
  knightsOf,
  merchantTiles,
  openRoads,
  promotableKnights,
  robberTiles,
  swappableTiles,
  wallSites,
} from './ck/boardQueries';
import { draftPrompt, type ProgressDraft, type ProgressPick } from './ck/progressCards';
import type { UiEvent, UiMode } from './mode';
import { amAddressee, currentPlayerId, isMyTurn, playerById, type BuildPiece } from './rules';

export type BoardIntent = { kind: 'action'; action: Action } | { kind: 'progress'; pick: ProgressPick } | { kind: 'ui'; event: UiEvent };

export type VertexGhost = 'settlement' | 'city' | 'wall' | 'knight' | 'metropolis' | 'pick';

export interface QuickOption {
  label: string;
  ghost: VertexGhost;
  intent: BoardIntent;
}

export interface QuickSpot {
  id: VertexId;
  options: QuickOption[];
}

export type BoardTarget =
  | { kind: 'none' }
  | { kind: 'quick'; spots: QuickSpot[]; roads: EdgeId[]; pickRoad: (e: EdgeId) => BoardIntent }
  | { kind: 'vertex'; ids: VertexId[]; ghost: VertexGhost; selected: VertexId[]; pick: (v: VertexId) => BoardIntent }
  | { kind: 'edge'; ids: EdgeId[]; style: 'build' | 'pick'; pick: (e: EdgeId) => BoardIntent }
  | { kind: 'tile'; ids: TileId[]; selected: TileId[]; pick: (t: TileId) => BoardIntent };

const NONE: BoardTarget = { kind: 'none' };

const action = (action: Action): BoardIntent => ({ kind: 'action', action });
const progress = (pick: ProgressPick): BoardIntent => ({ kind: 'progress', pick });
const ui = (event: UiEvent): BoardIntent => ({ kind: 'ui', event });

const vertexTarget = (ids: VertexId[], ghost: VertexGhost, pick: (v: VertexId) => BoardIntent, selected: VertexId[] = []): BoardTarget => ({
  kind: 'vertex',
  ids,
  ghost,
  selected,
  pick,
});

const edgeTarget = (ids: EdgeId[], style: 'build' | 'pick', pick: (e: EdgeId) => BoardIntent): BoardTarget => ({ kind: 'edge', ids, style, pick });

const tileTarget = (ids: TileId[], pick: (t: TileId) => BoardIntent, selected: TileId[] = []): BoardTarget => ({ kind: 'tile', ids, selected, pick });

const buildRoad = (ids: EdgeId[]) => edgeTarget(ids, 'build', (edge) => action({ type: 'placeRoad', edge }));

function placingTarget(piece: BuildPiece, hints: PlacementHints): BoardTarget {
  switch (piece) {
    case 'road':
      return buildRoad(hints.roads);
    case 'settlement':
      return vertexTarget(hints.settlements, 'settlement', (vertex) => action({ type: 'placeSettlement', vertex }));
    case 'city':
      return vertexTarget(hints.cities, 'city', (vertex) => action({ type: 'placeCity', vertex }));
    case 'wall':
      return vertexTarget(hints.walls, 'wall', (vertex) => action({ type: 'buildWall', vertex }));
    case 'knight':
      return vertexTarget(hints.knights, 'knight', (vertex) => action({ type: 'buildKnight', vertex }));
    default: {
      const _exhaustive: never = piece;
      return _exhaustive;
    }
  }
}

function draftTarget(draft: ProgressDraft, view: GameView, me: PlayerId): BoardTarget {
  const pickVertex = (vertex: VertexId) => progress({ kind: 'vertex', vertex });
  const pickTile = (tile: TileId) => progress({ kind: 'tile', tile });
  switch (draft.card) {
    case 'engineer':
      return vertexTarget(wallSites(view, me), 'wall', pickVertex);
    case 'medicine':
      return vertexTarget(playerById(view, me)?.settlements ?? [], 'city', pickVertex);
    case 'smith':
      return vertexTarget(promotableKnights(view, me), 'pick', pickVertex, draft.knights);
    case 'intrigue':
      return vertexTarget(enemyKnightsOnNetwork(view, me), 'pick', pickVertex);
    case 'bishop':
      return tileTarget(robberTiles(view, me), pickTile);
    case 'merchant':
      return tileTarget(merchantTiles(view, me), pickTile);
    case 'inventor':
      return tileTarget(swappableTiles(view).filter((t) => t !== draft.first), pickTile, draft.first === null ? [] : [draft.first]);
    case 'diplomat':
      return edgeTarget(openRoads(view), 'pick', (edge) => progress({ kind: 'edge', edge }));
    case 'alchemist':
    case 'deserter':
    case 'spy':
    case 'masterMerchant':
    case 'merchantFleet':
    case 'resourceMonopoly':
    case 'tradeMonopoly':
      return NONE;
    default: {
      const _exhaustive: never = draft;
      return _exhaustive;
    }
  }
}

const knightVertices = (moves: Partial<Record<VertexId, VertexId[]>>) => Object.keys(moves).map((v) => Number(v) as VertexId);

function quickTarget(hints: PlacementHints): BoardTarget {
  const spots = new Map<VertexId, QuickOption[]>();
  const offer = (ids: readonly VertexId[], label: string, ghost: VertexGhost, intentAt: (v: VertexId) => BoardIntent) => {
    for (const id of ids) spots.set(id, [...(spots.get(id) ?? []), { label, ghost, intent: intentAt(id) }]);
  };
  offer(hints.settlements, 'Build settlement', 'settlement', (vertex) => action({ type: 'placeSettlement', vertex }));
  offer(hints.cities, 'Upgrade to city', 'city', (vertex) => action({ type: 'placeCity', vertex }));
  offer(hints.walls, 'Build city wall', 'wall', (vertex) => action({ type: 'buildWall', vertex }));
  offer(hints.knights, 'Place knight', 'knight', (vertex) => action({ type: 'buildKnight', vertex }));
  offer(hints.knight.activate, 'Activate knight (1 grain)', 'pick', (vertex) => action({ type: 'activateKnight', vertex }));
  offer(hints.knight.promote, 'Promote knight (1 wool, 1 ore)', 'pick', (vertex) => action({ type: 'promoteKnight', vertex }));
  const movers = new Set([...knightVertices(hints.knight.moves), ...knightVertices(hints.knight.displace)]);
  offer([...movers], 'Move knight', 'pick', (from) => ui({ type: 'knightMoveFrom', from }));
  offer(hints.knight.chaseRobber, 'Chase the robber', 'pick', (knight) => action({ type: 'chaseRobber', knight }));
  return {
    kind: 'quick',
    spots: [...spots].map(([id, options]) => ({ id, options })),
    roads: hints.roads,
    pickRoad: (edge) => action({ type: 'placeRoad', edge }),
  };
}

function mainTarget(view: GameView, mode: UiMode, hints: PlacementHints, me: PlayerId): BoardTarget {
  switch (mode.kind) {
    case 'placing':
      return placingTarget(mode.piece, hints);
    case 'knightPick':
      if (mode.deed === 'activate') return vertexTarget(hints.knight.activate, 'pick', (vertex) => action({ type: 'activateKnight', vertex }));
      if (mode.deed === 'promote') return vertexTarget(hints.knight.promote, 'pick', (vertex) => action({ type: 'promoteKnight', vertex }));
      return vertexTarget(hints.knight.chaseRobber, 'pick', (knight) => action({ type: 'chaseRobber', knight }));
    case 'knightMove': {
      if (mode.from === null) {
        const movers = [...new Set([...knightVertices(hints.knight.moves), ...knightVertices(hints.knight.displace)])];
        return vertexTarget(movers, 'pick', (from) => ui({ type: 'knightMoveFrom', from }));
      }
      const from = mode.from;
      const destinations = [...(hints.knight.moves[from] ?? []), ...(hints.knight.displace[from] ?? [])];
      return vertexTarget(destinations, 'knight', (to) => action({ type: 'moveKnight', from, to }), [from]);
    }
    case 'progress':
      return draftTarget(mode.draft, view, me);
    case 'idle':
      return quickTarget(hints);
    case 'trading':
    case 'yearOfPlenty':
    case 'monopoly':
    case 'knights':
      return NONE;
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export function boardTarget(view: GameView, mode: UiMode, hints: PlacementHints | null): BoardTarget {
  const me = view.you;
  if (!hints || me === null || !amAddressee(view)) return NONE;
  const phase = view.phase;
  switch (phase.kind) {
    case 'setup':
      if (phase.step === 'settlement') return vertexTarget(hints.settlements, 'settlement', (vertex) => action({ type: 'placeSettlement', vertex }));
      if (phase.step === 'city') return vertexTarget(hints.cities, 'city', (vertex) => action({ type: 'placeCity', vertex }));
      return buildRoad(hints.roads);
    case 'roadBuilding':
    case 'ckReplaceRoad':
      return buildRoad(hints.roads);
    case 'moveRobber':
      return tileTarget(hints.robberTiles, (tile) => action({ type: 'moveRobber', tile }));
    case 'main':
    case 'specialBuild':
      return mainTarget(view, mode, hints, me);
    case 'ckPlaceKnight':
      return vertexTarget(hints.knights, 'knight', (vertex) => action({ type: 'buildKnight', vertex }));
    case 'ckPlaceMetropolis':
      return vertexTarget(hints.metropolis, 'metropolis', (vertex) => action({ type: 'placeMetropolis', vertex }));
    case 'ckLoseCity':
      return vertexTarget(hints.loseCity, 'pick', (vertex) => action({ type: 'loseCity', vertex }));
    case 'ckDisplacedKnight':
      return vertexTarget(hints.relocate, 'knight', (to) => action({ type: 'relocateKnight', to }));
    case 'ckDeserter':
      return vertexTarget(
        knightsOf(view, me).map((k) => k.vertex),
        'pick',
        (vertex) => action({ type: 'removeKnight', vertex }),
      );
    case 'preRoll':
    case 'discard':
    case 'steal':
    case 'ckDiscardProgress':
    case 'ckChooseProgress':
    case 'ckChooseAqueduct':
    case 'ckSpy':
    case 'ckMasterMerchant':
    case 'ckGiveCards':
    case 'ckHarborOffer':
    case 'ckHarborAnswer':
    case 'gameOver':
      return NONE;
    default: {
      const _exhaustive: never = phase;
      return _exhaustive;
    }
  }
}

export interface PromptButton {
  label: string;
  intent: BoardIntent;
}

export interface TurnPrompt {
  text: string;
  yours: boolean;
  buttons: PromptButton[];
}

const PLACING_TEXT: Record<BuildPiece, string> = {
  road: 'Pick a highlighted edge for your road',
  settlement: 'Pick a highlighted corner for your settlement',
  city: 'Pick one of your settlements to upgrade',
  wall: 'Pick a city to wall',
  knight: 'Pick a corner on your roads for the knight',
};

const KNIGHT_PICK_TEXT = {
  activate: 'Pick a knight to activate (1 grain)',
  promote: 'Pick a knight to promote (1 wool, 1 ore)',
  chase: 'Pick the knight that chases the robber away',
} as const;

const cancel: PromptButton = { label: 'Cancel (Esc)', intent: ui({ type: 'cancel' }) };
const skip: PromptButton = { label: 'Skip', intent: action({ type: 'skip' }) };

function nameOf(view: GameView, id: PlayerId | null | undefined): string {
  return id ? playerById(view, id)?.name ?? 'Someone' : 'Someone';
}

function listNames(view: GameView, ids: readonly PlayerId[]): string {
  const names = ids.map((id) => nameOf(view, id));
  return names.length <= 1 ? names[0] ?? 'players' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function modePrompt(view: GameView, mode: UiMode): TurnPrompt | null {
  const yours = (text: string, buttons: PromptButton[] = [cancel]): TurnPrompt => ({ text, yours: true, buttons });
  switch (mode.kind) {
    case 'placing':
      return yours(PLACING_TEXT[mode.piece]);
    case 'knightPick':
      return yours(KNIGHT_PICK_TEXT[mode.deed]);
    case 'knightMove':
      return yours(mode.from === null ? 'Pick an active knight to move' : 'Pick where the knight goes');
    case 'progress': {
      const { text, confirm } = draftPrompt(mode.draft);
      const buttons = confirm ? [{ label: confirm, intent: progress({ kind: 'confirm' }) }, cancel] : [cancel];
      return yours(text, buttons);
    }
    case 'knights':
      return yours('Pick a knight action', [cancel]);
    case 'idle':
    case 'trading':
    case 'yearOfPlenty':
    case 'monopoly':
      return null;
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export function turnPrompt(view: GameView, mode: UiMode): TurnPrompt {
  const active = nameOf(view, currentPlayerId(view));
  const mine = isMyTurn(view);
  const me = view.you;
  const asked = amAddressee(view);
  const yours = (text: string, buttons: PromptButton[] = []): TurnPrompt => ({ text, yours: true, buttons });
  const theirs = (text: string): TurnPrompt => ({ text, yours: false, buttons: [] });
  const waitingOn = (ids: readonly PlayerId[], doing: string) => theirs(`Waiting for ${listNames(view, ids)} to ${doing}`);
  const phase = view.phase;
  switch (phase.kind) {
    case 'setup': {
      const ordinal = phase.round === 1 ? 'first' : 'second';
      if (phase.step === 'road') return mine ? yours(`Place your ${ordinal} road`) : theirs(`${active} is placing a road`);
      const piece = phase.step;
      const tip = phase.round === 2 ? ': it pays one card from each tile it touches' : '';
      return mine ? yours(`Place your ${ordinal} ${piece}${tip}`) : theirs(`${active} is placing a ${piece}`);
    }
    case 'preRoll':
      if (!mine) return theirs(`Waiting for ${active} to roll`);
      return modePrompt(view, mode) ?? yours('Roll the dice (Space)');
    case 'discard': {
      const owed = me ? phase.pending[me] : undefined;
      return owed ? yours(`Discard ${owed} cards`) : waitingOn(addressees(view), 'discard');
    }
    case 'moveRobber':
      return mine ? yours('Move the robber to a highlighted tile') : theirs(`${active} is moving the robber`);
    case 'steal':
      return mine ? yours('Choose a player to steal from') : theirs(`${active} is choosing who to rob`);
    case 'roadBuilding':
      return mine ? yours(`Place ${phase.remaining} free road${phase.remaining === 1 ? '' : 's'}`) : theirs(`${active} is building roads`);
    case 'main':
      if (!mine) return theirs(`${active}'s turn`);
      return modePrompt(view, mode) ?? yours('Your turn: build, trade, or end turn');
    case 'specialBuild': {
      if (!asked) return theirs(`${nameOf(view, phase.builder)} is building between turns`);
      return modePrompt(view, mode) ?? yours('Special build: buy what you can, then pass');
    }
    case 'ckDiscardProgress':
      return asked ? yours('Too many progress cards: discard down to four') : waitingOn(phase.pending, 'discard a progress card');
    case 'ckChooseProgress':
      return asked ? yours('You tied as top defender: draw a progress card') : waitingOn(phase.pending, 'pick a progress card');
    case 'ckLoseCity':
      return asked ? yours('The barbarians won: pick which city falls') : waitingOn(phase.pending, 'choose a city to lose');
    case 'ckChooseAqueduct':
      return asked ? yours('Aqueduct: pick a free resource') : waitingOn(phase.pending, 'use the aqueduct');
    case 'ckPlaceMetropolis':
      return asked ? yours(`Pick a city for your ${phase.track} metropolis`) : theirs(`${nameOf(view, phase.player)} is placing a metropolis`);
    case 'ckDisplacedKnight':
      return asked
        ? yours('Knight pushed off: pick a new corner', [{ label: 'Remove it instead', intent: action({ type: 'removeKnight', vertex: phase.from }) }])
        : theirs(`${nameOf(view, phase.owner)} is relocating a knight`);
    case 'ckSpy':
      return mine ? yours(`Spy: take one of ${nameOf(view, phase.victim)}'s progress cards`) : theirs(`${active} is spying on ${nameOf(view, phase.victim)}`);
    case 'ckMasterMerchant':
      return mine ? yours(`Take ${phase.count} cards from ${nameOf(view, phase.victim)}`) : theirs(`${active} is picking cards from ${nameOf(view, phase.victim)}`);
    case 'ckGiveCards': {
      const owed = me ? phase.pending[me] : undefined;
      return owed ? yours(`Wedding: give ${owed} cards to ${nameOf(view, phase.to)}`) : waitingOn(addressees(view), 'hand over wedding gifts');
    }
    case 'ckHarborOffer':
      return mine ? yours(`Commercial Harbor: offer ${nameOf(view, phase.target)} a resource`, [skip]) : theirs(`${active} is offering ${nameOf(view, phase.target)} a trade`);
    case 'ckHarborAnswer':
      return asked ? yours(`Answer ${active}'s ${phase.resource} with a commodity`) : theirs(`${nameOf(view, phase.target)} is answering a harbor trade`);
    case 'ckDeserter':
      return asked ? yours('Deserter: pick one of your knights to remove') : theirs(`${nameOf(view, phase.victim)} is giving up a knight`);
    case 'ckPlaceKnight':
      return mine ? yours(`Place a free rank ${phase.level} knight on your roads`, [skip]) : theirs(`${active} is placing a knight`);
    case 'ckReplaceRoad':
      return mine ? yours('Diplomat: place your road somewhere else', [skip]) : theirs(`${active} is moving a road`);
    case 'gameOver':
      return { text: `${nameOf(view, phase.winner)} wins!`, yours: phase.winner === me, buttons: [] };
    default: {
      const _exhaustive: never = phase;
      return _exhaustive;
    }
  }
}
