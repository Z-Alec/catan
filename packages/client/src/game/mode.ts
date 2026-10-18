import type { Card, CardBundle, GameView, TradeOffer, TradeId, VertexId } from '@hexlands/engine';
import type { ProgressDraft } from './ck/progressCards';
import { canBuildNow, inMainTurn, isMyTurn, type BuildPiece } from './rules';

export type TradeTab = 'players' | 'bank';

export type KnightDeed = 'activate' | 'promote' | 'chase';

export type UiMode =
  | { kind: 'idle' }
  | { kind: 'placing'; piece: BuildPiece }
  | { kind: 'trading'; tab: TradeTab; give: CardBundle; want: CardBundle; counterOf: TradeId | null }
  | { kind: 'yearOfPlenty'; picks: Card[] }
  | { kind: 'monopoly' }
  | { kind: 'knights' }
  | { kind: 'knightPick'; deed: KnightDeed }
  | { kind: 'knightMove'; from: VertexId | null }
  | { kind: 'progress'; draft: ProgressDraft };

export type UiEvent =
  | { type: 'cancel' }
  | { type: 'place'; piece: BuildPiece }
  | { type: 'openTrade'; tab: TradeTab }
  | { type: 'counter'; offer: TradeOffer }
  | { type: 'switchTradeTab'; tab: TradeTab }
  | { type: 'adjustTrade'; side: 'give' | 'want'; card: Card; delta: number }
  | { type: 'openYearOfPlenty' }
  | { type: 'pickPlenty'; card: Card }
  | { type: 'unpickPlenty'; index: number }
  | { type: 'openMonopoly' }
  | { type: 'openKnights' }
  | { type: 'knightDeed'; deed: KnightDeed }
  | { type: 'knightMove' }
  | { type: 'knightMoveFrom'; from: VertexId }
  | { type: 'progressDraft'; draft: ProgressDraft }
  | { type: 'sync'; view: GameView };

export const IDLE: UiMode = { kind: 'idle' };
export const YEAR_OF_PLENTY_PICKS = 2;

function adjust(bundle: CardBundle, card: Card, delta: number): CardBundle {
  const next = Math.max(0, (bundle[card] ?? 0) + delta);
  return { ...bundle, [card]: next };
}

function stillValid(mode: UiMode, view: GameView): boolean {
  if (view.phase.kind === 'gameOver') return false;
  switch (mode.kind) {
    case 'idle':
      return true;
    case 'placing':
    case 'knights':
    case 'knightPick':
      return canBuildNow(view);
    case 'yearOfPlenty':
    case 'monopoly':
    case 'knightMove':
      return inMainTurn(view);
    case 'progress':
      return isMyTurn(view) && (view.phase.kind === 'main' || view.phase.kind === 'preRoll');
    case 'trading':
      return mode.tab === 'players' ? true : inMainTurn(view);
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export function uiReducer(mode: UiMode, event: UiEvent): UiMode {
  switch (event.type) {
    case 'cancel':
      return IDLE;
    case 'place':
      return mode.kind === 'placing' && mode.piece === event.piece ? IDLE : { kind: 'placing', piece: event.piece };
    case 'openTrade':
      return { kind: 'trading', tab: event.tab, give: {}, want: {}, counterOf: null };
    case 'counter':
      return { kind: 'trading', tab: 'players', give: event.offer.want, want: event.offer.give, counterOf: event.offer.id };
    case 'switchTradeTab':
      return mode.kind === 'trading' ? { kind: 'trading', tab: event.tab, give: {}, want: {}, counterOf: null } : mode;
    case 'adjustTrade':
      if (mode.kind !== 'trading') return mode;
      return { ...mode, [event.side]: adjust(mode[event.side], event.card, event.delta) };
    case 'openYearOfPlenty':
      return { kind: 'yearOfPlenty', picks: [] };
    case 'pickPlenty':
      if (mode.kind !== 'yearOfPlenty' || mode.picks.length >= YEAR_OF_PLENTY_PICKS) return mode;
      return { kind: 'yearOfPlenty', picks: [...mode.picks, event.card] };
    case 'unpickPlenty':
      if (mode.kind !== 'yearOfPlenty') return mode;
      return { kind: 'yearOfPlenty', picks: mode.picks.filter((_, i) => i !== event.index) };
    case 'openMonopoly':
      return { kind: 'monopoly' };
    case 'openKnights':
      return mode.kind === 'knights' ? IDLE : { kind: 'knights' };
    case 'knightDeed':
      return { kind: 'knightPick', deed: event.deed };
    case 'knightMove':
      return { kind: 'knightMove', from: null };
    case 'knightMoveFrom':
      return mode.kind === 'knightMove' ? { kind: 'knightMove', from: event.from } : mode;
    case 'progressDraft':
      return { kind: 'progress', draft: event.draft };
    case 'sync':
      return stillValid(mode, event.view) ? mode : IDLE;
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}
