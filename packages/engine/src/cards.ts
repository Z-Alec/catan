import { CARDS, COMMODITIES, RESOURCES, type Card, type CardBundle, type Hand, type Resource } from './types.js';

export type Cost =
  | 'road'
  | 'settlement'
  | 'city'
  | 'devCard'
  | 'wall'
  | 'knight'
  | 'promoteKnight'
  | 'activateKnight'
  | 'medicineCity';

export const COSTS: Record<Cost, CardBundle> = {
  road: { brick: 1, lumber: 1 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  devCard: { wool: 1, grain: 1, ore: 1 },
  wall: { brick: 2 },
  knight: { wool: 1, ore: 1 },
  promoteKnight: { wool: 1, ore: 1 },
  activateKnight: { grain: 1 },
  medicineCity: { ore: 2, grain: 1 },
};

export const PIECE_LIMITS = { roads: 15, settlements: 5, cities: 4, walls: 3, knightsPerLevel: 2 } as const;

export function emptyHand(): Hand {
  return Object.fromEntries(CARDS.map((c) => [c, 0])) as Hand;
}

export function handOf(resourcesEach: number, commoditiesEach = 0): Hand {
  const hand = emptyHand();
  for (const r of RESOURCES) hand[r] = resourcesEach;
  for (const c of COMMODITIES) hand[c] = commoditiesEach;
  return hand;
}

export function bundleEntries(bundle: CardBundle): [Card, number][] {
  return CARDS.flatMap((c) => {
    const n = bundle[c] ?? 0;
    return n === 0 ? [] : [[c, n] as [Card, number]];
  });
}

export function bundleSize(bundle: CardBundle): number {
  return bundleEntries(bundle).reduce((sum, [, n]) => sum + n, 0);
}

export function handSize(hand: Hand): number {
  return CARDS.reduce((sum, c) => sum + hand[c], 0);
}

export function hasCards(hand: Hand, bundle: CardBundle): boolean {
  return bundleEntries(bundle).every(([c, n]) => hand[c] >= n);
}

export function addCards(hand: Hand, bundle: CardBundle): void {
  for (const [c, n] of bundleEntries(bundle)) hand[c] += n;
}

export function removeCards(hand: Hand, bundle: CardBundle): void {
  for (const [c, n] of bundleEntries(bundle)) hand[c] -= n;
}

export function moveCards(from: Hand, to: Hand, bundle: CardBundle): void {
  removeCards(from, bundle);
  addCards(to, bundle);
}

const isResource = (c: string): c is Resource => (RESOURCES as readonly string[]).includes(c);
const isCard = (c: string): c is Card => (CARDS as readonly string[]).includes(c);

export function isCardBundle(bundle: unknown): bundle is CardBundle {
  if (typeof bundle !== 'object' || bundle === null) return false;
  return Object.entries(bundle).every(
    ([key, n]) => isCard(key) && typeof n === 'number' && Number.isInteger(n) && n >= 0,
  );
}

export function cardsInHand(hand: Hand): Card[] {
  return CARDS.flatMap((c) => Array.from({ length: hand[c] }, () => c));
}

export function bundleFromCards(cards: readonly Card[]): CardBundle {
  const bundle: CardBundle = {};
  for (const c of cards) bundle[c] = (bundle[c] ?? 0) + 1;
  return bundle;
}
