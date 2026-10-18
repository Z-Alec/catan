import type { CardBundle, GameView, Resource, TradeOffer, TradeId } from '@hexlands/engine';
import { isMyTurn, type BuildPiece } from './rules';

export type TradeTab = 'players' | 'bank';

export type UiMode =
  | { kind: 'idle' }
  | { kind: 'placing'; piece: BuildPiece }
  | { kind: 'trading'; tab: TradeTab; give: CardBundle; want: CardBundle; counterOf: TradeId | null }
  | { kind: 'yearOfPlenty'; picks: Resource[] }
  | { kind: 'monopoly' };

export type UiEvent =
  | { type: 'cancel' }
  | { type: 'place'; piece: BuildPiece }
  | { type: 'openTrade'; tab: TradeTab }
  | { type: 'counter'; offer: TradeOffer }
  | { type: 'switchTradeTab'; tab: TradeTab }
  | { type: 'adjustTrade'; side: 'give' | 'want'; card: Resource; delta: number }
  | { type: 'openYearOfPlenty' }
  | { type: 'pickPlenty'; card: Resource }
  | { type: 'unpickPlenty'; index: number }
  | { type: 'openMonopoly' }
  | { type: 'sync'; view: GameView };

export const IDLE: UiMode = { kind: 'idle' };
export const YEAR_OF_PLENTY_PICKS = 2;

function adjust(bundle: CardBundle, card: Resource, delta: number): CardBundle {
  const next = Math.max(0, (bundle[card] ?? 0) + delta);
  return { ...bundle, [card]: next };
}

function stillValid(mode: UiMode, view: GameView): boolean {
  if (view.phase.kind === 'gameOver') return false;
  switch (mode.kind) {
    case 'idle':
      return true;
    case 'placing':
    case 'yearOfPlenty':
    case 'monopoly':
      return isMyTurn(view) && view.phase.kind === 'main';
    case 'trading':
      return mode.tab === 'players' ? true : isMyTurn(view) && view.phase.kind === 'main';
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
    case 'sync':
      return stillValid(mode, event.view) ? mode : IDLE;
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}

