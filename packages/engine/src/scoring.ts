import { longestRoadLength, occupancy, publicVictoryPoints } from './rules.js';
import type { GameEvent, GameState, PlayerId } from './types.js';

export const LONGEST_ROAD_MIN = 5;
export const LARGEST_ARMY_MIN = 3;

export function victoryPoints(state: GameState, player: PlayerId): number {
  const p = state.players.find((x) => x.id === player)!;
  const hidden = p.devCards.filter((d) => d.card === 'victoryPoint').length;
  return publicVictoryPoints(state, player) + hidden;
}

export function roadLengths(state: GameState): Map<PlayerId, number> {
  const occ = occupancy(state);
  return new Map(state.players.map((p) => [p.id, longestRoadLength(occ, p.id)]));
}

export function awardLongestRoad(state: GameState): GameEvent[] {
  const lengths = roadLengths(state);
  const best = Math.max(...lengths.values());
  const holder = state.longestRoad;
  const holderKeeps = holder !== null && lengths.get(holder)! >= LONGEST_ROAD_MIN && lengths.get(holder) === best;
  let next: PlayerId | null = holder;
  if (!holderKeeps) {
    const leaders = [...lengths].filter(([, n]) => n === best).map(([id]) => id);
    next = best >= LONGEST_ROAD_MIN && leaders.length === 1 ? leaders[0]! : null;
  }
  if (next === holder) return [];
  state.longestRoad = next;
  return [{ type: 'longestRoad', player: next }];
}

export function awardLargestArmy(state: GameState): GameEvent[] {
  const holder = state.largestArmy;
  const holderCount = holder === null ? 0 : state.players.find((p) => p.id === holder)!.knightsPlayed;
  const challenger = state.players.find(
    (p) => p.id !== holder && p.knightsPlayed >= LARGEST_ARMY_MIN && p.knightsPlayed > holderCount,
  );
  if (!challenger) return [];
  state.largestArmy = challenger.id;
  return [{ type: 'largestArmy', player: challenger.id }];
}
