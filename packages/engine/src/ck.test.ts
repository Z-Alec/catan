import { describe, expect, it } from 'vitest';
import { emptyHand } from './cards.js';
import { placementHints } from './hints.js';
import { tradeRates } from './rules.js';
import { victoryPoints } from './scoring.js';
import { act, current, emptyCkMainPhase, emptyMainPhase, newGame, refuse, rollExactly, rollFaces, seatOf } from './testing.js';
import { autoAct, turnSeconds } from './timeout.js';
import { edgeBetweenVertices, topology } from './topology.js';
import { viewFor } from './view.js';
import type { CardBundle, GameState, Hand, Knight, PlayerId, VertexId } from './types.js';

const topo = topology('standard');

function handWith(bundle: CardBundle): Hand {
  return { ...emptyHand(), ...bundle };
}

function path(length: number, from = 0): VertexId[] {
  const walk = (acc: VertexId[]): VertexId[] | null => {
    if (acc.length === length) return acc;
    for (const n of topo.vertexNeighbors[acc.at(-1)!]!) {
      if (acc.includes(n)) continue;
      const found = walk([...acc, n]);
      if (found) return found;
    }
    return null;
  };
  return walk([from as VertexId])!;
}

function roadsAlong(vertices: VertexId[]) {
  return vertices.slice(1).map((v, i) => edgeBetweenVertices(topo, vertices[i]!, v)!);
}

function knight(vertex: VertexId, level: 1 | 2 | 3, active: boolean): Knight {
  return { vertex, level, active, activatedOnTurn: active ? 0 : null, promotedOnTurn: null };
}

function farApart(): VertexId[] {
  const picked: VertexId[] = [];
  for (let v = 0; v < topo.vertexPositions.length && picked.length < 6; v++) {
    const near = picked.some((p) => p === v || topo.vertexNeighbors[p]!.includes(v as VertexId));
    if (!near) picked.push(v as VertexId);
  }
  return picked;
}

function threeSeats(seed: number, phase: GameState['phase'] = { kind: 'main' }) {
  const state: GameState = { ...emptyCkMainPhase(3, seed), phase };
  const [a, b, c] = state.order as [PlayerId, PlayerId, PlayerId];
  return { state, a, b, c };
}

describe('Cities & Knights setup', () => {
  it('places a settlement, then a city that pays starting resources, then enters the turn loop', () => {
    let state = newGame(3, 7, { expansion: 'ck' });
    while (state.phase.kind === 'setup') state = autoAct(state, 0).state;
    expect(state.phase.kind).toBe('preRoll');
    for (const p of state.players) {
      expect(p.settlements).toHaveLength(1);
      expect(p.cities).toHaveLength(1);
      expect(p.roads).toHaveLength(2);
      const produce = { hills: 'brick', forest: 'lumber', pasture: 'wool', fields: 'grain', mountains: 'ore' } as const;
      const expected = emptyHand();
      for (const t of topo.vertexTiles[p.cities[0]!]!) {
        const terrain = state.board.tiles[t]!.terrain;
        if (terrain !== 'desert') expected[produce[terrain]] += 1;
      }
      expect(p.hand).toEqual(expected);
    }
    expect(state.devDeck).toEqual([]);
  });
});

describe('barbarians', () => {
  function onTheBrink(state: GameState): GameState {
    return { ...state, ck: { ...state.ck!, barbarianPosition: 6 } };
  }

  it('give the single strongest defender a point when the island holds', () => {
    const { state, a } = threeSeats(1, { kind: 'preRoll' });
    const [city, post] = farApart();
    seatOf(state, a).cities = [city!];
    seatOf(state, a).ck!.knights = [knight(post!, 1, true)];
    const after = rollExactly(onTheBrink(state), 2, 'barbarian');
    expect(after.log.map((e) => e.event).find((e) => e.type === 'barbarianAttack')).toMatchObject({ strength: 1, defense: 1, won: true });
    expect(after.ck!.barbarianAttacks).toBe(1);
    expect(after.ck!.barbarianPosition).toBe(0);
    expect(seatOf(after, a).ck!.defenderPoints).toBe(1);
    expect(seatOf(after, a).ck!.knights[0]!.active).toBe(false);
    expect(victoryPoints(after, a)).toBe(3);
    expect(after.phase.kind).toBe('main');
  });

  it('let tied top defenders each pick a progress card instead', () => {
    const { state, a, b } = threeSeats(2, { kind: 'preRoll' });
    const [city, postA, postB] = farApart();
    seatOf(state, a).cities = [city!];
    seatOf(state, a).ck!.knights = [knight(postA!, 1, true)];
    seatOf(state, b).ck!.knights = [knight(postB!, 1, true)];
    let after = rollExactly(onTheBrink(state), 2, 'barbarian');
    expect(after.phase).toMatchObject({ kind: 'ckChooseProgress', pending: expect.arrayContaining([a, b]) });
    expect(seatOf(after, a).ck!.defenderPoints).toBe(0);
    after = act(after, a, { type: 'chooseProgressTrack', track: 'science' });
    after = act(after, b, { type: 'chooseProgressTrack', track: 'trade' });
    const drawn = (id: PlayerId) => seatOf(after, id).ck!.progressCards.length + seatOf(after, id).ck!.vpCards.length;
    expect(drawn(a)).toBe(1);
    expect(drawn(b)).toBe(1);
    expect(after.phase.kind).toBe('main');
  });

  it('make the weakest city owner lose a city when the island falls, and spare players without cities', () => {
    const { state, a, b, c } = threeSeats(3, { kind: 'preRoll' });
    const [cityA1, cityA2, cityB, post] = farApart();
    seatOf(state, a).cities = [cityA1!, cityA2!];
    seatOf(state, a).ck!.walls = [cityA1!];
    seatOf(state, b).cities = [cityB!];
    seatOf(state, b).ck!.knights = [knight(post!, 1, true)];
    let after = rollExactly(onTheBrink(state), 2, 'barbarian');
    const attack = after.log.map((e) => e.event).find((e) => e.type === 'barbarianAttack');
    expect(attack).toMatchObject({ won: false, strength: 3, defense: 1, losers: [a] });
    expect(after.phase).toMatchObject({ kind: 'ckLoseCity', pending: [a] });
    expect(refuse(after, c, { type: 'loseCity', vertex: cityB! })).toMatch(/not your turn/i);
    after = act(after, a, { type: 'loseCity', vertex: cityA1! });
    expect(seatOf(after, a).cities).toEqual([cityA2]);
    expect(seatOf(after, a).settlements).toEqual([cityA1]);
    expect(seatOf(after, a).ck!.walls).toEqual([]);
    expect(seatOf(after, b).cities).toEqual([cityB]);
    expect(after.phase.kind).toBe('main');
  });

  it('never take a metropolis city', () => {
    const { state, a } = threeSeats(4, { kind: 'preRoll' });
    const [metro] = farApart();
    seatOf(state, a).cities = [metro!];
    const primed: GameState = onTheBrink({ ...state, ck: { ...state.ck!, metropolises: { ...state.ck!.metropolises, trade: { owner: a, vertex: metro! } } } });
    const after = rollExactly(primed, 2, 'barbarian');
    expect(seatOf(after, a).cities).toEqual([metro]);
    expect(after.phase.kind).toBe('main');
  });
});

describe('robber lock', () => {
  it('keeps the robber in place on a 7 until the first attack, but still forces discards', () => {
    const { state, a } = threeSeats(5, { kind: 'preRoll' });
    seatOf(state, a).hand = handWith({ brick: 8 });
    let after = rollExactly(state, 7);
    expect(after.phase).toMatchObject({ kind: 'discard', pending: { [a]: 4 }, then: { kind: 'main' } });
    after = act(after, a, { type: 'discard', cards: { brick: 4 } });
    expect(after.phase.kind).toBe('main');
    expect(after.robber).toBe(state.robber);

    const unlocked: GameState = { ...state, ck: { ...state.ck!, barbarianAttacks: 1 } };
    expect(rollExactly(unlocked, 7).phase).toMatchObject({ kind: 'discard', then: { kind: 'moveRobber' } });
  });

  it('counts commodities toward the hand limit and lets walls raise it', () => {
    const { state, a } = threeSeats(6, { kind: 'preRoll' });
    seatOf(state, a).hand = handWith({ cloth: 4, coin: 4 });
    expect(rollExactly(state, 7).phase).toMatchObject({ kind: 'discard', pending: { [a]: 4 } });
    const [city] = farApart();
    seatOf(state, a).cities = [city!];
    seatOf(state, a).ck!.walls = [city!];
    expect(rollExactly(state, 7).phase.kind).toBe('main');
  });
});

describe('progress draws on the event die', () => {
  it('lets level L draw when the red die is at most L + 1', () => {
    const { state, a, b } = threeSeats(8, { kind: 'preRoll' });
    seatOf(state, a).ck!.improvements.politics = 1;
    seatOf(state, b).ck!.improvements.politics = 0;
    const hit = rollFaces(state, 2, 3, 'politics');
    expect(seatOf(hit, a).ck!.progressCards.length + seatOf(hit, a).ck!.vpCards.length).toBe(1);
    expect(seatOf(hit, b).ck!.progressCards.length + seatOf(hit, b).ck!.vpCards.length).toBe(0);
    const miss = rollFaces(state, 3, 2, 'politics');
    expect(seatOf(miss, a).ck!.progressCards.length + seatOf(miss, a).ck!.vpCards.length).toBe(0);
  });

  it('forces a discard down to four cards', () => {
    const { state, a } = threeSeats(9, { kind: 'preRoll' });
    seatOf(state, a).ck!.improvements.science = 1;
    seatOf(state, a).ck!.progressCards = ['crane', 'crane', 'smith', 'smith'];
    state.ck!.progressDecks.science = state.ck!.progressDecks.science.filter((c) => c !== 'printer');
    const hit = rollFaces(state, 1, 2, 'science');
    expect(hit.phase).toMatchObject({ kind: 'ckDiscardProgress', pending: [a] });
    const after = act(hit, a, { type: 'discardProgress', card: 'crane' });
    expect(seatOf(after, a).ck!.progressCards).toHaveLength(4);
    expect(after.phase.kind).toBe('main');
  });
});

describe('aqueduct', () => {
  it('offers a free resource when a roll gives you nothing', () => {
    const { state, a, b } = threeSeats(10, { kind: 'preRoll' });
    seatOf(state, a).ck!.improvements.science = 3;
    let after = rollExactly(state, 2);
    expect(after.phase).toMatchObject({ kind: 'ckChooseAqueduct', pending: [a] });
    expect(refuse(after, b, { type: 'chooseAqueduct', card: 'ore' })).toMatch(/not your turn/i);
    after = act(after, a, { type: 'chooseAqueduct', card: 'ore' });
    expect(seatOf(after, a).hand.ore).toBe(1);
    expect(after.phase.kind).toBe('main');
  });

  it('does not trigger on a 7', () => {
    const { state, a } = threeSeats(11, { kind: 'preRoll' });
    seatOf(state, a).ck!.improvements.science = 3;
    expect(rollExactly(state, 7).phase.kind).toBe('main');
  });
});

describe('city improvements and metropolises', () => {
  it('costs n commodities for level n and needs a city', () => {
    const { state, a } = threeSeats(12);
    seatOf(state, a).hand = handWith({ cloth: 3 });
    expect(refuse(state, a, { type: 'improve', track: 'trade' })).toMatch(/cannot improve/);
    const [city] = farApart();
    seatOf(state, a).cities = [city!];
    let after = act(state, a, { type: 'improve', track: 'trade' });
    expect(seatOf(after, a).hand.cloth).toBe(2);
    after = act(after, a, { type: 'improve', track: 'trade' });
    expect(seatOf(after, a).hand.cloth).toBe(0);
    expect(seatOf(after, a).ck!.improvements.trade).toBe(2);
    expect(refuse(after, a, { type: 'improve', track: 'trade' })).toMatch(/afford/);
  });

  it('awards the metropolis at level 4 and lets a level 5 rival take it', () => {
    const { state, a, b } = threeSeats(13);
    const [cityA, cityB] = farApart();
    seatOf(state, a).cities = [cityA!];
    seatOf(state, b).cities = [cityB!];
    seatOf(state, a).ck!.improvements.trade = 3;
    seatOf(state, a).hand = handWith({ cloth: 4 });
    let s = act(state, a, { type: 'improve', track: 'trade' });
    expect(s.phase).toMatchObject({ kind: 'ckPlaceMetropolis', player: a, track: 'trade' });
    s = act(s, a, { type: 'placeMetropolis', vertex: cityA! });
    expect(s.ck!.metropolises.trade).toEqual({ owner: a, vertex: cityA });
    expect(victoryPoints(s, a)).toBe(4);

    s = { ...s, turnIndex: s.order.indexOf(b) };
    seatOf(s, b).ck!.improvements.trade = 3;
    seatOf(s, b).hand = handWith({ cloth: 9 });
    s = act(s, b, { type: 'improve', track: 'trade' });
    expect(s.phase.kind).toBe('main');
    expect(s.ck!.metropolises.trade!.owner).toBe(a);
    s = act(s, b, { type: 'improve', track: 'trade' });
    expect(s.phase).toMatchObject({ kind: 'ckPlaceMetropolis', player: b });
    s = act(s, b, { type: 'placeMetropolis', vertex: cityB! });
    expect(s.ck!.metropolises.trade).toEqual({ owner: b, vertex: cityB });
    expect(victoryPoints(s, a)).toBe(2);
    expect(victoryPoints(s, b)).toBe(4);

    s = { ...s, turnIndex: s.order.indexOf(a) };
    seatOf(s, a).hand = handWith({ cloth: 9 });
    expect(refuse(s, a, { type: 'improve', track: 'trade' })).toMatch(/cannot improve/);
    expect(placementHints(viewFor(s, a), a).improve).not.toContain('trade');
  });

  it('opens commodity trading at trade level 3', () => {
    const { state, a } = threeSeats(14);
    expect(tradeRates(state, a).cloth).toBe(4);
    seatOf(state, a).ck!.improvements.trade = 3;
    expect(tradeRates(state, a).cloth).toBe(2);
    expect(tradeRates(state, a).brick).toBe(4);
  });
});

describe('knights', () => {
  it('build on the road network, activate, and cannot act on the activation turn', () => {
    const { state, a } = threeSeats(15);
    const [v0, v1, v2] = path(3);
    seatOf(state, a).settlements = [v0!];
    seatOf(state, a).roads = roadsAlong([v0!, v1!, v2!]);
    seatOf(state, a).hand = handWith({ wool: 1, ore: 1, grain: 1 });
    const hints = placementHints(viewFor(state, a), a);
    expect(hints.knights).toEqual([v1, v2]);
    let s = act(state, a, { type: 'buildKnight', vertex: v1! });
    s = act(s, a, { type: 'activateKnight', vertex: v1! });
    expect(seatOf(s, a).hand).toEqual(emptyHand());
    expect(refuse(s, a, { type: 'moveKnight', from: v1!, to: v2! })).toMatch(/turn it was activated/);
    const nextTurn = { ...s, turnNumber: s.turnNumber + 1 };
    s = act(nextTurn, a, { type: 'moveKnight', from: v1!, to: v2! });
    expect(seatOf(s, a).ck!.knights[0]).toMatchObject({ vertex: v2, active: false });
  });

  it('displace a weaker knight, who may relocate along their own roads', () => {
    const { state, a, b } = threeSeats(16);
    const [v0, v1, v2, v3] = path(4);
    seatOf(state, a).roads = roadsAlong([v0!, v1!, v2!]);
    seatOf(state, a).ck!.knights = [knight(v0!, 2, true)];
    seatOf(state, b).roads = roadsAlong([v2!, v3!]);
    seatOf(state, b).ck!.knights = [knight(v2!, 1, false)];
    const hints = placementHints(viewFor(state, a), a);
    expect(hints.knight.displace[v0!]).toEqual([v2]);
    expect(hints.knight.moves[v0!]).toEqual([v1]);
    let s = act(state, a, { type: 'moveKnight', from: v0!, to: v2! });
    expect(s.phase).toMatchObject({ kind: 'ckDisplacedKnight', owner: b, from: v2 });
    expect(placementHints(viewFor(s, b), b).relocate).toEqual([v3]);
    s = act(s, b, { type: 'relocateKnight', to: v3! });
    expect(seatOf(s, b).ck!.knights[0]).toMatchObject({ vertex: v3, level: 1 });
    expect(seatOf(s, a).ck!.knights[0]).toMatchObject({ vertex: v2, active: false });
    expect(s.phase.kind).toBe('main');
  });

  it('cannot displace an equal or stronger knight', () => {
    const { state, a, b } = threeSeats(17);
    const [v0, v1] = path(2);
    seatOf(state, a).roads = roadsAlong([v0!, v1!]);
    seatOf(state, a).ck!.knights = [knight(v0!, 1, true)];
    seatOf(state, b).ck!.knights = [knight(v1!, 1, false)];
    expect(refuse(state, a, { type: 'moveKnight', from: v0!, to: v1! })).toMatch(/cannot reach/);
  });

  it('block opponent roads and break their longest road', () => {
    const { state, a, b } = threeSeats(18);
    const [v0, v1, v2, v3, v4, v5, v6] = path(7);
    seatOf(state, a).roads = roadsAlong([v0!, v1!, v2!, v3!, v4!, v5!, v6!]);
    const open = viewFor(state, a).players.find((p) => p.id === a)!.longestRoadLength;
    expect(open).toBe(6);
    seatOf(state, b).ck!.knights = [knight(v3!, 1, false)];
    const blocked = viewFor(state, a).players.find((p) => p.id === a)!.longestRoadLength;
    expect(blocked).toBe(3);
    seatOf(state, a).hand = handWith({ brick: 1, lumber: 1 });
    const hints = placementHints(viewFor(state, a), a);
    const throughKnight = topo.vertexEdges[v3!]!.filter((e) => !seatOf(state, a).roads.includes(e));
    for (const e of throughKnight) expect(hints.roads).not.toContain(e);
  });

  it('respect two per rank and need politics 3 for rank 3', () => {
    const { state, a } = threeSeats(19);
    const [v0, v1, v2, v3] = path(4);
    seatOf(state, a).roads = roadsAlong([v0!, v1!, v2!, v3!]);
    seatOf(state, a).ck!.knights = [knight(v0!, 1, false), knight(v1!, 1, false), knight(v2!, 2, false)];
    seatOf(state, a).hand = handWith({ wool: 5, ore: 5 });
    expect(refuse(state, a, { type: 'buildKnight', vertex: v3! })).toMatch(/no basic knight/);
    let s = act(state, a, { type: 'promoteKnight', vertex: v0! });
    expect(refuse(s, a, { type: 'promoteKnight', vertex: v1! })).toMatch(/cannot be promoted/);
    expect(refuse(s, a, { type: 'promoteKnight', vertex: v2! })).toMatch(/cannot be promoted/);
    seatOf(s, a).ck!.improvements.politics = 3;
    s = act(s, a, { type: 'promoteKnight', vertex: v2! });
    expect(seatOf(s, a).ck!.knights.find((k) => k.vertex === v2)!.level).toBe(3);
  });

  it('chase the robber only when adjacent and only after the first attack', () => {
    const { state, a } = threeSeats(20);
    const tile = state.board.tiles.find((t) => t.id !== state.robber)!.id;
    const corner = topo.tileVertices[tile]![0]!;
    seatOf(state, a).ck!.knights = [knight(corner, 1, true)];
    const unlocked: GameState = { ...state, robber: tile, ck: { ...state.ck!, barbarianAttacks: 1 } };
    expect(refuse({ ...state, robber: tile }, a, { type: 'chaseRobber', knight: corner })).toMatch(/stays put/);
    expect(refuse(unlocked, a, { type: 'chaseRobber', knight: topo.tileVertices[state.robber]![0]! })).toMatch(/no knight/);
    const s = act(unlocked, a, { type: 'chaseRobber', knight: corner });
    expect(s.phase).toMatchObject({ kind: 'moveRobber', then: { kind: 'main' } });
    expect(seatOf(s, a).ck!.knights[0]!.active).toBe(false);
  });
});

describe('walls', () => {
  it('sit under your cities, at most three, two brick each', () => {
    const { state, a } = threeSeats(21);
    const [c1, c2, c3, c4] = farApart();
    seatOf(state, a).cities = [c1!, c2!, c3!, c4!];
    seatOf(state, a).hand = handWith({ brick: 8 });
    expect(refuse(state, a, { type: 'buildWall', vertex: 1 as VertexId })).toMatch(/cannot build a wall/);
    let s = act(state, a, { type: 'buildWall', vertex: c1! });
    expect(refuse(s, a, { type: 'buildWall', vertex: c1! })).toMatch(/cannot build a wall/);
    s = act(s, a, { type: 'buildWall', vertex: c2! });
    s = act(s, a, { type: 'buildWall', vertex: c3! });
    expect(seatOf(s, a).hand.brick).toBe(2);
    expect(placementHints(viewFor(s, a), a).walls).toEqual([]);
    expect(refuse(s, a, { type: 'buildWall', vertex: c4! })).toMatch(/cannot build a wall/);
  });
});

describe('progress cards', () => {
  it('alchemist sets both number dice before the roll', () => {
    const { state, a } = threeSeats(22);
    const tile = state.board.tiles.find((t) => t.token === 6)!;
    seatOf(state, a).settlements = [topo.tileVertices[tile.id]![0]!];
    seatOf(state, a).ck!.progressCards = ['alchemist'];
    const preRoll: GameState = { ...state, phase: { kind: 'preRoll' } };
    expect(refuse(preRoll, a, { type: 'playProgress', play: { card: 'alchemist', red: 7, yellow: 1 } })).toMatch(/1 to 6/);
    const s = act(preRoll, a, { type: 'playProgress', play: { card: 'alchemist', red: 2, yellow: 4 } });
    expect(s.lastRoll).toMatchObject({ red: 2, yellow: 4 });
    expect(s.lastRoll!.event).not.toBeNull();
    expect(seatOf(s, a).ck!.progressCards).toEqual([]);
    expect(s.ck!.progressDecks.science[0]).toBe('alchemist');
    const produce = { hills: 'brick', forest: 'lumber', pasture: 'wool', fields: 'grain', mountains: 'ore' } as const;
    const resource = produce[tile.terrain as keyof typeof produce];
    if (tile.id !== s.robber) expect(seatOf(s, a).hand[resource]).toBeGreaterThanOrEqual(1);
    expect(refuse({ ...state, phase: { kind: 'main' } }, a, { type: 'playProgress', play: { card: 'alchemist', red: 1, yellow: 1 } })).toMatch(/before you roll/);
  });

  it('road building places two free roads even when you cannot afford a road', () => {
    const { state, a } = threeSeats(21);
    const [home, next] = path(2);
    seatOf(state, a).settlements = [home!];
    seatOf(state, a).roads = roadsAlong([home!, next!]);
    seatOf(state, a).hand = emptyHand();
    seatOf(state, a).ck!.progressCards = ['roadBuildingProgress'];
    const s = act(state, a, { type: 'playProgress', play: { card: 'roadBuildingProgress' } });
    expect(s.phase).toMatchObject({ kind: 'roadBuilding', remaining: 2 });
  });

  it('spy shows one opponent’s hand to you alone and lets you take a card', () => {
    const { state, a, b, c } = threeSeats(23);
    seatOf(state, a).ck!.progressCards = ['spy'];
    seatOf(state, b).ck!.progressCards = ['crane', 'smith'];
    expect(refuse(state, a, { type: 'playProgress', play: { card: 'spy', victim: c } })).toMatch(/no progress cards/);
    let s = act(state, a, { type: 'playProgress', play: { card: 'spy', victim: b } });
    expect(s.phase).toMatchObject({ kind: 'ckSpy', victim: b });
    expect(viewFor(s, a).players.find((p) => p.id === b)!.ck!.progressCards).toEqual(['crane', 'smith']);
    expect(viewFor(s, c).players.find((p) => p.id === b)!.ck!.progressCards).toBeNull();
    s = act(s, a, { type: 'stealProgress', card: 'smith' });
    expect(seatOf(s, a).ck!.progressCards).toEqual(['smith']);
    expect(seatOf(s, b).ck!.progressCards).toEqual(['crane']);
    expect(s.phase.kind).toBe('main');
  });

  it('wedding makes richer players hand over two cards of their choice', () => {
    const { state, a, b, c } = threeSeats(24);
    const [s1, s2] = farApart();
    seatOf(state, b).settlements = [s1!, s2!];
    seatOf(state, b).hand = handWith({ ore: 2, cloth: 1 });
    seatOf(state, c).hand = handWith({ ore: 3 });
    seatOf(state, a).ck!.progressCards = ['wedding'];
    let s = act(state, a, { type: 'playProgress', play: { card: 'wedding' } });
    expect(s.phase).toMatchObject({ kind: 'ckGiveCards', to: a, pending: { [b]: 2 } });
    expect(refuse(s, b, { type: 'giveCards', cards: { ore: 1 } })).toMatch(/exactly 2/);
    s = act(s, b, { type: 'giveCards', cards: { ore: 1, cloth: 1 } });
    expect(seatOf(s, a).hand).toEqual(handWith({ ore: 1, cloth: 1 }));
    expect(seatOf(s, c).hand.ore).toBe(3);
    expect(s.phase.kind).toBe('main');
  });

  it('merchant gives a 2:1 rate on the tile and a point while you hold it', () => {
    const { state, a, b } = threeSeats(25);
    const forest = state.board.tiles.find((t) => t.terrain === 'forest')!;
    const hills = state.board.tiles.find((t) => t.terrain === 'hills' && !topo.tileVertices[t.id]!.some((v) => topo.tileVertices[forest.id]!.includes(v)))!;
    seatOf(state, a).settlements = [topo.tileVertices[forest.id]![0]!];
    seatOf(state, b).settlements = [topo.tileVertices[hills.id]![0]!];
    seatOf(state, a).ck!.progressCards = ['merchant'];
    seatOf(state, b).ck!.progressCards = ['merchant'];
    expect(refuse(state, a, { type: 'playProgress', play: { card: 'merchant', tile: hills.id } })).toMatch(/building next to/);
    let s = act(state, a, { type: 'playProgress', play: { card: 'merchant', tile: forest.id } });
    expect(tradeRates(s, a).lumber).toBe(2);
    expect(victoryPoints(s, a)).toBe(2);
    s = { ...s, turnIndex: s.order.indexOf(b) };
    s = act(s, b, { type: 'playProgress', play: { card: 'merchant', tile: hills.id } });
    expect(victoryPoints(s, a)).toBe(1);
    expect(victoryPoints(s, b)).toBe(2);
    expect(tradeRates(s, a).lumber).toBe(4);
    expect(tradeRates(s, b).brick).toBe(2);
  });

  it('saboteur halves the hands of everyone at or above your score', () => {
    const { state, a, b, c } = threeSeats(26);
    const [sa, sb1, sb2] = farApart();
    seatOf(state, a).settlements = [sa!];
    seatOf(state, b).settlements = [sb1!, sb2!];
    seatOf(state, b).hand = handWith({ ore: 5 });
    seatOf(state, c).hand = handWith({ ore: 4 });
    seatOf(state, a).ck!.progressCards = ['saboteur'];
    const s = act(state, a, { type: 'playProgress', play: { card: 'saboteur' } });
    expect(s.phase).toMatchObject({ kind: 'discard', pending: { [b]: 2 }, then: { kind: 'main' } });
    expect(Object.keys((s.phase as { pending: object }).pending)).toEqual([b]);
  });

  it('engineer builds a wall for free, brick or no brick', () => {
    const { state, a } = threeSeats(29);
    const [city, other] = farApart();
    seatOf(state, a).cities = [city!];
    seatOf(state, a).hand = handWith({});
    seatOf(state, a).ck!.progressCards = ['engineer'];
    expect(refuse(state, a, { type: 'playProgress', play: { card: 'engineer', city: other! } })).toMatch(/cannot build a wall/);
    const s = act(state, a, { type: 'playProgress', play: { card: 'engineer', city: city! } });
    expect(seatOf(s, a).ck!.walls).toEqual([city]);
    expect(seatOf(s, a).hand).toEqual(handWith({}));
  });

  it('go back under their deck after being played', () => {
    const { state, a } = threeSeats(27);
    seatOf(state, a).ck!.progressCards = ['warlord'];
    const before = state.ck!.progressDecks.politics.length;
    const s = act(state, a, { type: 'playProgress', play: { card: 'warlord' } });
    expect(s.ck!.progressDecks.politics).toHaveLength(before + 1);
    expect(s.ck!.progressDecks.politics[0]).toBe('warlord');
  });
});

describe('views', () => {
  it('hide other players’ progress cards and the deck order', () => {
    const { state, a, b } = threeSeats(28);
    seatOf(state, b).ck!.progressCards = ['crane'];
    const view = viewFor(state, a);
    const them = view.players.find((p) => p.id === b)!.ck!;
    expect(them.progressCards).toBeNull();
    expect(them.progressCardCount).toBe(1);
    expect(view.ck!.progressDeckCounts.trade).toBe(18);
    expect(JSON.stringify(view)).not.toContain('progressDecks');
  });
});

describe('special build phase', () => {
  function fivePlayers() {
    const state = emptyMainPhase(5, 29);
    const [a, b, c, d, e] = state.order as [PlayerId, PlayerId, PlayerId, PlayerId, PlayerId];
    return { state, a, b, c, d, e };
  }

  it('visits every other player in order after the turn ends, then moves to the next turn', () => {
    const { state, a, b, c, d, e } = fivePlayers();
    let s = act(state, a, { type: 'endTurn' });
    expect(s.phase).toEqual({ kind: 'specialBuild', builder: b, remaining: [c, d, e] });
    expect(turnSeconds(s)).not.toBeNull();
    for (const builder of [b, c, d, e]) {
      expect(s.phase).toMatchObject({ kind: 'specialBuild', builder });
      s = act(s, builder, { type: 'skip' });
    }
    expect(s.phase).toEqual({ kind: 'preRoll' });
    expect(current(s)).toBe(b);
    expect(s.turnNumber).toBe(2);
  });

  it('lets the builder build and buy, but not trade or play cards', () => {
    const { state, a, b, c } = fivePlayers();
    const [v0, v1] = path(2);
    seatOf(state, b).settlements = [v0!];
    seatOf(state, b).hand = handWith({ brick: 1, lumber: 1, wool: 5, grain: 5, ore: 5 });
    seatOf(state, b).devCards = [{ card: 'knight', boughtOnTurn: 0 }];
    let s = act(state, a, { type: 'endTurn' });
    expect(refuse(s, c, { type: 'placeRoad', edge: roadsAlong([v0!, v1!])[0]! })).toMatch(/not your turn/i);
    expect(refuse(s, b, { type: 'bankTrade', give: { wool: 4 }, get: { brick: 1 } })).toMatch(/right now/);
    expect(refuse(s, b, { type: 'offerTrade', to: 'anyone', give: { wool: 1 }, want: { brick: 1 } })).toMatch(/right now/);
    expect(refuse(s, b, { type: 'playKnight' })).toMatch(/right now/);
    expect(refuse(s, b, { type: 'endTurn' })).toMatch(/right now/);
    s = act(s, b, { type: 'placeRoad', edge: roadsAlong([v0!, v1!])[0]! });
    s = act(s, b, { type: 'buyDev' });
    expect(seatOf(s, b).hand).toEqual(handWith({ wool: 4, grain: 4, ore: 4 }));
    expect(seatOf(s, b).devCards).toHaveLength(2);
    s = act(s, b, { type: 'skip' });
    expect(s.phase).toMatchObject({ kind: 'specialBuild', builder: c });
  });

  it('is auto-passed by the timer', () => {
    const { state, a, b, c } = fivePlayers();
    const s = act(state, a, { type: 'endTurn' });
    const { state: after, actor } = autoAct(s, 9);
    expect(actor).toBe(b);
    expect(after.phase).toMatchObject({ kind: 'specialBuild', builder: c });
    expect(after.log.at(-1)!.event).toEqual({ type: 'buildPassed', player: b, auto: true });
  });

  it('does not happen with four players', () => {
    const state = emptyMainPhase(4, 30);
    expect(act(state, current(state), { type: 'endTurn' }).phase).toEqual({ kind: 'preRoll' });
  });
});
