import { describe, expect, it } from 'vitest';
import { applyAction } from './apply.js';
import { emptyHand } from './cards.js';
import { placementHints } from './hints.js';
import { victoryPoints } from './scoring.js';
import { act, current, emptyMainPhase, newGame, rollExactly, seatOf } from './testing.js';
import { autoAct } from './timeout.js';
import { topology, edgeBetweenVertices } from './topology.js';
import { viewFor } from './view.js';
import type { CardBundle, EdgeId, GameState, Hand, PlayerId, TileId, VertexId } from './types.js';

const topo = topology('standard');

function handWith(bundle: CardBundle): Hand {
  return { ...emptyHand(), ...bundle };
}

function edge(a: VertexId, b: VertexId): EdgeId {
  return edgeBetweenVertices(topo, a, b)!;
}

function pathEdges(path: VertexId[]): EdgeId[] {
  return path.slice(1).map((v, i) => edge(path[i]!, v));
}

function findPath(length: number, avoid: Set<VertexId>, accept: (path: VertexId[]) => boolean): VertexId[] {
  const extend = (path: VertexId[]): VertexId[] | null => {
    if (path.length === length) return accept(path) ? path : null;
    for (const n of topo.vertexNeighbors[path.at(-1)!]!) {
      if (path.includes(n) || avoid.has(n)) continue;
      const found = extend([...path, n]);
      if (found) return found;
    }
    return null;
  };
  for (let v = 0; v < topo.vertexPositions.length; v++) {
    if (avoid.has(v as VertexId)) continue;
    const found = extend([v as VertexId]);
    if (found) return found;
  }
  throw new Error('no path found');
}

function others(state: GameState): PlayerId[] {
  return state.order.filter((id) => id !== current(state));
}

function advanceToTurnOf(state: GameState, player: PlayerId): GameState {
  let s = state;
  do s = autoAct(s, 0).state;
  while (!(current(s) === player && s.phase.kind === 'preRoll'));
  return s;
}

describe('setup', () => {
  it('runs in snake order and pays out for the second settlement', () => {
    let state = newGame(4, 11);
    const placers: PlayerId[] = [];
    while (state.phase.kind === 'setup') {
      if (state.phase.step === 'settlement') placers.push(current(state));
      state = autoAct(state, 0).state;
    }
    const o = state.order;
    expect(placers).toEqual([o[0], o[1], o[2], o[3], o[3], o[2], o[1], o[0]]);
    expect(state.phase.kind).toBe('preRoll');
    expect(current(state)).toBe(o[0]);

    for (const p of state.players) {
      expect(p.settlements).toHaveLength(2);
      expect(p.roads).toHaveLength(2);
      const second = p.settlements[1]!;
      const expected = emptyHand();
      const produce = { hills: 'brick', forest: 'lumber', pasture: 'wool', fields: 'grain', mountains: 'ore' } as const;
      for (const t of topo.vertexTiles[second]!) {
        const terrain = state.board.tiles[t]!.terrain;
        if (terrain !== 'desert') expected[produce[terrain]] += 1;
      }
      expect(p.hand).toEqual(expected);
    }
  });

  it('logs the second settlement payout without counting it as income', () => {
    let state = newGame(4, 11);
    while (state.phase.kind === 'setup') state = autoAct(state, 0).state;
    const payouts = state.log.flatMap(({ event }) => (event.type === 'produced' ? [event.gains] : []));
    const paid = state.players.filter((p) => Object.values(p.hand).some((n) => n > 0));
    expect(payouts).toHaveLength(paid.length);
    for (const p of paid) {
      const gains = payouts.find((g) => g[p.id])![p.id]!;
      expect(handWith(gains)).toEqual(p.hand);
      expect(state.stats.income[p.id]).toEqual({ roll: 0, steal: 0, trade: 0, cards: 0 });
    }
  });

  it('enforces the distance rule and that the road touches the new settlement', () => {
    let state = newGame(3, 2);
    const first = current(state);
    const v = 20 as VertexId;
    state = act(state, first, { type: 'placeSettlement', vertex: v });
    const farEdge = topo.edgeVertices.findIndex(([a, b]) => a !== v && b !== v) as EdgeId;
    expect(applyAction(state, first, { type: 'placeRoad', edge: farEdge }, 0).ok).toBe(false);
    state = act(state, first, { type: 'placeRoad', edge: topo.vertexEdges[v]![0]! });

    const second = current(state);
    const hints = placementHints(viewFor(state, second), second);
    expect(hints.settlements).not.toContain(v);
    for (const n of topo.vertexNeighbors[v]!) {
      expect(hints.settlements).not.toContain(n);
      expect(applyAction(state, second, { type: 'placeSettlement', vertex: n }, 0).ok).toBe(false);
    }
    const twoAway = topo.vertexNeighbors[topo.vertexNeighbors[v]![0]!]!.find((x) => x !== v)!;
    expect(hints.settlements).toContain(twoAway);
    expect(applyAction(state, second, { type: 'placeSettlement', vertex: twoAway }, 0).ok).toBe(true);
  });

  it('lets only the active player place', () => {
    const state = newGame(3, 2);
    const idle = others(state)[0]!;
    const result = applyAction(state, idle, { type: 'placeSettlement', vertex: 0 as VertexId }, 0);
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/not your turn/i) });
  });
});

describe('building in the main phase', () => {
  it('charges costs and respects piece limits', () => {
    let state = emptyMainPhase(3, 4);
    const me = current(state);
    const [a, b] = [0 as VertexId, topo.vertexNeighbors[0]![0]!];
    seatOf(state, me).settlements = [a];
    seatOf(state, me).hand = handWith({ brick: 1, lumber: 1, grain: 2, ore: 3 });
    state = act(state, me, { type: 'placeRoad', edge: edge(a, b) });
    expect(seatOf(state, me).hand).toEqual(handWith({ grain: 2, ore: 3 }));
    state = act(state, me, { type: 'placeCity', vertex: a });
    expect(seatOf(state, me).cities).toEqual([a]);
    expect(seatOf(state, me).settlements).toEqual([]);
    expect(applyAction(state, me, { type: 'placeRoad', edge: topo.vertexEdges[b]!.find((e) => e !== edge(a, b))! }, 0).ok).toBe(false);

    const full = emptyMainPhase(3, 4);
    const seat = seatOf(full, me);
    seat.cities = [0, 10, 20, 30].map((v) => v as VertexId);
    seat.settlements = [40 as VertexId];
    seat.hand = handWith({ grain: 2, ore: 3 });
    expect(placementHints(viewFor(full, me), me).cities).toEqual([]);
    expect(applyAction(full, me, { type: 'placeCity', vertex: 40 as VertexId }, 0).ok).toBe(false);
  });

  it('does not allow building before the dice are rolled', () => {
    const state: GameState = { ...emptyMainPhase(3, 4), phase: { kind: 'preRoll' } };
    const me = current(state);
    seatOf(state, me).settlements = [0 as VertexId];
    seatOf(state, me).hand = handWith({ brick: 1, lumber: 1 });
    expect(applyAction(state, me, { type: 'placeRoad', edge: topo.vertexEdges[0]![0]! }, 0).ok).toBe(false);
  });
});

describe('longest road', () => {
  const aPath = findPath(6, new Set(), (p) => topo.vertexNeighbors[p[3]!]!.length === 3);
  const middle = aPath[3]!;
  const spur = topo.vertexNeighbors[middle]!.find((n) => !aPath.includes(n))!;

  function aHoldsLongestRoad(): { state: GameState; a: PlayerId; b: PlayerId } {
    let state = emptyMainPhase(3, 8);
    const a = current(state);
    const b = others(state)[0]!;
    const seat = seatOf(state, a);
    seat.settlements = [aPath[0]!];
    seat.roads = pathEdges(aPath.slice(0, 5));
    seat.hand = handWith({ brick: 1, lumber: 1 });
    expect(state.longestRoad).toBeNull();
    const result = applyAction(state, a, { type: 'placeRoad', edge: edge(aPath[4]!, aPath[5]!) }, 0);
    if (!result.ok) throw new Error(result.error);
    expect(result.events).toContainEqual({ type: 'longestRoad', player: a });
    state = result.state;
    expect(state.longestRoad).toBe(a);
    return { state: { ...state, turnIndex: state.order.indexOf(b) }, a, b };
  }

  it('is lost when an opponent settlement splits the road and nobody else qualifies', () => {
    const { state, b } = aHoldsLongestRoad();
    seatOf(state, b).roads = [edge(spur, middle)];
    seatOf(state, b).hand = handWith({ brick: 1, lumber: 1, wool: 1, grain: 1 });
    const result = applyAction(state, b, { type: 'placeSettlement', vertex: middle }, 0);
    if (!result.ok) throw new Error(result.error);
    expect(result.state.longestRoad).toBeNull();
    expect(result.events).toContainEqual({ type: 'longestRoad', player: null });
    expect(viewFor(result.state, null).players.find((p) => p.id !== b && p.roads.length > 0)!.longestRoadLength).toBe(3);
  });

  it('stays with the holder on a tie and moves to a strictly longer road', () => {
    const { state: start, a, b } = aHoldsLongestRoad();
    const blocked = new Set(aPath.flatMap((v) => [v, ...topo.vertexNeighbors[v]!]));
    const bPath = findPath(7, blocked, () => true);
    let state = start;
    seatOf(state, b).roads = pathEdges(bPath.slice(0, 5));
    seatOf(state, b).hand = handWith({ brick: 2, lumber: 2 });
    state = act(state, b, { type: 'placeRoad', edge: edge(bPath[4]!, bPath[5]!) });
    expect(state.longestRoad).toBe(a);
    state = act(state, b, { type: 'placeRoad', edge: edge(bPath[5]!, bPath[6]!) });
    expect(state.longestRoad).toBe(b);
  });
});

describe('production', () => {
  function fieldsGame() {
    let state: GameState = { ...emptyMainPhase(3, 21), phase: { kind: 'preRoll' } };
    const tile = state.board.tiles.find((t) => t.terrain === 'fields' && t.id !== state.robber)!;
    const corners = topo.tileVertices[tile.id]!;
    const [a, b] = state.order;
    return { state, tile, a: a!, b: b!, cornerA: corners[0]!, cornerB: corners[3]! };
  }

  it('pays everyone when the bank has enough', () => {
    const { state, tile, a, b, cornerA, cornerB } = fieldsGame();
    seatOf(state, a).settlements = [cornerA];
    seatOf(state, b).cities = [cornerB];
    const after = rollExactly(state, tile.token!);
    expect(seatOf(after, a).hand.grain).toBeGreaterThanOrEqual(1);
    expect(seatOf(after, b).hand.grain).toBeGreaterThanOrEqual(2);
  });

  it('pays nobody a resource the bank cannot cover for several players', () => {
    const { state, tile, a, b, cornerA, cornerB } = fieldsGame();
    seatOf(state, a).settlements = [cornerA];
    seatOf(state, b).settlements = [cornerB];
    state.bank.grain = 1;
    const after = rollExactly(state, tile.token!);
    expect(seatOf(after, a).hand.grain).toBe(0);
    expect(seatOf(after, b).hand.grain).toBe(0);
    expect(after.bank.grain).toBe(1);
    expect(after.log.map((e) => e.event)).toContainEqual({ type: 'bankShort', card: 'grain' });
  });

  it('gives a lone claimant whatever the bank has left', () => {
    const { state, tile, a, cornerA } = fieldsGame();
    seatOf(state, a).cities = [cornerA];
    state.bank.grain = 1;
    const after = rollExactly(state, tile.token!);
    expect(seatOf(after, a).hand.grain).toBe(1);
    expect(after.bank.grain).toBe(0);
  });

  it('skips the tile under the robber', () => {
    const { state, tile, a, cornerA } = fieldsGame();
    seatOf(state, a).settlements = [cornerA];
    const robbed: GameState = { ...state, robber: tile.id };
    const unrobbedMatches = topo.vertexTiles[cornerA]!.filter((t) => {
      const other = robbed.board.tiles[t]!;
      return t !== tile.id && other.terrain === 'fields' && other.token === tile.token;
    });
    const after = rollExactly(robbed, tile.token!);
    expect(seatOf(after, a).hand.grain).toBe(unrobbedMatches.length);
  });
});

describe('rolling a seven', () => {
  it('makes everyone over the limit discard half, rounded down, then the roller moves the robber', () => {
    let state: GameState = { ...emptyMainPhase(4, 5), phase: { kind: 'preRoll' } };
    const [p0, p1, p2, p3] = state.order as [PlayerId, PlayerId, PlayerId, PlayerId];
    seatOf(state, p0).hand = handWith({ brick: 9 });
    seatOf(state, p1).hand = handWith({ ore: 7 });
    seatOf(state, p2).hand = handWith({ wool: 4, grain: 4 });
    seatOf(state, p3).hand = handWith({ lumber: 5, ore: 6 });
    state = rollExactly(state, 7);
    expect(state.phase).toMatchObject({ kind: 'discard', pending: { [p0]: 4, [p2]: 4, [p3]: 5 } });
    expect(applyAction(state, p1, { type: 'discard', cards: { ore: 3 } }, 0).ok).toBe(false);
    expect(applyAction(state, p2, { type: 'discard', cards: { wool: 3 } }, 0).ok).toBe(false);
    expect(applyAction(state, p2, { type: 'discard', cards: { ore: 4 } }, 0).ok).toBe(false);
    expect(applyAction(state, p0, { type: 'moveRobber', tile: 0 as TileId }, 0).ok).toBe(false);

    state = act(state, p3, { type: 'discard', cards: { lumber: 5 } });
    state = act(state, p2, { type: 'discard', cards: { wool: 2, grain: 2 } });
    expect(state.phase.kind).toBe('discard');
    state = act(state, p0, { type: 'discard', cards: { brick: 4 } });
    expect(state.phase.kind).toBe('moveRobber');
    expect(seatOf(state, p3).hand).toEqual(handWith({ ore: 6 }));
    expect(seatOf(state, p1).hand).toEqual(handWith({ ore: 7 }));
  });

  it('honours a custom discard limit', () => {
    let state: GameState = { ...emptyMainPhase(3, 5, { discardLimit: 9 }), phase: { kind: 'preRoll' } };
    for (const id of state.order) seatOf(state, id).hand = handWith({ brick: 9 });
    state = rollExactly(state, 7);
    expect(state.phase.kind).toBe('moveRobber');
  });

  it('steals one card from a chosen neighbour of the robber', () => {
    let state: GameState = { ...emptyMainPhase(3, 6), phase: { kind: 'moveRobber', then: { kind: 'main' } } };
    const [me, b, c] = state.order as [PlayerId, PlayerId, PlayerId];
    const tile = state.board.tiles.find((t) => t.id !== state.robber)!.id;
    const corners = topo.tileVertices[tile]!;
    seatOf(state, b).settlements = [corners[0]!];
    seatOf(state, c).settlements = [corners[3]!];
    seatOf(state, b).hand = handWith({ ore: 2 });
    seatOf(state, c).hand = handWith({ wool: 1 });
    state = act(state, me, { type: 'moveRobber', tile });
    expect(state.phase).toMatchObject({ kind: 'steal', candidates: expect.arrayContaining([b, c]) });
    state = act(state, me, { type: 'steal', victim: c });
    expect(seatOf(state, me).hand).toEqual(handWith({ wool: 1 }));
    expect(seatOf(state, c).hand).toEqual(emptyHand());
    expect(state.phase.kind).toBe('main');
  });
});

describe('friendly robber', () => {
  function robberGame(friendlyRobber: boolean) {
    const state: GameState = {
      ...emptyMainPhase(3, 9, { friendlyRobber }),
      phase: { kind: 'moveRobber', then: { kind: 'main' } },
    };
    const [me, weak] = state.order as [PlayerId, PlayerId];
    const tile = state.board.tiles.find((t) => t.id !== state.robber)!.id;
    seatOf(state, weak).cities = [topo.tileVertices[tile]![0]!];
    return { state, me, weak, tile };
  }

  it('protects tiles touching a player with two or fewer public points', () => {
    const { state, me, tile } = robberGame(true);
    expect(placementHints(viewFor(state, me), me).robberTiles).not.toContain(tile);
    expect(applyAction(state, me, { type: 'moveRobber', tile }, 0).ok).toBe(false);
  });

  it('stops protecting once that player reaches three public points', () => {
    const { state, me, weak, tile } = robberGame(true);
    const far = topo.vertexPositions.findIndex(
      (_, v) => !topo.vertexTiles[v]!.includes(tile) && !topo.vertexNeighbors[v]!.some((n) => topo.vertexTiles[n]!.includes(tile)),
    ) as VertexId;
    seatOf(state, weak).settlements = [far];
    expect(applyAction(state, me, { type: 'moveRobber', tile }, 0).ok).toBe(true);
  });

  it('does nothing when the option is off', () => {
    const { state, me, tile } = robberGame(false);
    expect(applyAction(state, me, { type: 'moveRobber', tile }, 0).ok).toBe(true);
  });
});

describe('development cards', () => {
  function devGame() {
    const state = emptyMainPhase(3, 12);
    const [me, b, c] = state.order as [PlayerId, PlayerId, PlayerId];
    return { state, me, b, c };
  }

  it('cannot be played on the turn they are bought', () => {
    let { state, me } = devGame();
    state.devDeck = ['knight', 'knight'];
    seatOf(state, me).hand = handWith({ wool: 1, grain: 1, ore: 1 });
    state = act(state, me, { type: 'buyDev' });
    expect(seatOf(state, me).devCards).toEqual([{ card: 'knight', boughtOnTurn: state.turnNumber }]);
    const early = applyAction(state, me, { type: 'playKnight' }, 0);
    expect(early).toEqual({ ok: false, error: expect.stringMatching(/turn you bought/) });

    state = act(state, me, { type: 'endTurn' });
    state = advanceToTurnOf(state, me);
    state = act(state, me, { type: 'playKnight' });
    expect(state.phase).toEqual({ kind: 'moveRobber', then: { kind: 'preRoll' } });
    expect(seatOf(state, me).knightsPlayed).toBe(1);
  });

  it('allows only one per turn', () => {
    let { state, me } = devGame();
    seatOf(state, me).devCards = [
      { card: 'monopoly', boughtOnTurn: 0 },
      { card: 'yearOfPlenty', boughtOnTurn: 0 },
    ];
    state = act(state, me, { type: 'playMonopoly', card: 'ore' });
    expect(applyAction(state, me, { type: 'playYearOfPlenty', cards: { ore: 2 } }, 0)).toEqual({
      ok: false,
      error: expect.stringMatching(/already played/),
    });
  });

  it('counts victory point cards as soon as they are bought, without revealing them', () => {
    let { state, me, b } = devGame();
    state.devDeck = ['victoryPoint'];
    seatOf(state, me).hand = handWith({ wool: 1, grain: 1, ore: 1 });
    const before = victoryPoints(state, me);
    state = act(state, me, { type: 'buyDev' });
    expect(victoryPoints(state, me)).toBe(before + 1);
    const seen = viewFor(state, b).players.find((p) => p.id === me)!;
    expect(seen.publicVp).toBe(before);
    expect(seen.vp).toBeNull();
    expect(seen.devCardCount).toBe(1);
  });

  it('monopoly takes every card of one resource from all opponents', () => {
    let { state, me, b, c } = devGame();
    seatOf(state, me).devCards = [{ card: 'monopoly', boughtOnTurn: 0 }];
    seatOf(state, me).hand = handWith({ ore: 1 });
    seatOf(state, b).hand = handWith({ ore: 3, wool: 2 });
    seatOf(state, c).hand = handWith({ ore: 2 });
    const result = applyAction(state, me, { type: 'playMonopoly', card: 'ore' }, 0);
    if (!result.ok) throw new Error(result.error);
    state = result.state;
    expect(seatOf(state, me).hand).toEqual(handWith({ ore: 6 }));
    expect(seatOf(state, b).hand).toEqual(handWith({ wool: 2 }));
    expect(seatOf(state, c).hand).toEqual(emptyHand());
    expect(result.events).toContainEqual({ type: 'monopoly', player: me, card: 'ore', total: 5 });
  });

  it('year of plenty takes two cards from the bank', () => {
    let { state, me } = devGame();
    seatOf(state, me).devCards = [{ card: 'yearOfPlenty', boughtOnTurn: 0 }];
    expect(applyAction(state, me, { type: 'playYearOfPlenty', cards: { ore: 3 } }, 0).ok).toBe(false);
    state = act(state, me, { type: 'playYearOfPlenty', cards: { ore: 1, brick: 1 } });
    expect(seatOf(state, me).hand).toEqual(handWith({ ore: 1, brick: 1 }));
    expect(state.bank.ore).toBe(18);
  });

  it('road building places two free roads and returns to the main phase', () => {
    let { state, me } = devGame();
    const path = findPath(3, new Set(), () => true);
    seatOf(state, me).settlements = [path[0]!];
    seatOf(state, me).devCards = [{ card: 'roadBuilding', boughtOnTurn: 0 }];
    state = act(state, me, { type: 'playRoadBuilding' });
    expect(state.phase).toMatchObject({ kind: 'roadBuilding', remaining: 2 });
    state = act(state, me, { type: 'placeRoad', edge: edge(path[0]!, path[1]!) });
    state = act(state, me, { type: 'placeRoad', edge: edge(path[1]!, path[2]!) });
    expect(state.phase).toEqual({ kind: 'main' });
    expect(seatOf(state, me).roads).toHaveLength(2);
    expect(seatOf(state, me).hand).toEqual(emptyHand());
  });

  it('largest army goes to the first player with three knights and moves only when beaten', () => {
    let { state, me, b } = devGame();
    seatOf(state, me).knightsPlayed = 2;
    seatOf(state, me).devCards = [{ card: 'knight', boughtOnTurn: 0 }];
    state = act(state, me, { type: 'playKnight' });
    expect(state.largestArmy).toBe(me);

    state = { ...state, phase: { kind: 'main' }, turnIndex: state.order.indexOf(b), devPlayedThisTurn: false };
    seatOf(state, b).knightsPlayed = 2;
    seatOf(state, b).devCards = [
      { card: 'knight', boughtOnTurn: 0 },
      { card: 'knight', boughtOnTurn: 0 },
    ];
    state = act(state, b, { type: 'playKnight' });
    expect(state.largestArmy).toBe(me);
    state = { ...state, phase: { kind: 'main' }, devPlayedThisTurn: false };
    state = act(state, b, { type: 'playKnight' });
    expect(state.largestArmy).toBe(b);
  });
});

describe('trading', () => {
  function tradeGame() {
    const state = emptyMainPhase(3, 14);
    const [me, b, c] = state.order as [PlayerId, PlayerId, PlayerId];
    seatOf(state, me).hand = handWith({ brick: 2 });
    seatOf(state, b).hand = handWith({ ore: 1 });
    seatOf(state, c).hand = handWith({ ore: 1, wool: 1 });
    return { state, me, b, c };
  }

  it('swaps cards when the active player confirms with someone who accepted', () => {
    let { state, me, b, c } = tradeGame();
    state = act(state, me, { type: 'offerTrade', to: 'anyone', give: { brick: 1 }, want: { ore: 1 } });
    const id = state.trades[0]!.id;
    expect(applyAction(state, me, { type: 'confirmTrade', trade: id, with: b }, 0).ok).toBe(false);
    state = act(state, b, { type: 'respondTrade', trade: id, response: 'accept' });
    state = act(state, c, { type: 'respondTrade', trade: id, response: 'decline' });
    expect(applyAction(state, me, { type: 'confirmTrade', trade: id, with: c }, 0).ok).toBe(false);
    state = act(state, me, { type: 'confirmTrade', trade: id, with: b });
    expect(seatOf(state, me).hand).toEqual(handWith({ brick: 1, ore: 1 }));
    expect(seatOf(state, b).hand).toEqual(handWith({ brick: 1 }));
    expect(state.trades).toEqual([]);
  });

  it('only lets the active player open a trade, but others may counter', () => {
    let { state, me, c } = tradeGame();
    expect(applyAction(state, c, { type: 'offerTrade', to: me, give: { wool: 1 }, want: { brick: 1 } }, 0).ok).toBe(false);
    state = act(state, me, { type: 'offerTrade', to: 'anyone', give: { brick: 1 }, want: { ore: 1 } });
    const original = state.trades[0]!.id;
    state = act(state, c, { type: 'offerTrade', to: me, give: { wool: 1 }, want: { brick: 2 }, counterOf: original });
    const counter = state.trades.find((t) => t.counterOf === original)!;
    expect(counter).toMatchObject({ from: c, to: me });
    state = act(state, me, { type: 'confirmTrade', trade: counter.id, with: c });
    expect(seatOf(state, me).hand).toEqual(handWith({ wool: 1 }));
    expect(seatOf(state, c).hand).toEqual(handWith({ ore: 1, brick: 2 }));
  });

  it('rechecks both hands at confirmation', () => {
    let { state, me, b, c } = tradeGame();
    state = act(state, me, { type: 'offerTrade', to: 'anyone', give: { brick: 1 }, want: { ore: 1 } });
    const id = state.trades[0]!.id;
    state = act(state, b, { type: 'respondTrade', trade: id, response: 'accept' });
    state = act(state, c, { type: 'respondTrade', trade: id, response: 'accept' });
    state = act(state, me, { type: 'confirmTrade', trade: id, with: c });
    expect(state.trades).toEqual([]);
    state = act(state, me, { type: 'offerTrade', to: b, give: { brick: 1 }, want: { ore: 1 } });
    const second = state.trades[0]!.id;
    state = act(state, b, { type: 'respondTrade', trade: second, response: 'accept' });
    seatOf(state, b).hand = emptyHand();
    expect(applyAction(state, me, { type: 'confirmTrade', trade: second, with: b }, 0)).toEqual({
      ok: false,
      error: expect.stringMatching(/no longer has/),
    });
  });

  it('a direct offer can only be answered by its target, and ending the turn clears offers', () => {
    let { state, me, b, c } = tradeGame();
    state = act(state, me, { type: 'offerTrade', to: b, give: { brick: 1 }, want: { ore: 1 } });
    const id = state.trades[0]!.id;
    expect(applyAction(state, c, { type: 'respondTrade', trade: id, response: 'accept' }, 0).ok).toBe(false);
    state = act(state, me, { type: 'endTurn' });
    expect(state.trades).toEqual([]);
  });

  it('trades with the bank at 4:1, or better through a port', () => {
    let { state, me } = tradeGame();
    seatOf(state, me).hand = handWith({ brick: 4, wool: 2 });
    expect(applyAction(state, me, { type: 'bankTrade', give: { brick: 3 }, get: { ore: 1 } }, 0).ok).toBe(false);
    state = act(state, me, { type: 'bankTrade', give: { brick: 4 }, get: { ore: 1 } });
    expect(seatOf(state, me).hand).toEqual(handWith({ wool: 2, ore: 1 }));

    const woolPort = state.board.ports.find((p) => p.kind === 'wool')!;
    seatOf(state, me).settlements = [topo.edgeVertices[woolPort.edge]![0]];
    state = act(state, me, { type: 'bankTrade', give: { wool: 2 }, get: { grain: 1 } });
    expect(seatOf(state, me).hand).toEqual(handWith({ ore: 1, grain: 1 }));
  });
});

describe('stats', () => {
  it('records trade offers in the log and trade income for both sides', () => {
    let state = emptyMainPhase(3, 14);
    const [me, b] = state.order as [PlayerId, PlayerId];
    seatOf(state, me).hand = handWith({ brick: 2 });
    seatOf(state, b).hand = handWith({ ore: 1 });
    const offered = applyAction(state, me, { type: 'offerTrade', to: b, give: { brick: 2 }, want: { ore: 1 } }, 0);
    if (!offered.ok) throw new Error(offered.error);
    expect(offered.events).toEqual([
      { type: 'tradeOffered', trade: offered.state.trades[0]!.id, from: me, to: b, give: { brick: 2 }, want: { ore: 1 } },
    ]);
    state = act(offered.state, b, { type: 'respondTrade', trade: offered.state.trades[0]!.id, response: 'accept' });
    state = act(state, me, { type: 'confirmTrade', trade: state.trades[0]!.id, with: b });
    expect(state.stats.income[me]).toMatchObject({ trade: 1 });
    expect(state.stats.income[b]).toMatchObject({ trade: 2 });
    expect(state.stats.tradesMade).toMatchObject({ [me]: 1, [b]: 1 });
  });

  it('counts played development cards and the cards they bring in', () => {
    let state = emptyMainPhase(3, 12);
    const [me, b] = state.order as [PlayerId, PlayerId];
    seatOf(state, me).devCards = [{ card: 'monopoly', boughtOnTurn: 0 }];
    seatOf(state, b).hand = handWith({ ore: 3 });
    state = act(state, me, { type: 'playMonopoly', card: 'ore' });
    expect(state.stats.devCardsPlayed[me]).toBe(1);
    expect(state.stats.income[me]).toEqual({ roll: 0, steal: 0, trade: 0, cards: 3 });
  });

  it('credits rolls and robber steals to their sources', () => {
    const base = emptyMainPhase(3, 30);
    const [me, b] = base.order as [PlayerId, PlayerId];
    const tile = base.board.tiles.find((t) => t.id !== base.robber && t.token !== null)!;
    seatOf(base, b).settlements = [topo.tileVertices[tile.id]![0]!];
    const rolled = rollExactly({ ...base, phase: { kind: 'preRoll' } }, tile.token!);
    const harvested = Object.values(seatOf(rolled, b).hand).reduce((sum, n) => sum + n, 0);
    expect(harvested).toBeGreaterThan(0);
    expect(rolled.stats.income[b]).toEqual({ roll: harvested, steal: 0, trade: 0, cards: 0 });
    const robbing: GameState = { ...rolled, phase: { kind: 'moveRobber', then: { kind: 'main' } } };
    expect(act(robbing, me, { type: 'moveRobber', tile: tile.id }).stats.income[me]).toMatchObject({ steal: 1 });
  });
});

describe('winning', () => {
  it('is only checked for the player whose turn it is', () => {
    let state = emptyMainPhase(3, 16);
    const [me, next] = state.order as [PlayerId, PlayerId];
    const nextSeat = seatOf(state, next);
    nextSeat.cities = [0, 10, 20, 30].map((v) => v as VertexId);
    nextSeat.devCards = [
      { card: 'victoryPoint', boughtOnTurn: 0 },
      { card: 'victoryPoint', boughtOnTurn: 0 },
    ];
    expect(victoryPoints(state, next)).toBe(10);
    seatOf(state, me).hand = handWith({ brick: 4 });
    state = act(state, me, { type: 'bankTrade', give: { brick: 4 }, get: { ore: 1 } });
    expect(state.phase.kind).toBe('main');
    const result = applyAction(state, me, { type: 'endTurn' }, 0);
    if (!result.ok) throw new Error(result.error);
    expect(result.state.phase).toEqual({ kind: 'gameOver', winner: next });
    expect(result.events).toContainEqual({ type: 'gameOver', winner: next });
    expect(applyAction(result.state, next, { type: 'roll' }, 0).ok).toBe(false);
  });
});

describe('Cities & Knights actions', () => {
  it('are rejected in a base game', () => {
    const state = emptyMainPhase(3, 1);
    const result = applyAction(state, current(state), { type: 'improve', track: 'trade' }, 0);
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/game mode/) });
  });
});
