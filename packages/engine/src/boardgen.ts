import { randomInt, shuffleInPlace } from './rng.js';
import { topology } from './topology.js';
import type { Board, EdgeId, PortKind, Rng, Terrain, Tile, TileId } from './types.js';

type Layout = Board['layout'];

interface LayoutRecipe {
  terrain: Record<Terrain, number>;
  tokens: Record<number, number>;
  ports: Record<PortKind, number>;
}

const RECIPES: Record<Layout, LayoutRecipe> = {
  standard: {
    terrain: { hills: 3, forest: 4, pasture: 4, fields: 4, mountains: 3, desert: 1 },
    tokens: { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 1 },
    ports: { any: 4, brick: 1, lumber: 1, wool: 1, grain: 1, ore: 1 },
  },
  extended: {
    terrain: { hills: 5, forest: 6, pasture: 6, fields: 6, mountains: 5, desert: 2 },
    tokens: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 },
    ports: { any: 5, brick: 1, lumber: 1, wool: 2, grain: 1, ore: 1 },
  },
};

const HOT_TOKENS = new Set([6, 8]);
const MAX_TOKEN_ATTEMPTS = 1000;

function expand<K extends string | number>(counts: Record<K, number>, parse: (key: string) => K): K[] {
  return Object.entries(counts).flatMap(([key, n]) => Array.from({ length: n as number }, () => parse(key)));
}

export function tileNeighbors(layout: Layout): TileId[][] {
  const topo = topology(layout);
  const neighbors: TileId[][] = topo.tileCoords.map(() => []);
  for (const tiles of topo.edgeTiles) {
    if (tiles.length !== 2) continue;
    const [a, b] = tiles as [TileId, TileId];
    neighbors[a]!.push(b);
    neighbors[b]!.push(a);
  }
  return neighbors;
}

function placeTokens(rng: Rng, terrain: Terrain[], recipe: LayoutRecipe, neighbors: TileId[][]): (number | null)[] {
  const tokens = expand(recipe.tokens, Number);
  const hot = tokens.filter((t) => HOT_TOKENS.has(t));
  const cold = tokens.filter((t) => !HOT_TOKENS.has(t));
  const productive = terrain.flatMap((t, i) => (t === 'desert' ? [] : [i]));

  for (let attempt = 0; attempt < MAX_TOKEN_ATTEMPTS; attempt++) {
    const order = shuffleInPlace(rng, [...productive]);
    const hotTiles: number[] = [];
    for (const tile of order) {
      if (hotTiles.length === hot.length) break;
      if (neighbors[tile]!.some((n) => hotTiles.includes(n))) continue;
      hotTiles.push(tile);
    }
    if (hotTiles.length < hot.length) continue;

    const result: (number | null)[] = terrain.map(() => null);
    const hotShuffled = shuffleInPlace(rng, [...hot]);
    hotTiles.forEach((tile, i) => (result[tile] = hotShuffled[i]!));
    const coldShuffled = shuffleInPlace(rng, [...cold]);
    productive.filter((t) => !hotTiles.includes(t)).forEach((tile, i) => (result[tile] = coldShuffled[i]!));
    return result;
  }
  throw new Error('could not place number tokens');
}

function placePorts(rng: Rng, layout: Layout, recipe: LayoutRecipe): Board['ports'] {
  const coast = topology(layout).coastalEdges;
  const kinds = shuffleInPlace(rng, expand(recipe.ports, (k) => k as PortKind));
  const spacing = coast.length / kinds.length;
  const offset = randomInt(rng, coast.length);
  return kinds.map((kind, i) => ({
    edge: coast[(offset + Math.floor(i * spacing)) % coast.length] as EdgeId,
    kind,
  }));
}

export function generateBoard(layout: Layout, rng: Rng): { board: Board; robber: TileId } {
  const recipe = RECIPES[layout];
  const coords = topology(layout).tileCoords;
  const terrain = shuffleInPlace(rng, expand(recipe.terrain, (k) => k as Terrain));
  const tokens = placeTokens(rng, terrain, recipe, tileNeighbors(layout));
  const tiles: Tile[] = coords.map(({ q, r }, i) => ({
    id: i as TileId,
    q,
    r,
    terrain: terrain[i]!,
    token: tokens[i]!,
  }));
  const robber = tiles.find((t) => t.terrain === 'desert')!.id;
  return { board: { layout, tiles, ports: placePorts(rng, layout, recipe) }, robber };
}
