import { COSTS, PIECE_LIMITS, hasCards } from './cards.js';
import { currentPlayer, legalRoadEdges, legalRobberTiles, legalSettlementVertices, occupancy, type Table } from './rules.js';
import type { EdgeId, GameView, PlayerId, TileId, VertexId } from './types.js';

export interface PlacementHints {
  settlements: VertexId[];
  cities: VertexId[];
  roads: EdgeId[];
  robberTiles: TileId[];
  walls: VertexId[];
  knights: VertexId[];
}

const noHints = (): PlacementHints => ({ settlements: [], cities: [], roads: [], robberTiles: [], walls: [], knights: [] });

export function legalPlacements(table: Table, player: PlayerId): PlacementHints {
  const hints = noHints();
  const seat = table.players.find((p) => p.id === player);
  if (!seat || currentPlayer(table) !== player) return hints;
  const occ = occupancy(table);
  const roadsLeft = seat.roads.length < PIECE_LIMITS.roads;
  const canAfford = (cost: keyof typeof COSTS) => seat.hand !== null && hasCards(seat.hand, COSTS[cost]);
  const phase = table.phase;

  switch (phase.kind) {
    case 'setup':
      if (phase.step === 'settlement') hints.settlements = legalSettlementVertices(occ, player, false);
      else if (phase.lastVertex !== null) hints.roads = legalRoadEdges(occ, player, phase.lastVertex);
      break;
    case 'main':
      if (seat.settlements.length < PIECE_LIMITS.settlements && canAfford('settlement')) {
        hints.settlements = legalSettlementVertices(occ, player, true);
      }
      if (seat.cities.length < PIECE_LIMITS.cities && canAfford('city')) hints.cities = [...seat.settlements];
      if (roadsLeft && canAfford('road')) hints.roads = legalRoadEdges(occ, player, null);
      break;
    case 'roadBuilding':
      if (roadsLeft) hints.roads = legalRoadEdges(occ, player, null);
      break;
    case 'moveRobber':
      hints.robberTiles = legalRobberTiles(table, player);
      break;
    default:
      break;
  }
  return hints;
}

export function placementHints(view: GameView, player: PlayerId): PlacementHints {
  return legalPlacements(view, player);
}
