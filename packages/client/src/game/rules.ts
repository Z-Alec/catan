import { CARDS, type Card, type CardBundle, type GameView, type Hand, type PlayerId, type PublicPlayer } from '@hexlands/engine';

export type BuildPiece = 'road' | 'settlement' | 'city';
export function canAfford(hand: Hand | null, cost: CardBundle): boolean {
  if (!hand) return false;
  return CARDS.every((card) => hand[card] >= (cost[card] ?? 0));
}

export function bundleSize(bundle: CardBundle): number {
  return Object.values(bundle).reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

export function bundleEntries(bundle: CardBundle): [Card, number][] {
  return CARDS.flatMap((card): [Card, number][] => {
    const n = bundle[card] ?? 0;
    return n > 0 ? [[card, n]] : [];
  });
}

export function pips(token: number): number {
  return 6 - Math.abs(7 - token);
}

export function currentPlayerId(view: GameView): PlayerId | null {
  return view.order[view.turnIndex] ?? null;
}

export function playerById(view: GameView, id: PlayerId): PublicPlayer | undefined {
  return view.players.find((p) => p.id === id);
}

export function me(view: GameView): PublicPlayer | undefined {
  return view.you ? playerById(view, view.you) : undefined;
}

export function isMyTurn(view: GameView): boolean {
  return view.you !== null && currentPlayerId(view) === view.you;
}

export function playerEntries<V>(record: Partial<Record<PlayerId, V>>): [PlayerId, V][] {
  return Object.entries(record).flatMap(([id, value]) => (value === undefined ? [] : [[id as PlayerId, value as V]]));
}
