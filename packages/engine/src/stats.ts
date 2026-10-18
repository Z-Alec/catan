import { bundleEntries, bundleSize } from './cards.js';
import {
  INCOME_SOURCES,
  type CardBundle,
  type GameEvent,
  type Income,
  type IncomeSource,
  type Phase,
  type PlayerId,
  type Stats,
} from './types.js';

const ROLL_TOTALS = Array.from({ length: 11 }, (_, i) => i + 2);

const emptyIncome = (): Income => Object.fromEntries(INCOME_SOURCES.map((source) => [source, 0])) as Income;

export function emptyStats(players: readonly PlayerId[]): Stats {
  const perPlayer = <T>(value: () => T) => Object.fromEntries(players.map((id) => [id, value()]));
  return {
    rolls: Object.fromEntries(ROLL_TOTALS.map((total) => [total, 0])),
    resourcesGained: perPlayer(() => ({})),
    income: perPlayer(emptyIncome),
    tradesMade: perPlayer(() => 0),
    devCardsBought: perPlayer(() => 0),
    devCardsPlayed: perPlayer(() => 0),
  };
}

function bump(record: Record<PlayerId, number>, id: PlayerId): void {
  record[id] = (record[id] ?? 0) + 1;
}

function earn(stats: Stats, id: PlayerId, source: IncomeSource, cards: number): void {
  (stats.income[id] ??= emptyIncome())[source] += cards;
}

function produced(stats: Stats, gains: Partial<Record<PlayerId, CardBundle>>): void {
  for (const [id, bundle] of Object.entries(gains) as [PlayerId, CardBundle][]) {
    const gained = (stats.resourcesGained[id] ??= {});
    for (const [card, n] of bundleEntries(bundle)) gained[card] = (gained[card] ?? 0) + n;
    earn(stats, id, 'roll', bundleSize(bundle));
  }
}

type Tally = { [K in GameEvent['type']]?: (stats: Stats, event: Extract<GameEvent, { type: K }>, phase: Phase['kind']) => void };

const TALLY: Tally = {
  rolled: (stats, { roll }) => {
    const total = roll.red + roll.yellow;
    stats.rolls[total] = (stats.rolls[total] ?? 0) + 1;
  },
  produced: (stats, { gains }, phase) => {
    if (phase !== 'setup') produced(stats, gains);
  },
  aqueduct: (stats, { player }) => earn(stats, player, 'roll', 1),
  stole: (stats, { thief }) => earn(stats, thief, 'steal', 1),
  monopoly: (stats, { player, total }) => earn(stats, player, 'cards', total),
  yearOfPlenty: (stats, { player, cards }) => earn(stats, player, 'cards', bundleSize(cards)),
  cardsGiven: (stats, { to, count }) => earn(stats, to, 'cards', count),
  bankTrade: (stats, { player, get }) => {
    bump(stats.tradesMade, player);
    earn(stats, player, 'trade', bundleSize(get));
  },
  playerTrade: (stats, { from, to, give, get }) => {
    bump(stats.tradesMade, from);
    bump(stats.tradesMade, to);
    earn(stats, from, 'trade', bundleSize(get));
    earn(stats, to, 'trade', bundleSize(give));
  },
  boughtDev: (stats, { player }) => bump(stats.devCardsBought, player),
  playedDev: (stats, { player }) => bump(stats.devCardsPlayed, player),
  progressPlayed: (stats, { player }) => bump(stats.devCardsPlayed, player),
};

export function tallyStats(stats: Stats, events: readonly GameEvent[], phase: Phase['kind']): void {
  for (const event of events) {
    const tally = TALLY[event.type] as ((stats: Stats, event: GameEvent, phase: Phase['kind']) => void) | undefined;
    tally?.(stats, event, phase);
  }
}
