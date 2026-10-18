import { describe, expect, it } from 'vitest';
import { applyAction } from './apply.js';
import { cardsInHand } from './cards.js';
import { placementHints } from './hints.js';
import { addressees, tradeRates } from './rules.js';
import { pick, randomInt, shuffleInPlace, nextFloat } from './rng.js';
import { victoryPoints } from './scoring.js';
import { autoAct, defaultActionFor } from './timeout.js';
import { topology } from './topology.js';
import { viewFor } from './view.js';
import { newGame } from './testing.js';
import {
  CARDS,
  COMMODITIES,
  RESOURCES,
  TRACKS,
  type Action,
  type Card,
  type CardBundle,
  type DevCard,
  type DiceMode,
  type Expansion,
  type GameEvent,
  type GameState,
  type GameView,
  type PlayableProgressCard,
  type PlayerId,
  type ProgressPlay,
  type Resource,
  type Rng,
  type TradeId,
  type VertexId,
} from './types.js';

const STEP_CAP = 40_000;
const GAMES_PER_CONFIG = 25;
const COSTS_TO_CHASE: CardBundle[] = [
  { grain: 2, ore: 3 },
  { brick: 1, lumber: 1, wool: 1, grain: 1 },
  { wool: 1, grain: 1, ore: 1 },
  { brick: 1, lumber: 1 },
];

const EXPECTED_EVENTS: Record<Expansion, string[]> = {
  base: [
    'placed', 'rolled', 'produced', 'bankShort', 'discarded', 'robberMoved', 'stole', 'boughtDev',
    'played:knight', 'played:roadBuilding', 'played:yearOfPlenty', 'played:monopoly', 'monopoly', 'yearOfPlenty',
    'bankTrade', 'playerTrade', 'tradeOffered', 'longestRoad', 'largestArmy', 'turnEnded', 'gameOver',
  ],
  ck: [
    'placed', 'rolled', 'produced', 'discarded', 'robberMoved', 'stole', 'bankTrade', 'playerTrade', 'tradeOffered',
    'longestRoad', 'turnEnded', 'gameOver', 'improved', 'metropolis', 'barbariansAdvanced', 'barbarianAttack', 'cityLost',
    'progressDrawn', 'vpCardRevealed', 'progressDiscarded', 'aqueduct', 'merchantPlaced',
    'knight:built', 'knight:activated', 'knight:promoted', 'knight:moved', 'knight:displaced', 'knight:chasedRobber',
    'progress:alchemist', 'progress:crane', 'progress:irrigation', 'progress:mining', 'progress:merchant',
    'progress:resourceMonopoly', 'progress:warlord', 'progress:smith', 'progress:spy', 'progress:wedding',
    'progress:saboteur', 'progress:merchantFleet', 'progress:bishop', 'progress:masterMerchant', 'progress:roadBuildingProgress',
    'progress:medicine', 'progress:engineer', 'progress:intrigue', 'progress:deserter', 'progress:diplomat',
    'progress:commercialHarbor', 'progress:tradeMonopoly', 'progress:inventor',
  ],
};

interface Move {
  player: PlayerId;
  action: Action;
}

const chance = (rng: Rng, p: number) => nextFloat(rng) < p;

function me(view: GameView, id: PlayerId) {
  return view.players.find((p) => p.id === id)!;
}

function handCards(view: GameView, id: PlayerId): Card[] {
  return cardsInHand(me(view, id).hand!);
}

function playableDev(view: GameView, id: PlayerId, card: DevCard): boolean {
  if (view.devPlayedThisTurn) return false;
  const cards = me(view, id).devCards!;
  return cards.some((d) => d.card === card && d.boughtOnTurn < view.turnNumber);
}

function bankTradeFor(view: GameView, id: PlayerId, rng: Rng): Action | null {
  const hand = me(view, id).hand!;
  const target = pick(rng, COSTS_TO_CHASE);
  const missing = RESOURCES.find((r) => hand[r] < (target[r] ?? 0));
  const rates = tradeRates(view, id);
  const spare = CARDS.find((c) => c !== missing && hand[c] >= rates[c] + (target[c] ?? 0));
  if (!missing || !spare || (view.bank && view.bank[missing] === 0)) return null;
  return { type: 'bankTrade', give: { [spare]: rates[spare] }, get: { [missing]: 1 } };
}

function tradeMove(view: GameView, id: PlayerId, rng: Rng): Move | null {
  const counter = view.trades.find((t) => t.to === id);
  if (counter) {
    return chance(rng, 0.5)
      ? { player: id, action: { type: 'confirmTrade', trade: counter.id, with: counter.from } }
      : { player: id, action: { type: 'respondTrade', trade: counter.id, response: 'decline' } };
  }
  const own = view.trades.find((t) => t.from === id);
  if (!own) return null;
  const accepter = view.order.find((p) => own.responses[p] === 'accept');
  return accepter
    ? { player: id, action: { type: 'confirmTrade', trade: own.id, with: accepter } }
    : { player: id, action: { type: 'cancelTrade', trade: own.id } };
}

function responderMove(state: GameState, id: PlayerId, rng: Rng): Move | null {
  const trade = state.trades.find((t) => t.from === id);
  if (!trade) return null;
  const responder = state.order.find(
    (p) =>
      p !== id &&
      (trade.to === 'anyone' || trade.to === p) &&
      !trade.responses[p] &&
      !state.trades.some((t) => t.counterOf === trade.id && t.from === p),
  );
  if (!responder) return null;
  const view = viewFor(state, responder);
  const hand = me(view, responder).hand!;
  const canPay = CARDS.every((c) => hand[c] >= (trade.want[c] ?? 0));
  const roll = nextFloat(rng);
  if (roll < 0.15) {
    const cards = handCards(view, responder);
    const give = cards.find((c) => !trade.want[c] && !trade.give[c]);
    if (give) {
      const wantCard = CARDS.find((c) => (trade.give[c] ?? 0) > 0)!;
      return {
        player: responder,
        action: { type: 'offerTrade', to: id, give: { [give]: 1 }, want: { [wantCard]: 1 }, counterOf: trade.id },
      };
    }
  }
  const response = canPay && roll < 0.6 ? 'accept' : 'decline';
  return { player: responder, action: { type: 'respondTrade', trade: trade.id, response } };
}

function progressPlayFor(view: GameView, id: PlayerId, card: PlayableProgressCard, rng: Rng): ProgressPlay | null {
  const mine = me(view, id);
  const myVp = mine.vp!;
  const others = view.players.filter((p) => p.id !== id);
  switch (card) {
    case 'alchemist':
      return { card, red: randomInt(rng, 6) + 1, yellow: randomInt(rng, 6) + 1 };
    case 'crane':
    case 'irrigation':
    case 'mining':
    case 'saboteur':
    case 'wedding':
    case 'warlord':
    case 'commercialHarbor':
      return { card };
    case 'engineer': {
      const spots = mine.cities.filter((v) => !mine.ck!.walls.includes(v));
      return spots.length > 0 && mine.ck!.walls.length < 3 ? { card, city: pick(rng, spots) } : null;
    }
    case 'inventor': {
      const swappable = view.board.tiles.filter((t) => t.token !== null && ![2, 6, 8, 12].includes(t.token));
      if (swappable.length < 2) return null;
      const [a, b] = shuffleInPlace(rng, [...swappable]);
      return { card, tiles: [a!.id, b!.id] };
    }
    case 'medicine':
      return mine.settlements.length > 0 && mine.cities.length < 4 && mine.hand!.ore >= 2 && mine.hand!.grain >= 1
        ? { card, settlement: pick(rng, mine.settlements) }
        : null;
    case 'roadBuildingProgress': {
      const asIfBuilding = { ...view, phase: { kind: 'roadBuilding' as const, remaining: 2, then: view.phase } };
      return mine.roads.length < 15 && placementHints(asIfBuilding, id).roads.length > 0 ? { card } : null;
    }
    case 'smith': {
      const atLevel = (l: number) => mine.ck!.knights.filter((k) => k.level === l).length;
      const max = mine.ck!.improvements.politics >= 3 ? 3 : 2;
      const candidates = mine.ck!.knights.filter((k) => k.level < max && atLevel(k.level + 1) < 2);
      if (candidates.length === 0) return null;
      const first = pick(rng, candidates);
      const second = candidates.find((k) => k !== first && (k.level !== first.level || atLevel(k.level + 1) < 1));
      return { card, knights: second ? [first.vertex, second.vertex] : [first.vertex] };
    }
    case 'bishop': {
      if (!view.ck || view.ck.barbarianAttacks === 0) return null;
      const tiles = view.board.tiles.filter((t) => t.id !== view.robber);
      return { card, tile: pick(rng, tiles).id };
    }
    case 'deserter': {
      const victims = others.filter((p) => p.ck!.knights.length > 0);
      return victims.length > 0 ? { card, victim: pick(rng, victims).id } : null;
    }
    case 'diplomat': {
      const roads = view.players.flatMap((p) => p.roads);
      return roads.length > 0 ? { card, road: pick(rng, roads) } : null;
    }
    case 'intrigue': {
      const foes = others.flatMap((p) => p.ck!.knights.map((k) => k.vertex));
      return foes.length > 0 ? { card, knight: pick(rng, foes) } : null;
    }
    case 'spy': {
      const victims = others.filter((p) => p.ck!.progressCardCount > 0);
      return victims.length > 0 ? { card, victim: pick(rng, victims).id } : null;
    }
    case 'masterMerchant': {
      const victims = others.filter((p) => p.publicVp > myVp && p.cardCount > 0);
      return victims.length > 0 ? { card, victim: pick(rng, victims).id } : null;
    }
    case 'merchant': {
      const topo = topology(view.board.layout);
      const near = new Set([...mine.settlements, ...mine.cities].flatMap((v) => topo.vertexTiles[v]!));
      const tiles = view.board.tiles.filter((t) => near.has(t.id) && t.terrain !== 'desert');
      return tiles.length > 0 ? { card, tile: pick(rng, tiles).id } : null;
    }
    case 'merchantFleet':
      return { card, good: pick(rng, CARDS) };
    case 'resourceMonopoly':
      return { card, resource: pick(rng, RESOURCES) };
    case 'tradeMonopoly':
      return { card, commodity: pick(rng, COMMODITIES) };
  }
}

function ckMainMove(state: GameState, view: GameView, id: PlayerId, rng: Rng): Move | null {
  const hints = placementHints(view, id);
  const mine = me(view, id);
  const say = (action: Action): Move => ({ player: id, action });
  const cards = mine.ck!.progressCards!.filter((c) => c !== 'alchemist');
  if (cards.length > 0 && chance(rng, 0.6)) {
    const card = pick(rng, cards);
    const play = progressPlayFor(view, id, card, rng);
    if (play) return say({ type: 'playProgress', play });
  }
  if (hints.improve.length > 0 && chance(rng, 0.8)) return say({ type: 'improve', track: pick(rng, hints.improve) });
  if (hints.knights.length > 0 && chance(rng, 0.5)) return say({ type: 'buildKnight', vertex: pick(rng, hints.knights) });
  if (hints.knight.activate.length > 0 && chance(rng, 0.6)) {
    return say({ type: 'activateKnight', vertex: pick(rng, hints.knight.activate) });
  }
  if (hints.knight.promote.length > 0 && chance(rng, 0.4)) {
    return say({ type: 'promoteKnight', vertex: pick(rng, hints.knight.promote) });
  }
  if (hints.knight.chaseRobber.length > 0 && chance(rng, 0.7)) {
    return say({ type: 'chaseRobber', knight: pick(rng, hints.knight.chaseRobber) });
  }
  const displacers = Object.keys(hints.knight.displace) as unknown as VertexId[];
  if (displacers.length > 0 && chance(rng, 0.6)) {
    const from = Number(pick(rng, displacers)) as VertexId;
    return say({ type: 'moveKnight', from, to: pick(rng, hints.knight.displace[from]!) });
  }
  const movers = Object.keys(hints.knight.moves) as unknown as VertexId[];
  if (movers.length > 0 && chance(rng, 0.2)) {
    const from = Number(pick(rng, movers)) as VertexId;
    return say({ type: 'moveKnight', from, to: pick(rng, hints.knight.moves[from]!) });
  }
  if (hints.walls.length > 0 && chance(rng, 0.5)) return say({ type: 'buildWall', vertex: pick(rng, hints.walls) });
  return null;
}

function mainMove(state: GameState, view: GameView, id: PlayerId, rng: Rng): Move {
  const hints = placementHints(view, id);
  const say = (action: Action): Move => ({ player: id, action });
  const responder = responderMove(state, id, rng);
  if (responder) return responder;
  const trade = tradeMove(view, id, rng);
  if (trade) return trade;

  if (hints.cities.length > 0 && chance(rng, 0.9)) return say({ type: 'placeCity', vertex: pick(rng, hints.cities) });
  if (hints.settlements.length > 0 && chance(rng, 0.9)) {
    return say({ type: 'placeSettlement', vertex: pick(rng, hints.settlements) });
  }
  if (state.ck) {
    const ck = ckMainMove(state, view, id, rng);
    if (ck) return ck;
  }
  if (playableDev(view, id, 'knight') && chance(rng, 0.5)) return say({ type: 'playKnight' });
  if (playableDev(view, id, 'monopoly') && chance(rng, 0.5)) return say({ type: 'playMonopoly', card: pick(rng, RESOURCES) });
  if (playableDev(view, id, 'yearOfPlenty') && view.bank && chance(rng, 0.5)) {
    const bank = view.bank;
    const available = RESOURCES.filter((r) => bank[r] >= 2);
    if (available.length > 0) return say({ type: 'playYearOfPlenty', cards: { [pick(rng, available)]: 2 } });
  }
  if (playableDev(view, id, 'roadBuilding') && chance(rng, 0.5)) {
    const asIfBuilding = { ...view, phase: { kind: 'roadBuilding' as const, remaining: 2, then: view.phase } };
    if (placementHints(asIfBuilding, id).roads.length > 0) return say({ type: 'playRoadBuilding' });
  }
  const hand = me(view, id).hand!;
  if (view.devDeckCount > 0 && hand.wool > 0 && hand.grain > 0 && hand.ore > 0 && chance(rng, 0.5)) {
    return say({ type: 'buyDev' });
  }
  if (hints.roads.length > 0 && chance(rng, hints.settlements.length === 0 ? 0.7 : 0.3)) {
    return say({ type: 'placeRoad', edge: pick(rng, hints.roads) });
  }
  const bankTrade = bankTradeFor(view, id, rng);
  if (bankTrade && chance(rng, 0.7)) return say(bankTrade);
  const cards = handCards(view, id);
  if (cards.length > 0 && view.trades.length === 0 && chance(rng, 0.15)) {
    const give = pick(rng, cards);
    const want = pick(rng, CARDS.filter((c) => c !== give));
    const to = chance(rng, 0.7) ? 'anyone' : pick(rng, view.order.filter((p) => p !== id));
    return say({ type: 'offerTrade', to, give: { [give]: 1 }, want: { [want]: 1 } });
  }
  return say({ type: 'endTurn' });
}

function specialBuildMove(view: GameView, id: PlayerId, rng: Rng): Move {
  const hints = placementHints(view, id);
  const say = (action: Action): Move => ({ player: id, action });
  if (hints.cities.length > 0 && chance(rng, 0.8)) return say({ type: 'placeCity', vertex: pick(rng, hints.cities) });
  if (hints.settlements.length > 0 && chance(rng, 0.8)) return say({ type: 'placeSettlement', vertex: pick(rng, hints.settlements) });
  if (hints.roads.length > 0 && chance(rng, 0.5)) return say({ type: 'placeRoad', edge: pick(rng, hints.roads) });
  if (hints.improve.length > 0 && chance(rng, 0.7)) return say({ type: 'improve', track: pick(rng, hints.improve) });
  if (hints.knights.length > 0 && chance(rng, 0.5)) return say({ type: 'buildKnight', vertex: pick(rng, hints.knights) });
  if (hints.walls.length > 0 && chance(rng, 0.5)) return say({ type: 'buildWall', vertex: pick(rng, hints.walls) });
  const hand = me(view, id).hand!;
  if (view.devDeckCount > 0 && hand.wool > 0 && hand.grain > 0 && hand.ore > 0 && chance(rng, 0.5)) return say({ type: 'buyDev' });
  return say({ type: 'skip' });
}

function chooseMove(state: GameState, rng: Rng): Move {
  const phase = state.phase;
  const waiting = addressees(state);
  const id = waiting[0]!;
  const view = viewFor(state, id);
  const hints = placementHints(view, id);
  switch (phase.kind) {
    case 'setup':
      if (phase.step === 'settlement') return { player: id, action: { type: 'placeSettlement', vertex: pick(rng, hints.settlements) } };
      if (phase.step === 'city') return { player: id, action: { type: 'placeCity', vertex: pick(rng, hints.cities) } };
      return { player: id, action: { type: 'placeRoad', edge: pick(rng, hints.roads) } };
    case 'preRoll': {
      if (playableDev(view, id, 'knight') && chance(rng, 0.3)) return { player: id, action: { type: 'playKnight' } };
      const cards = me(view, id).ck?.progressCards ?? [];
      if (cards.includes('alchemist') && chance(rng, 0.8)) {
        return { player: id, action: { type: 'playProgress', play: { card: 'alchemist', red: randomInt(rng, 6) + 1, yellow: randomInt(rng, 6) + 1 } } };
      }
      return { player: id, action: { type: 'roll' } };
    }
    case 'roadBuilding':
      return { player: id, action: { type: 'placeRoad', edge: pick(rng, hints.roads) } };
    case 'main':
      return mainMove(state, view, id, rng);
    case 'specialBuild':
      return specialBuildMove(view, id, rng);
    case 'ckHarborOffer': {
      const hand = me(view, id).hand!;
      const have = RESOURCES.filter((r) => hand[r] > 0);
      return have.length > 0 && chance(rng, 0.7)
        ? { player: id, action: { type: 'offerHarbor', resource: pick(rng, have) } }
        : { player: id, action: { type: 'skip' } };
    }
    case 'ckPlaceKnight':
      return hints.knights.length > 0 && chance(rng, 0.9)
        ? { player: id, action: { type: 'buildKnight', vertex: pick(rng, hints.knights) } }
        : { player: id, action: { type: 'skip' } };
    case 'ckReplaceRoad':
      return hints.roads.length > 0 && chance(rng, 0.9)
        ? { player: id, action: { type: 'placeRoad', edge: pick(rng, hints.roads) } }
        : { player: id, action: { type: 'skip' } };
    case 'ckDisplacedKnight':
      return chance(rng, 0.8)
        ? { player: id, action: { type: 'relocateKnight', to: pick(rng, hints.relocate) } }
        : { player: id, action: { type: 'removeKnight', vertex: phase.from } };
    default:
      return { player: id, action: defaultActionFor(state, id) };
  }
}

function invariantViolations(state: GameState, perResource: number, perCommodity: number): string[] {
  const problems: string[] = [];
  for (const c of CARDS) {
    const expected = RESOURCES.includes(c as Resource) ? perResource : perCommodity;
    const total = state.bank[c] + state.players.reduce((sum, p) => sum + p.hand[c], 0);
    if (total !== expected) problems.push(`${c} total ${total} != ${expected}`);
    if (state.bank[c] < 0 || state.players.some((p) => p.hand[c] < 0)) problems.push(`negative ${c}`);
  }
  const vertices = state.players.flatMap((p) => [...p.settlements, ...p.cities]);
  const roads = state.players.flatMap((p) => p.roads);
  const knights = state.players.flatMap((p) => p.ck?.knights.map((k) => k.vertex) ?? []);
  if (new Set(vertices).size !== vertices.length) problems.push('two buildings share a vertex');
  if (new Set(roads).size !== roads.length) problems.push('two roads share an edge');
  if (new Set([...vertices, ...knights]).size !== vertices.length + knights.length) problems.push('knight shares a vertex');
  for (const p of state.players) {
    if (p.roads.length > 15 || p.settlements.length > 5 || p.cities.length > 4) problems.push(`${p.id} over piece limit`);
    if (!p.ck) continue;
    for (const level of [1, 2, 3]) {
      if (p.ck.knights.filter((k) => k.level === level).length > 2) problems.push(`${p.id} too many level ${level} knights`);
    }
    if (p.ck.walls.length > 3) problems.push(`${p.id} too many walls`);
    if (p.ck.walls.some((v) => !p.cities.includes(v))) problems.push(`${p.id} wall without city`);
    if (p.ck.progressCards.length > 4 && state.phase.kind !== 'ckDiscardProgress' && state.phase.kind !== 'ckChooseProgress') {
      problems.push(`${p.id} holds ${p.ck.progressCards.length} progress cards`);
    }
  }
  if (state.ck) {
    if (state.ck.barbarianPosition < 0 || state.ck.barbarianPosition >= 7) problems.push('barbarians off the track');
    const held = TRACKS.flatMap((t) => (state.ck!.metropolises[t] ? [state.ck!.metropolises[t]!.vertex] : []));
    if (new Set(held).size !== held.length) problems.push('two metropolises on one city');
    for (const t of TRACKS) {
      const m = state.ck.metropolises[t];
      if (m && !state.players.find((p) => p.id === m.owner)!.cities.includes(m.vertex)) problems.push(`${t} metropolis on a non-city`);
    }
    const inDecks = TRACKS.reduce((n, t) => n + state.ck!.progressDecks[t].length, 0);
    const inHands = state.players.reduce((n, p) => n + p.ck!.progressCards.length + p.ck!.vpCards.length, 0);
    if (inDecks + inHands !== 54) problems.push(`progress cards total ${inDecks + inHands}`);
  }
  return problems;
}

function assertViewPrivate(state: GameState, viewer: PlayerId | null): void {
  const view = viewFor(state, viewer);
  for (const p of view.players) {
    if (p.id === viewer) {
      expect(p.hand).not.toBeNull();
      continue;
    }
    const peeking = state.phase.kind === 'ckMasterMerchant' && state.phase.victim === p.id && viewer === state.order[state.turnIndex];
    if (!peeking) expect(p.hand, 'other hand hidden').toBeNull();
    expect(p.devCards, 'other dev cards hidden').toBeNull();
    const spying = state.phase.kind === 'ckSpy' && state.phase.victim === p.id && viewer === state.order[state.turnIndex];
    if (p.ck && !spying) expect(p.ck.progressCards, 'other progress cards hidden').toBeNull();
  }
  for (const { event } of view.log) {
    if (event.type === 'stole' && viewer !== event.thief && viewer !== event.victim) {
      expect(event.card, 'stolen card hidden from bystanders').toBeNull();
    }
  }
  const json = JSON.stringify(view);
  expect(json).not.toContain('"seed"');
  expect(json).not.toContain('"devDeck"');
  expect(json).not.toContain('"progressDecks"');
  expect(json).not.toContain('balancedDiceDeck');
  if (state.settings.hiddenBank) expect(view.bank).toBeNull();
  if (state.phase.kind !== 'gameOver') {
    expect(view.stats).toBeNull();
    for (const p of view.players) if (p.id !== viewer) expect(p.vp).toBeNull();
  }
}

function eventLabel(event: GameEvent): string {
  if (event.type === 'playedDev') return `played:${event.card}`;
  if (event.type === 'progressPlayed') return `progress:${event.card}`;
  if (event.type === 'knight') return `knight:${event.deed}`;
  return event.type;
}

function cancelOrDecline(state: GameState, id: PlayerId, trade: TradeId): Action {
  const offer = state.trades.find((t) => t.id === trade)!;
  return offer.from === id ? { type: 'cancelTrade', trade } : { type: 'respondTrade', trade, response: 'decline' };
}

interface GameSummary {
  steps: number;
  winner: PlayerId;
  turns: number;
  events: Set<string>;
}

function playRandomGame(expansion: Expansion, players: number, dice: DiceMode, seed: number): GameSummary {
  const rng: Rng = { seed: seed * 7919 + 13 };
  let state = newGame(players, seed, {
    expansion,
    vpToWin: expansion === 'ck' ? 13 : 10,
    dice,
    friendlyRobber: chance(rng, 0.5),
    hiddenBank: chance(rng, 0.5),
    discardLimit: chance(rng, 0.8) ? 7 : 9,
    turnTimer: 'fast',
  });
  const perResource = state.bank.brick;
  const perCommodity = state.bank.cloth;

  for (let step = 0; step < STEP_CAP; step++) {
    if (state.phase.kind === 'gameOver') {
      const winner = state.phase.winner;
      expect(victoryPoints(state, winner)).toBeGreaterThanOrEqual(state.settings.vpToWin);
      assertViewPrivate(state, null);
      return { steps: step, winner, turns: state.turnNumber, events: new Set(state.log.map((e) => eventLabel(e.event))) };
    }
    if (chance(rng, 0.03)) {
      state = autoAct(state, step).state;
    } else {
      const { player, action } = chooseMove(state, rng);
      let result = applyAction(state, player, action, step);
      if (!result.ok && action.type === 'confirmTrade') {
        expect(result.error).toMatch(/no longer has/);
        result = applyAction(state, player, cancelOrDecline(state, player, action.trade), step);
      }
      if (!result.ok && action.type === 'bankTrade' && state.settings.hiddenBank) {
        expect(result.error).toMatch(/bank does not have/);
        result = applyAction(state, player, { type: 'endTurn' }, step);
      }
      if (!result.ok && action.type === 'playProgress') continue;
      if (!result.ok) throw new Error(`step ${step}: ${action.type} by ${player} in ${state.phase.kind}: ${result.error}`);
      state = result.state;
    }
    const problems = invariantViolations(state, perResource, perCommodity);
    if (problems.length > 0) expect(problems, `step ${step}`).toEqual([]);
    if (step % 5 === 0) assertViewPrivate(state, randomInt(rng, 4) === 0 ? null : pick(rng, state.order));
  }
  throw new Error(`game ${seed} did not finish within ${STEP_CAP} steps`);
}

describe('random full games', () => {
  for (const expansion of ['base', 'ck'] as const) {
    for (const players of [3, 4, 5, 6]) {
      for (const dice of ['random', 'balanced'] as const) {
        it(`${expansion}: ${players} players with ${dice} dice keep every invariant and reach a winner`, { timeout: 180_000 }, () => {
          const seen = new Set<string>();
          for (let i = 0; i < GAMES_PER_CONFIG; i++) {
            const summary = playRandomGame(expansion, players, dice, players * 1000 + (dice === 'random' ? 0 : 500) + i);
            summary.events.forEach((e) => seen.add(e));
          }
          const needed = players >= 5 ? [...EXPECTED_EVENTS[expansion], 'buildPassed'] : EXPECTED_EVENTS[expansion];
          expect(needed.filter((e) => !seen.has(e))).toEqual([]);
        });
      }
    }
  }

  it('replays identically from the same seed', () => {
    expect(playRandomGame('base', 4, 'random', 42)).toEqual(playRandomGame('base', 4, 'random', 42));
    expect(playRandomGame('ck', 4, 'random', 42)).toEqual(playRandomGame('ck', 4, 'random', 42));
  });
});
