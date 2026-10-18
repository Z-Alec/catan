import type { Action, EdgeId, GameView, PlacementHints, TileId, VertexId } from '@hexlands/engine';
import type { UiMode } from './mode';
import { currentPlayerId, isMyTurn, playerById } from './rules';

export type BoardTarget =
  | { kind: 'none' }
  | { kind: 'vertex'; ids: VertexId[]; piece: 'settlement' | 'city'; act: (v: VertexId) => Action }
  | { kind: 'edge'; ids: EdgeId[]; act: (e: EdgeId) => Action }
  | { kind: 'tile'; ids: TileId[]; act: (t: TileId) => Action };

const NONE: BoardTarget = { kind: 'none' };

const settlementTarget = (ids: VertexId[]): BoardTarget => ({
  kind: 'vertex',
  ids,
  piece: 'settlement',
  act: (vertex) => ({ type: 'placeSettlement', vertex }),
});

const roadTarget = (ids: EdgeId[]): BoardTarget => ({
  kind: 'edge',
  ids,
  act: (edge) => ({ type: 'placeRoad', edge }),
});

export function boardTarget(view: GameView, mode: UiMode, hints: PlacementHints | null): BoardTarget {
  if (!hints || !isMyTurn(view)) return NONE;
  const phase = view.phase;
  switch (phase.kind) {
    case 'setup':
      return phase.step === 'settlement' ? settlementTarget(hints.settlements) : roadTarget(hints.roads);
    case 'roadBuilding':
      return roadTarget(hints.roads);
    case 'moveRobber':
      return { kind: 'tile', ids: hints.robberTiles, act: (tile) => ({ type: 'moveRobber', tile }) };
    case 'main':
      if (mode.kind !== 'placing') return NONE;
      if (mode.piece === 'road') return roadTarget(hints.roads);
      if (mode.piece === 'settlement') return settlementTarget(hints.settlements);
      return { kind: 'vertex', ids: hints.cities, piece: 'city', act: (vertex) => ({ type: 'placeCity', vertex }) };
    default:
      return NONE;
  }
}

export interface TurnPrompt {
  text: string;
  yours: boolean;
}

const PLACING_TEXT = {
  road: 'Pick a highlighted edge for your road',
  settlement: 'Pick a highlighted corner for your settlement',
  city: 'Pick one of your settlements to upgrade',
} as const;

export function turnPrompt(view: GameView, mode: UiMode): TurnPrompt {
  const activeId = currentPlayerId(view);
  const active = activeId ? playerById(view, activeId)?.name ?? 'Someone' : 'Someone';
  const mine = isMyTurn(view);
  const yours = (text: string): TurnPrompt => ({ text, yours: true });
  const theirs = (text: string): TurnPrompt => ({ text, yours: false });
  const phase = view.phase;
  switch (phase.kind) {
    case 'setup': {
      const piece = phase.step === 'settlement' ? 'settlement' : 'road';
      const ordinal = phase.round === 1 ? 'first' : 'second';
      const tip = phase.round === 2 && piece === 'settlement' ? ': it pays one card from each tile it touches' : '';
      return mine ? yours(`Place your ${ordinal} ${piece}${tip}`) : theirs(`${active} is placing a ${piece}`);
    }
    case 'preRoll':
      return mine ? yours('Roll the dice (Space)') : theirs(`Waiting for ${active} to roll`);
    case 'discard': {
      const owed = view.you ? phase.pending[view.you] : undefined;
      return owed ? yours(`Discard ${owed} cards`) : theirs('Waiting for players to discard');
    }
    case 'moveRobber':
      return mine ? yours('Move the robber to a highlighted tile') : theirs(`${active} is moving the robber`);
    case 'steal':
      return mine ? yours('Choose a player to steal from') : theirs(`${active} is choosing who to rob`);
    case 'roadBuilding':
      return mine
        ? yours(`Place ${phase.remaining} free road${phase.remaining === 1 ? '' : 's'}`)
        : theirs(`${active} is building roads`);
    case 'main':
      if (!mine) return theirs(`${active}'s turn`);
      return mode.kind === 'placing' ? yours(PLACING_TEXT[mode.piece]) : yours('Your turn: build, trade, or end turn');
    case 'gameOver': {
      const winner = playerById(view, phase.winner)?.name ?? 'Someone';
      return { text: `${winner} wins!`, yours: phase.winner === view.you };
    }
    default:
      return theirs('Waiting for the expansion step to finish');
  }
}
