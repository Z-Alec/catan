import { describe, expect, it } from 'vitest';
import { tileNeighbors } from './boardgen.js';
import { rollDice } from './dice.js';
import { createGame, defaultSettings } from './setup.js';
import { makePlayers, newGame } from './testing.js';
import { topology } from './topology.js';
import { RESOURCES, type GameState, type Terrain } from './types.js';

const countBy = <T extends string | number>(items: readonly T[]) => {
  const counts: Partial<Record<T, number>> = {};
  for (const item of items) counts[item] = (counts[item] ?? 0) + 1;
  return counts;
};

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

const EXPECTED = {
  3: {
    layout: 'standard',
    terrain: { hills: 3, forest: 4, pasture: 4, fields: 4, mountains: 3, desert: 1 },
    tokens: { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 1 },
    ports: { any: 4, brick: 1, lumber: 1, wool: 1, grain: 1, ore: 1 },
    bank: 19,
    dev: { knight: 14, victoryPoint: 5, roadBuilding: 2, yearOfPlenty: 2, monopoly: 2 },
  },
  6: {
    layout: 'extended',
    terrain: { hills: 5, forest: 6, pasture: 6, fields: 6, mountains: 5, desert: 2 },
    tokens: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 },
    ports: { any: 5, brick: 1, lumber: 1, wool: 2, grain: 1, ore: 1 },
    bank: 24,
    dev: { knight: 20, victoryPoint: 5, roadBuilding: 3, yearOfPlenty: 3, monopoly: 3 },
  },
} as const;

describe('createGame', () => {
  for (const players of [3, 6] as const) {
    const expected = EXPECTED[players];
    it(`builds a legal ${expected.layout} board for ${players} players`, () => {
      for (const seed of SEEDS) {
        const game = newGame(players, seed);
        const { tiles, ports, layout } = game.board;
        expect(layout).toBe(expected.layout);
        expect(countBy(tiles.map((t) => t.terrain))).toEqual(expected.terrain);
        expect(countBy(tiles.flatMap((t) => (t.token === null ? [] : [t.token])))).toEqual(expected.tokens);
        for (const tile of tiles) expect(tile.token === null).toBe(tile.terrain === 'desert');
        expect(tiles[game.robber]!.terrain).toBe<Terrain>('desert');

        const neighbors = tileNeighbors(layout);
        const hot = (id: number) => tiles[id]!.token === 6 || tiles[id]!.token === 8;
        for (const tile of tiles) {
          if (hot(tile.id)) expect(neighbors[tile.id]!.some(hot), `6/8 next to 6/8 on seed ${seed}`).toBe(false);
        }

        const topo = topology(layout);
        expect(countBy(ports.map((p) => p.kind))).toEqual(expected.ports);
        const portVertices = ports.flatMap((p) => topo.edgeVertices[p.edge]!);
        expect(new Set(portVertices).size, 'ports never share a corner').toBe(portVertices.length);
        for (const p of ports) expect(topo.coastalEdges).toContain(p.edge);

        for (const r of RESOURCES) expect(game.bank[r]).toBe(expected.bank);
        expect(countBy(game.devDeck)).toEqual(expected.dev);
      }
    });
  }

  it('uses the standard board for 4 players and the extended board for 5', () => {
    expect(newGame(4, 1).board.layout).toBe('standard');
    expect(newGame(5, 1).board.layout).toBe('extended');
  });

  it('is deterministic per seed and varies across seeds', () => {
    expect(newGame(4, 7)).toEqual(newGame(4, 7));
    const orders = new Set(SEEDS.map((s) => newGame(4, s).order.join()));
    const layouts = new Set(SEEDS.map((s) => newGame(4, s).board.tiles.map((t) => t.terrain).join()));
    expect(orders.size).toBeGreaterThan(1);
    expect(layouts.size).toBe(SEEDS.length);
  });

  it('starts in setup with empty hands', () => {
    const game: GameState = newGame(4, 3);
    expect(game.phase).toEqual({ kind: 'setup', round: 1, step: 'settlement', lastVertex: null });
    expect(new Set(game.order)).toEqual(new Set(game.players.map((p) => p.id)));
    for (const p of game.players) expect(Object.values(p.hand).every((n) => n === 0)).toBe(true);
  });

  it('deals commodities, progress decks and no dev cards for Cities & Knights', () => {
    const game = createGame(defaultSettings('ck'), makePlayers(4), 1);
    expect(game.devDeck).toEqual([]);
    expect(game.bank.cloth).toBe(12);
    expect(game.ck?.progressDecks.trade).toHaveLength(18);
    expect(game.ck?.progressDecks.politics).toHaveLength(18);
    expect(game.ck?.progressDecks.science).toHaveLength(18);
    expect(game.players.every((p) => p.ck !== null)).toBe(true);
  });
});

describe('balanced dice', () => {
  it('deals each of the 36 outcomes at most once before reshuffling', () => {
    const rng = { seed: 99 };
    let deck: number[] = [];
    const seen: string[] = [];
    for (let i = 0; i < 32; i++) {
      const next = rollDice('balanced', rng, deck, false);
      deck = next.deck;
      seen.push(`${next.roll.red}-${next.roll.yellow}`);
    }
    expect(new Set(seen).size).toBe(32);
  });

  it('keeps totals close to their expected frequency', () => {
    const rng = { seed: 5 };
    let deck: number[] = [];
    const sevens = { count: 0 };
    const rolls = 3200;
    for (let i = 0; i < rolls; i++) {
      const next = rollDice('balanced', rng, deck, false);
      deck = next.deck;
      if (next.roll.red + next.roll.yellow === 7) sevens.count += 1;
    }
    expect(Math.abs(sevens.count - rolls / 6)).toBeLessThan(rolls / 6 / 10);
  });
});
