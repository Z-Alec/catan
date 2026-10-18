import { COSTS, hasCards, PIECE_LIMITS } from './cards.js';
import {
  addressees,
  displaceTargets,
  improvementPrice,
  knightMoveTargets,
  knightPlacementVertices,
  legalRoadEdges,
  legalRobberTiles,
  legalSettlementVertices,
  occupancy,
  type Occupancy,
  type SeatPieces,
  type Table,
} from './rules.js';
import { TRACKS, type EdgeId, type GameView, type ImprovementTrack, type PlayerId, type TileId, type VertexId } from './types.js';

export interface KnightHints {
  activate: VertexId[];
  promote: VertexId[];
  moves: Partial<Record<VertexId, VertexId[]>>;
  displace: Partial<Record<VertexId, VertexId[]>>;
  chaseRobber: VertexId[];
}

export interface PlacementHints {
  settlements: VertexId[];
  cities: VertexId[];
  roads: EdgeId[];
  robberTiles: TileId[];
  walls: VertexId[];
  knights: VertexId[];
  knight: KnightHints;
  improve: ImprovementTrack[];
  metropolis: VertexId[];
  loseCity: VertexId[];
  relocate: VertexId[];
}

const noKnightHints = (): KnightHints => ({ activate: [], promote: [], moves: {}, displace: {}, chaseRobber: [] });

const noHints = (): PlacementHints => ({
  settlements: [],
  cities: [],
  roads: [],
  robberTiles: [],
  walls: [],
  knights: [],
  knight: noKnightHints(),
  improve: [],
  metropolis: [],
  loseCity: [],
  relocate: [],
});

const POLITICS_PROMOTE_LEVEL = 3;
const BASIC_MAX_LEVEL = 2;

function metropolisVertices(table: Table): Set<VertexId> {
  const set = new Set<VertexId>();
  for (const t of TRACKS) {
    const m = table.ck?.metropolises[t];
    if (m) set.add(m.vertex);
  }
  return set;
}

export function wallSites(seat: SeatPieces): VertexId[] {
  const ck = seat.ck;
  if (!ck || ck.walls.length >= PIECE_LIMITS.walls) return [];
  return seat.cities.filter((v) => !ck.walls.includes(v));
}

function buildHints(table: Table, seat: SeatPieces, occ: Occupancy, hints: PlacementHints, mainTurn: boolean): void {
  const player = seat.id;
  const canAfford = (cost: keyof typeof COSTS) => seat.hand !== null && hasCards(seat.hand, COSTS[cost]);
  if (seat.settlements.length < PIECE_LIMITS.settlements && canAfford('settlement')) {
    hints.settlements = legalSettlementVertices(occ, player, true);
  }
  if (seat.cities.length < PIECE_LIMITS.cities && canAfford('city')) hints.cities = [...seat.settlements];
  if (seat.roads.length < PIECE_LIMITS.roads && canAfford('road')) hints.roads = legalRoadEdges(occ, player, null);

  const ck = seat.ck;
  if (!ck) return;
  if (canAfford('wall')) hints.walls = wallSites(seat);
  const atLevel = (level: number) => ck.knights.filter((k) => k.level === level).length;
  if (atLevel(1) < PIECE_LIMITS.knightsPerLevel && canAfford('knight')) hints.knights = knightPlacementVertices(occ, player);
  const maxLevel = ck.improvements.politics >= POLITICS_PROMOTE_LEVEL ? 3 : BASIC_MAX_LEVEL;
  const turn = table.turnNumber;
  for (const k of ck.knights) {
    if (!k.active && canAfford('activateKnight')) hints.knight.activate.push(k.vertex);
    const promotable = k.level < maxLevel && atLevel(k.level + 1) < PIECE_LIMITS.knightsPerLevel && k.promotedOnTurn !== turn;
    if (promotable && canAfford('promoteKnight')) hints.knight.promote.push(k.vertex);
    if (!mainTurn || !k.active || k.activatedOnTurn === turn) continue;
    const moves = knightMoveTargets(occ, player, k.vertex);
    if (moves.length > 0) hints.knight.moves[k.vertex] = moves;
    const displace = displaceTargets(occ, player, k.vertex, k.level);
    if (displace.length > 0) hints.knight.displace[k.vertex] = displace;
    const robberFree = table.ck !== null && table.ck.barbarianAttacks > 0;
    if (robberFree && occ.topo.vertexTiles[k.vertex]!.includes(table.robber)) hints.knight.chaseRobber.push(k.vertex);
  }
  if (seat.hand !== null) {
    hints.improve = TRACKS.filter((t) => {
      const price = improvementPrice(table, player, t);
      return price !== null && hasCards(seat.hand!, price);
    });
  }
}

export function legalPlacements(table: Table, player: PlayerId): PlacementHints {
  const hints = noHints();
  const seat = table.players.find((p) => p.id === player);
  if (!seat || !addressees(table).includes(player)) return hints;
  const occ = occupancy(table);
  const phase = table.phase;

  switch (phase.kind) {
    case 'setup':
      if (phase.step === 'settlement') hints.settlements = legalSettlementVertices(occ, player, false);
      else if (phase.step === 'city') hints.cities = legalSettlementVertices(occ, player, false);
      else if (phase.lastVertex !== null) hints.roads = legalRoadEdges(occ, player, phase.lastVertex);
      break;
    case 'main':
      buildHints(table, seat, occ, hints, true);
      break;
    case 'specialBuild':
      buildHints(table, seat, occ, hints, false);
      break;
    case 'roadBuilding':
    case 'ckReplaceRoad':
      if (seat.roads.length < PIECE_LIMITS.roads) hints.roads = legalRoadEdges(occ, player, null);
      break;
    case 'moveRobber':
      hints.robberTiles = legalRobberTiles(table, player);
      break;
    case 'ckPlaceKnight':
      hints.knights = knightPlacementVertices(occ, player);
      break;
    case 'ckPlaceMetropolis': {
      const taken = metropolisVertices(table);
      hints.metropolis = seat.cities.filter((v) => !taken.has(v));
      break;
    }
    case 'ckLoseCity': {
      const taken = metropolisVertices(table);
      hints.loseCity = seat.cities.filter((v) => !taken.has(v));
      break;
    }
    case 'ckDisplacedKnight':
      hints.relocate = knightMoveTargets(occ, player, phase.from);
      break;
    default:
      break;
  }
  return hints;
}

export function placementHints(view: GameView, player: PlayerId): PlacementHints {
  return legalPlacements(view, player);
}
