import { topology, type Topology } from './topology.js';
import type { Board, EdgeId, Hand, Phase, PlayerId, PortKind, Resource, Settings, TileId, VertexId } from './types.js';
import { RESOURCES } from './types.js';

export interface SeatPieces {
  id: PlayerId;
  settlements: readonly VertexId[];
  cities: readonly VertexId[];
  roads: readonly EdgeId[];
  hand: Hand | null;
}

export interface Table {
  settings: Settings;
  board: Board;
  players: readonly SeatPieces[];
  order: readonly PlayerId[];
  turnIndex: number;
  phase: Phase;
  robber: TileId;
  longestRoad: PlayerId | null;
  largestArmy: PlayerId | null;
}

export interface Occupancy {
  topo: Topology;
  vertexOwner: (PlayerId | null)[];
  edgeOwner: (PlayerId | null)[];
}

export function occupancy(table: Pick<Table, 'board' | 'players'>): Occupancy {
  const topo = topology(table.board.layout);
  const vertexOwner: (PlayerId | null)[] = topo.vertexPositions.map(() => null);
  const edgeOwner: (PlayerId | null)[] = topo.edgeVertices.map(() => null);
  for (const p of table.players) {
    for (const v of [...p.settlements, ...p.cities]) vertexOwner[v] = p.id;
    for (const e of p.roads) edgeOwner[e] = p.id;
  }
  return { topo, vertexOwner, edgeOwner };
}

export function currentPlayer(table: Pick<Table, 'order' | 'turnIndex'>): PlayerId {
  return table.order[table.turnIndex]!;
}

function respectsDistanceRule(occ: Occupancy, v: VertexId): boolean {
  return occ.vertexOwner[v] === null && occ.topo.vertexNeighbors[v]!.every((n) => occ.vertexOwner[n] === null);
}

export function legalSettlementVertices(occ: Occupancy, player: PlayerId, needsRoad: boolean): VertexId[] {
  return occ.topo.vertexPositions.flatMap((_, i) => {
    const v = i as VertexId;
    if (!respectsDistanceRule(occ, v)) return [];
    const edges = occ.topo.vertexEdges[v]!;
    const ok = needsRoad
      ? edges.some((e) => occ.edgeOwner[e] === player)
      : edges.some((e) => occ.edgeOwner[e] === null);
    return ok ? [v] : [];
  });
}

function roadReaches(occ: Occupancy, player: PlayerId, e: EdgeId, through: VertexId): boolean {
  const owner = occ.vertexOwner[through];
  if (owner === player) return true;
  if (owner !== null) return false;
  return occ.topo.vertexEdges[through]!.some((other) => other !== e && occ.edgeOwner[other] === player);
}

export function legalRoadEdges(occ: Occupancy, player: PlayerId, anchor: VertexId | null): EdgeId[] {
  if (anchor !== null) return occ.topo.vertexEdges[anchor]!.filter((e) => occ.edgeOwner[e] === null);
  return occ.topo.edgeVertices.flatMap(([a, b], i) => {
    const e = i as EdgeId;
    if (occ.edgeOwner[e] !== null) return [];
    return roadReaches(occ, player, e, a) || roadReaches(occ, player, e, b) ? [e] : [];
  });
}

export function publicVictoryPoints(table: Pick<Table, 'players' | 'longestRoad' | 'largestArmy'>, player: PlayerId): number {
  const p = table.players.find((x) => x.id === player)!;
  return (
    p.settlements.length +
    2 * p.cities.length +
    (table.longestRoad === player ? 2 : 0) +
    (table.largestArmy === player ? 2 : 0)
  );
}

const FRIENDLY_ROBBER_VP = 2;

export function legalRobberTiles(table: Table, mover: PlayerId): TileId[] {
  const occ = occupancy(table);
  const elsewhere = table.board.tiles.map((t) => t.id).filter((id) => id !== table.robber);
  if (!table.settings.friendlyRobber) return elsewhere;
  const protectedPlayers = new Set(
    table.players
      .filter((p) => p.id !== mover && publicVictoryPoints(table, p.id) <= FRIENDLY_ROBBER_VP)
      .map((p) => p.id),
  );
  const friendly = elsewhere.filter((tile) =>
    occ.topo.tileVertices[tile]!.every((v) => {
      const owner = occ.vertexOwner[v];
      return owner == null || !protectedPlayers.has(owner);
    }),
  );
  return friendly.length > 0 ? friendly : elsewhere;
}

export function playersOnTile(occ: Occupancy, tile: TileId): PlayerId[] {
  const owners = occ.topo.tileVertices[tile]!.map((v) => occ.vertexOwner[v]).filter((o): o is PlayerId => o !== null);
  return [...new Set(owners)];
}

export const BANK_RATE = 4;
const GENERIC_PORT_RATE = 3;
const SPECIFIC_PORT_RATE = 2;

export function tradeRates(table: Pick<Table, 'board' | 'players'>, player: PlayerId): Record<Resource, number> {
  const occ = occupancy(table);
  const kinds = new Set<PortKind>(
    table.board.ports
      .filter((port) => occ.topo.edgeVertices[port.edge]!.some((v) => occ.vertexOwner[v] === player))
      .map((port) => port.kind),
  );
  const base = kinds.has('any') ? GENERIC_PORT_RATE : BANK_RATE;
  return Object.fromEntries(RESOURCES.map((r) => [r, kinds.has(r) ? SPECIFIC_PORT_RATE : base])) as Record<
    Resource,
    number
  >;
}

export function longestRoadLength(occ: Occupancy, player: PlayerId): number {
  const own = occ.edgeOwner.flatMap((o, e) => (o === player ? [e as EdgeId] : []));
  if (own.length === 0) return 0;
  const used = new Set<EdgeId>();

  const walk = (v: VertexId, isStart: boolean): number => {
    const blocker = occ.vertexOwner[v];
    if (!isStart && blocker !== null && blocker !== player) return 0;
    let best = 0;
    for (const e of occ.topo.vertexEdges[v]!) {
      if (occ.edgeOwner[e] !== player || used.has(e)) continue;
      const [a, b] = occ.topo.edgeVertices[e]!;
      used.add(e);
      best = Math.max(best, 1 + walk(a === v ? b : a, false));
      used.delete(e);
    }
    return best;
  };

  const starts = new Set(own.flatMap((e) => occ.topo.edgeVertices[e]!));
  let longest = 0;
  for (const v of starts) longest = Math.max(longest, walk(v, true));
  return longest;
}
