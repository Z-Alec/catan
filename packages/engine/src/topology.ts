import type { Board, EdgeId, TileId, VertexId } from './types.js';

export interface Point {
  x: number;
  y: number;
}

export interface TileCoord {
  q: number;
  r: number;
}

export interface Topology {
  tileCoords: TileCoord[];
  tileCenters: Point[];
  tileVertices: VertexId[][];
  tileEdges: EdgeId[][];
  vertexPositions: Point[];
  vertexTiles: TileId[][];
  vertexEdges: EdgeId[][];
  vertexNeighbors: VertexId[][];
  edgeVertices: [VertexId, VertexId][];
  edgeTiles: TileId[][];
  coastalEdges: EdgeId[];
}

const SQRT3 = Math.sqrt(3);

const ROWS: Record<Board['layout'], { r: number; qStart: number; length: number }[]> = {
  standard: [
    { r: -2, qStart: 0, length: 3 },
    { r: -1, qStart: -1, length: 4 },
    { r: 0, qStart: -2, length: 5 },
    { r: 1, qStart: -2, length: 4 },
    { r: 2, qStart: -2, length: 3 },
  ],
  extended: [
    { r: -3, qStart: 0, length: 3 },
    { r: -2, qStart: -1, length: 4 },
    { r: -1, qStart: -2, length: 5 },
    { r: 0, qStart: -3, length: 6 },
    { r: 1, qStart: -3, length: 5 },
    { r: 2, qStart: -3, length: 4 },
    { r: 3, qStart: -3, length: 3 },
  ],
};

export function layoutCoords(layout: Board['layout']): TileCoord[] {
  return ROWS[layout].flatMap(({ r, qStart, length }) =>
    Array.from({ length }, (_, i) => ({ q: qStart + i, r })),
  );
}

export function hexCenter({ q, r }: TileCoord): Point {
  return { x: SQRT3 * (q + r / 2), y: 1.5 * r };
}

export function hexCorner(center: Point, corner: number): Point {
  const angle = (Math.PI / 180) * (60 * corner - 30);
  return { x: center.x + Math.cos(angle), y: center.y + Math.sin(angle) };
}

const pointKey = (p: Point) => `${Math.round(p.x * 1000) + 0},${Math.round(p.y * 1000) + 0}`;

function buildTopology(layout: Board['layout']): Topology {
  const tileCoords = layoutCoords(layout);
  const tileCenters = tileCoords.map(hexCenter);
  const vertexIndex = new Map<string, VertexId>();
  const vertexPositions: Point[] = [];
  const edgeIndex = new Map<string, EdgeId>();
  const edgeVertices: [VertexId, VertexId][] = [];

  const vertexAt = (p: Point): VertexId => {
    const key = pointKey(p);
    const existing = vertexIndex.get(key);
    if (existing !== undefined) return existing;
    const id = vertexPositions.length as VertexId;
    vertexIndex.set(key, id);
    vertexPositions.push(p);
    return id;
  };

  const edgeBetween = (a: VertexId, b: VertexId): EdgeId => {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const key = `${lo}-${hi}`;
    const existing = edgeIndex.get(key);
    if (existing !== undefined) return existing;
    const id = edgeVertices.length as EdgeId;
    edgeIndex.set(key, id);
    edgeVertices.push([lo, hi]);
    return id;
  };

  const tileVertices = tileCenters.map((c) => Array.from({ length: 6 }, (_, i) => vertexAt(hexCorner(c, i))));
  const tileEdges = tileVertices.map((vs) => vs.map((v, i) => edgeBetween(v, vs[(i + 1) % 6]!)));

  const vertexTiles: TileId[][] = vertexPositions.map(() => []);
  const edgeTiles: TileId[][] = edgeVertices.map(() => []);
  tileVertices.forEach((vs, t) => vs.forEach((v) => vertexTiles[v]!.push(t as TileId)));
  tileEdges.forEach((es, t) => es.forEach((e) => edgeTiles[e]!.push(t as TileId)));

  const vertexEdges: EdgeId[][] = vertexPositions.map(() => []);
  const vertexNeighbors: VertexId[][] = vertexPositions.map(() => []);
  edgeVertices.forEach(([a, b], e) => {
    vertexEdges[a]!.push(e as EdgeId);
    vertexEdges[b]!.push(e as EdgeId);
    vertexNeighbors[a]!.push(b);
    vertexNeighbors[b]!.push(a);
  });

  const coastalEdges = orderCoast(
    edgeTiles.flatMap((ts, e) => (ts.length === 1 ? [e as EdgeId] : [])),
    edgeVertices,
    vertexPositions,
  );

  return {
    tileCoords,
    tileCenters,
    tileVertices,
    tileEdges,
    vertexPositions,
    vertexTiles,
    vertexEdges,
    vertexNeighbors,
    edgeVertices,
    edgeTiles,
    coastalEdges,
  };
}

function orderCoast(edges: EdgeId[], edgeVertices: [VertexId, VertexId][], positions: Point[]): EdgeId[] {
  const angleOf = (e: EdgeId) => {
    const [a, b] = edgeVertices[e]!;
    const pa = positions[a]!;
    const pb = positions[b]!;
    return Math.atan2((pa.y + pb.y) / 2, (pa.x + pb.x) / 2);
  };
  return [...edges].sort((x, y) => angleOf(x) - angleOf(y));
}

const cache = new Map<Board['layout'], Topology>();

export function topology(layout: Board['layout']): Topology {
  let t = cache.get(layout);
  if (!t) {
    t = buildTopology(layout);
    cache.set(layout, t);
  }
  return t;
}

export function edgeBetweenVertices(topo: Topology, a: VertexId, b: VertexId): EdgeId | null {
  return topo.vertexEdges[a]!.find((e) => topo.edgeVertices[e]!.includes(b)) ?? null;
}
