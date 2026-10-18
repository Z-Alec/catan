import {
  CARDS,
  RESOURCES,
  type Card,
  topology,
  type CardBundle,
  type GameView,
  type Hand,
  type PlayerId,
  type PublicPlayer,
  type Resource,
} from '@hexlands/engine';

export type BuildPiece = 'road' | 'settlement' | 'city';
export type Purchase = BuildPiece | 'devCard';

export const COSTS: Record<Purchase, CardBundle> = {
  road: { brick: 1, lumber: 1 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  devCard: { wool: 1, grain: 1, ore: 1 },
};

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

export type TradeRatios = Record<Resource, number>;

export function tradeRatios(view: GameView, player: PublicPlayer): TradeRatios {
  const topo = topology(view.board.layout);
  const owned = new Set<number>([...player.settlements, ...player.cities]);
  const ratios: TradeRatios = { brick: 4, lumber: 4, wool: 4, grain: 4, ore: 4 };
  for (const port of view.board.ports) {
    const [a, b] = topo.edgeVertices[port.edge]!;
    if (!owned.has(a) && !owned.has(b)) continue;
    if (port.kind === 'any') {
      for (const r of RESOURCES) ratios[r] = Math.min(ratios[r], 3);
    } else {
      ratios[port.kind] = 2;
    }
  }
  return ratios;
}


export function playerEntries<V>(record: Partial<Record<PlayerId, V>>): [PlayerId, V][] {
  return Object.entries(record).flatMap(([id, value]) => (value === undefined ? [] : [[id as PlayerId, value as V]]));
}
