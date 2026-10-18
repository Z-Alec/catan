import { PIECE_LIMITS, topology, TRACKS, type EdgeId, type GameView, type Knight, type PlayerId, type PublicPlayer, type TileId, type VertexId } from '@hexlands/engine';
import { playerById } from '../rules';

const FIXED_TOKENS = new Set([2, 6, 8, 12]);
const FRIENDLY_ROBBER_VP = 2;
const FORTRESS_LEVEL = 3;
const BASIC_MAX_KNIGHT_LEVEL = 2;

export interface PlacedKnight extends Knight {
  owner: PlayerId;
}

export function knightsOnBoard(view: GameView): PlacedKnight[] {
  return view.players.flatMap((p) => (p.ck?.knights ?? []).map((k) => ({ ...k, owner: p.id })));
}

export function knightsOf(view: GameView, player: PlayerId): Knight[] {
  return playerById(view, player)?.ck?.knights ?? [];
}

export function activeKnightStrength(player: PublicPlayer): number {
  return (player.ck?.knights ?? []).reduce((sum, k) => sum + (k.active ? k.level : 0), 0);
}

export function citiesOnBoard(view: GameView): number {
  return view.players.reduce((sum, p) => sum + p.cities.length, 0);
}

export function defenseOnBoard(view: GameView): number {
  return view.players.reduce((sum, p) => sum + activeKnightStrength(p), 0);
}

export function metropolisAt(view: GameView, vertex: VertexId) {
  if (!view.ck) return null;
  return TRACKS.find((t) => view.ck?.metropolises[t]?.vertex === vertex) ?? null;
}

export function wallSites(view: GameView, player: PlayerId): VertexId[] {
  const seat = playerById(view, player);
  if (!seat?.ck || seat.ck.walls.length >= PIECE_LIMITS.walls) return [];
  const walls = seat.ck.walls;
  return seat.cities.filter((v) => !walls.includes(v));
}

export function promotableKnights(view: GameView, player: PlayerId): VertexId[] {
  const seat = playerById(view, player);
  if (!seat?.ck) return [];
  const maxLevel = seat.ck.improvements.politics >= FORTRESS_LEVEL ? 3 : BASIC_MAX_KNIGHT_LEVEL;
  const atLevel = (level: number) => (seat.ck?.knights ?? []).filter((k) => k.level === level).length;
  return seat.ck.knights.filter((k) => k.level < maxLevel && atLevel(k.level + 1) < PIECE_LIMITS.knightsPerLevel).map((k) => k.vertex);
}

function networkVertices(view: GameView, player: PlayerId): Set<VertexId> {
  const topo = topology(view.board.layout);
  const seat = playerById(view, player);
  const reached = new Set<VertexId>();
  for (const e of seat?.roads ?? []) for (const v of topo.edgeVertices[e]!) reached.add(v);
  return reached;
}

export function enemyKnightsOnNetwork(view: GameView, player: PlayerId): VertexId[] {
  const network = networkVertices(view, player);
  return knightsOnBoard(view)
    .filter((k) => k.owner !== player && network.has(k.vertex))
    .map((k) => k.vertex);
}

export function openRoads(view: GameView): EdgeId[] {
  const topo = topology(view.board.layout);
  const edgeOwner = new Map<EdgeId, PlayerId>();
  const vertexOwner = new Map<VertexId, PlayerId>();
  for (const p of view.players) {
    for (const e of p.roads) edgeOwner.set(e, p.id);
    for (const v of [...p.settlements, ...p.cities]) vertexOwner.set(v, p.id);
  }
  const looseEnd = (edge: EdgeId, owner: PlayerId, v: VertexId) =>
    vertexOwner.get(v) !== owner && topo.vertexEdges[v]!.every((e) => e === edge || edgeOwner.get(e) !== owner);
  return [...edgeOwner].flatMap(([edge, owner]) => (topo.edgeVertices[edge]!.some((v) => looseEnd(edge, owner, v)) ? [edge] : []));
}

export function tilesTouching(view: GameView, player: PlayerId): Set<TileId> {
  const topo = topology(view.board.layout);
  const seat = playerById(view, player);
  const touched = new Set<TileId>();
  for (const v of [...(seat?.settlements ?? []), ...(seat?.cities ?? [])]) for (const t of topo.vertexTiles[v]!) touched.add(t);
  return touched;
}

export function merchantTiles(view: GameView, player: PlayerId): TileId[] {
  const touched = tilesTouching(view, player);
  return view.board.tiles.filter((t) => t.terrain !== 'desert' && touched.has(t.id)).map((t) => t.id);
}

export function swappableTiles(view: GameView): TileId[] {
  return view.board.tiles.filter((t) => t.token !== null && !FIXED_TOKENS.has(t.token)).map((t) => t.id);
}

export function robberTiles(view: GameView, mover: PlayerId): TileId[] {
  const topo = topology(view.board.layout);
  const elsewhere = view.board.tiles.map((t) => t.id).filter((id) => id !== view.robber);
  if (!view.settings.friendlyRobber) return elsewhere;
  const shielded = new Set(view.players.filter((p) => p.id !== mover && p.publicVp <= FRIENDLY_ROBBER_VP).map((p) => p.id));
  const vertexOwner = new Map<VertexId, PlayerId>();
  for (const p of view.players) for (const v of [...p.settlements, ...p.cities]) vertexOwner.set(v, p.id);
  const friendly = elsewhere.filter((tile) =>
    topo.tileVertices[tile]!.every((v) => {
      const owner = vertexOwner.get(v);
      return owner === undefined || !shielded.has(owner);
    }),
  );
  return friendly.length > 0 ? friendly : elsewhere;
}

export function opponentsWithKnights(view: GameView, player: PlayerId): PlayerId[] {
  return view.players.filter((p) => p.id !== player && (p.ck?.knights.length ?? 0) > 0).map((p) => p.id);
}

export function opponentsWithProgress(view: GameView, player: PlayerId): PlayerId[] {
  return view.players.filter((p) => p.id !== player && (p.ck?.progressCardCount ?? 0) > 0).map((p) => p.id);
}

export function richerOpponents(view: GameView, player: PlayerId): PlayerId[] {
  const mine = playerById(view, player);
  const myVp = mine?.vp ?? mine?.publicVp ?? 0;
  return view.players.filter((p) => p.id !== player && p.publicVp > myVp && p.cardCount > 0).map((p) => p.id);
}
