import { topology, type Topology } from './topology.js';
import type {
  Board,
  Card,
  CardBundle,
  CkGameState,
  CkPlayerState,
  EdgeId,
  Hand,
  ImprovementTrack,
  Knight,
  Phase,
  PlayerId,
  PortKind,
  Settings,
  TileId,
  VertexId,
} from './types.js';
import { CARDS, COMMODITIES, RESOURCES, TRACKS, TRACK_COMMODITY } from './types.js';

export type SeatCk = Pick<CkPlayerState, 'knights' | 'walls' | 'defenderPoints' | 'vpCards' | 'improvements'>;

export interface SeatPieces {
  id: PlayerId;
  settlements: readonly VertexId[];
  cities: readonly VertexId[];
  roads: readonly EdgeId[];
  hand: Hand | null;
  ck: SeatCk | null;
}

export type TableCk = Pick<CkGameState, 'metropolises' | 'merchant' | 'barbarianAttacks' | 'thisTurn'>;

export interface Table {
  settings: Settings;
  turnNumber: number;
  board: Board;
  players: readonly SeatPieces[];
  order: readonly PlayerId[];
  turnIndex: number;
  phase: Phase;
  robber: TileId;
  longestRoad: PlayerId | null;
  largestArmy: PlayerId | null;
  ck: TableCk | null;
}

export interface PlacedKnight extends Knight {
  owner: PlayerId;
}

export interface Occupancy {
  topo: Topology;
  vertexOwner: (PlayerId | null)[];
  edgeOwner: (PlayerId | null)[];
  knightAt: (PlacedKnight | null)[];
}

export function occupancy(table: Pick<Table, 'board' | 'players'>): Occupancy {
  const topo = topology(table.board.layout);
  const vertexOwner: (PlayerId | null)[] = topo.vertexPositions.map(() => null);
  const edgeOwner: (PlayerId | null)[] = topo.edgeVertices.map(() => null);
  const knightAt: (PlacedKnight | null)[] = topo.vertexPositions.map(() => null);
  for (const p of table.players) {
    for (const v of [...p.settlements, ...p.cities]) vertexOwner[v] = p.id;
    for (const e of p.roads) edgeOwner[e] = p.id;
    for (const k of p.ck?.knights ?? []) knightAt[k.vertex] = { ...k, owner: p.id };
  }
  return { topo, vertexOwner, edgeOwner, knightAt };
}

export function currentPlayer(table: Pick<Table, 'order' | 'turnIndex'>): PlayerId {
  return table.order[table.turnIndex]!;
}

export function addressees(table: Pick<Table, 'order' | 'turnIndex' | 'phase'>): PlayerId[] {
  const phase = table.phase;
  switch (phase.kind) {
    case 'setup':
    case 'preRoll':
    case 'main':
    case 'moveRobber':
    case 'steal':
    case 'roadBuilding':
    case 'ckSpy':
    case 'ckMasterMerchant':
    case 'ckHarborOffer':
    case 'ckPlaceKnight':
    case 'ckReplaceRoad':
      return [currentPlayer(table)];
    case 'ckPlaceMetropolis':
      return [phase.player];
    case 'specialBuild':
      return [phase.builder];
    case 'discard':
    case 'ckGiveCards':
      return Object.keys(phase.pending) as PlayerId[];
    case 'ckDiscardProgress':
    case 'ckChooseProgress':
    case 'ckLoseCity':
    case 'ckChooseAqueduct':
      return phase.pending;
    case 'ckDisplacedKnight':
      return [phase.owner];
    case 'ckHarborAnswer':
      return [phase.target];
    case 'ckDeserter':
      return [phase.victim];
    case 'gameOver':
      return [];
  }
}

function isFree(occ: Occupancy, v: VertexId): boolean {
  return occ.vertexOwner[v] === null && occ.knightAt[v] === null;
}

function respectsDistanceRule(occ: Occupancy, v: VertexId): boolean {
  return isFree(occ, v) && occ.topo.vertexNeighbors[v]!.every((n) => occ.vertexOwner[n] === null);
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

function passable(occ: Occupancy, player: PlayerId, v: VertexId): boolean {
  const building = occ.vertexOwner[v];
  if (building !== null && building !== player) return false;
  const knight = occ.knightAt[v];
  return knight == null || knight.owner === player;
}

function roadReaches(occ: Occupancy, player: PlayerId, e: EdgeId, through: VertexId): boolean {
  if (!passable(occ, player, through)) return false;
  if (occ.vertexOwner[through] === player) return true;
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

export function networkVertices(occ: Occupancy, player: PlayerId): Set<VertexId> {
  const reached = new Set<VertexId>();
  for (const [e, owner] of occ.edgeOwner.entries()) {
    if (owner !== player) continue;
    for (const v of occ.topo.edgeVertices[e]!) reached.add(v);
  }
  return reached;
}

export function knightPlacementVertices(occ: Occupancy, player: PlayerId): VertexId[] {
  return [...networkVertices(occ, player)].filter((v) => isFree(occ, v)).sort((a, b) => a - b);
}

export function knightMoveTargets(occ: Occupancy, player: PlayerId, from: VertexId): VertexId[] {
  const seen = new Set<VertexId>([from]);
  const queue = [from];
  const targets: VertexId[] = [];
  while (queue.length > 0) {
    const v = queue.shift()!;
    for (const e of occ.topo.vertexEdges[v]!) {
      if (occ.edgeOwner[e] !== player) continue;
      const [a, b] = occ.topo.edgeVertices[e]!;
      const next = a === v ? b : a;
      if (seen.has(next)) continue;
      seen.add(next);
      if (isFree(occ, next)) targets.push(next);
      if (passable(occ, player, next)) queue.push(next);
    }
  }
  return targets.sort((a, b) => a - b);
}

export function displaceTargets(occ: Occupancy, player: PlayerId, from: VertexId, level: number): VertexId[] {
  const seen = new Set<VertexId>([from]);
  const queue = [from];
  const targets: VertexId[] = [];
  while (queue.length > 0) {
    const v = queue.shift()!;
    for (const e of occ.topo.vertexEdges[v]!) {
      if (occ.edgeOwner[e] !== player) continue;
      const [a, b] = occ.topo.edgeVertices[e]!;
      const next = a === v ? b : a;
      if (seen.has(next)) continue;
      seen.add(next);
      const foe = occ.knightAt[next];
      if (foe != null && foe.owner !== player && foe.level < level) targets.push(next);
      if (passable(occ, player, next)) queue.push(next);
    }
  }
  return targets.sort((a, b) => a - b);
}

const MAX_IMPROVEMENT = 5;

export function improvementPrice(table: Pick<Table, 'players' | 'ck'>, player: PlayerId, track: ImprovementTrack): CardBundle | null {
  const seat = table.players.find((p) => p.id === player);
  if (!seat?.ck || !table.ck || seat.cities.length === 0) return null;
  const level = seat.ck.improvements[track] + 1;
  if (level > MAX_IMPROVEMENT) return null;
  if (level === MAX_IMPROVEMENT) {
    const holder = table.ck.metropolises[track];
    const holderSeat = holder && table.players.find((p) => p.id === holder.owner);
    if (holder && holder.owner !== player && holderSeat?.ck && holderSeat.ck.improvements[track] >= MAX_IMPROVEMENT) return null;
  }
  const discount = table.ck.thisTurn.craneDiscount ? 1 : 0;
  return { [TRACK_COMMODITY[track]]: Math.max(0, level - discount) };
}

export function publicVictoryPoints(table: Pick<Table, 'players' | 'longestRoad' | 'largestArmy' | 'ck'>, player: PlayerId): number {
  const p = table.players.find((x) => x.id === player)!;
  let vp = p.settlements.length + 2 * p.cities.length;
  if (table.longestRoad === player) vp += 2;
  if (table.largestArmy === player) vp += 2;
  if (p.ck) vp += p.ck.defenderPoints + p.ck.vpCards.length;
  if (table.ck) {
    vp += 2 * TRACKS.filter((t) => table.ck!.metropolises[t]?.owner === player).length;
    if (table.ck.merchant?.owner === player) vp += 1;
  }
  return vp;
}

const FRIENDLY_ROBBER_VP = 2;

export function robberLocked(table: Pick<Table, 'ck'>): boolean {
  return table.ck !== null && table.ck.barbarianAttacks === 0;
}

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
const TRADE_ABILITY_LEVEL = 3;

export const TILE_RESOURCE = {
  hills: 'brick',
  forest: 'lumber',
  pasture: 'wool',
  fields: 'grain',
  mountains: 'ore',
  desert: null,
} as const;

export function tradeRates(table: Pick<Table, 'board' | 'players' | 'ck'>, player: PlayerId): Record<Card, number> {
  const occ = occupancy(table);
  const kinds = new Set<PortKind>(
    table.board.ports
      .filter((port) => occ.topo.edgeVertices[port.edge]!.some((v) => occ.vertexOwner[v] === player))
      .map((port) => port.kind),
  );
  const base = kinds.has('any') ? GENERIC_PORT_RATE : BANK_RATE;
  const rates = Object.fromEntries(CARDS.map((c) => [c, kinds.has(c as PortKind) ? SPECIFIC_PORT_RATE : base])) as Record<
    Card,
    number
  >;
  const seat = table.players.find((p) => p.id === player);
  if (seat?.ck && seat.ck.improvements.trade >= TRADE_ABILITY_LEVEL) {
    for (const c of COMMODITIES) rates[c] = SPECIFIC_PORT_RATE;
  }
  if (table.ck?.merchant?.owner === player) {
    const resource = TILE_RESOURCE[table.board.tiles[table.ck.merchant.tile]!.terrain];
    if (resource) rates[resource] = SPECIFIC_PORT_RATE;
  }
  if (table.ck?.thisTurn.fleetGood) rates[table.ck.thisTurn.fleetGood] = SPECIFIC_PORT_RATE;
  return rates;
}

export function longestRoadLength(occ: Occupancy, player: PlayerId): number {
  const own = occ.edgeOwner.flatMap((o, e) => (o === player ? [e as EdgeId] : []));
  if (own.length === 0) return 0;
  const used = new Set<EdgeId>();

  const walk = (v: VertexId, isStart: boolean): number => {
    if (!isStart && !passable(occ, player, v)) return 0;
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
