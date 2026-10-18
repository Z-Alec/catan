import { shuffleInPlace } from './rng.js';
import type { ImprovementTrack, ProgressCard, Rng } from './types.js';

export const PROGRESS_DECKS: Record<ImprovementTrack, Partial<Record<ProgressCard, number>>> = {
  science: {
    alchemist: 2, crane: 2, engineer: 1, inventor: 2, irrigation: 2, medicine: 2, mining: 2, printer: 1, roadBuildingProgress: 2, smith: 2,
  },
  politics: {
    bishop: 2, constitution: 1, deserter: 2, diplomat: 2, intrigue: 2, saboteur: 2, spy: 3, warlord: 2, wedding: 2,
  },
  trade: {
    commercialHarbor: 2, masterMerchant: 2, merchant: 6, merchantFleet: 2, resourceMonopoly: 4, tradeMonopoly: 2,
  },
};

const TRACK_OF = Object.fromEntries(
  (Object.keys(PROGRESS_DECKS) as ImprovementTrack[]).flatMap((track) =>
    Object.keys(PROGRESS_DECKS[track]).map((card) => [card, track]),
  ),
) as Record<ProgressCard, ImprovementTrack>;

export function trackOf(card: ProgressCard): ImprovementTrack {
  return TRACK_OF[card];
}

export function shuffledProgressDecks(rng: Rng): Record<ImprovementTrack, ProgressCard[]> {
  const build = (track: ImprovementTrack) =>
    shuffleInPlace(
      rng,
      Object.entries(PROGRESS_DECKS[track]).flatMap(([card, n]) => Array.from({ length: n ?? 0 }, () => card as ProgressCard)),
    );
  return { trade: build('trade'), politics: build('politics'), science: build('science') };
}
