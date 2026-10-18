import { bundleSize, cardsInHand, COSTS, handSize, hasCards, isCardBundle, moveCards, PIECE_LIMITS } from './cards.js';
import { ckOf, ckSeat, fail, isInteger, phaseIs, requireIn, seat, type ActionOf, type Ctx } from './ctx.js';
import { isDieFace, rollEventDie } from './dice.js';
import { legalPlacements, wallSites } from './hints.js';
import { canPromote, displaceKnightAt, knightAt, knightsAtLevel, placeKnight, promoteFree } from './knights.js';
import { resolveRoll } from './production.js';
import { trackOf } from './progressDeck.js';
import { pick } from './rng.js';
import { legalRobberTiles, networkVertices, occupancy, playersOnTile, robberLocked, TILE_RESOURCE } from './rules.js';
import { awardLongestRoad, victoryPoints } from './scoring.js';
import {
  CARDS,
  COMMODITIES,
  RESOURCES,
  type Card,
  type EdgeId,
  type Phase,
  type PlayableProgressCard,
  type PlayerId,
  type ProgressPlay,
  type Terrain,
  type TileId,
  type VertexId,
} from './types.js';

const FIXED_TOKENS = new Set([2, 6, 8, 12]);
const PER_TILE_BONUS = 2;
const SMITH_PROMOTIONS = 2;
const FREE_ROADS = 2;
const WEDDING_GIFT = 2;
const MASTER_MERCHANT_TAKE = 2;
const MONOPOLY_PER_PLAYER = 2;

type PlayOf<C extends PlayableProgressCard> = Extract<ProgressPlay, { card: C }>;
type Effects = { [C in PlayableProgressCard]: (ctx: Ctx, play: PlayOf<C>) => void };

function opponents(ctx: Ctx): PlayerId[] {
  return ctx.s.order.filter((id) => id !== ctx.actor);
}

function vp(ctx: Ctx, id: PlayerId): number {
  return victoryPoints(ctx.s, id);
}

function tilesTouching(ctx: Ctx, terrain: Terrain): number {
  const occ = occupancy(ctx.s);
  const me = seat(ctx.s, ctx.actor);
  const tiles = new Set<TileId>();
  for (const v of [...me.settlements, ...me.cities]) {
    for (const t of occ.topo.vertexTiles[v]!) if (ctx.s.board.tiles[t]!.terrain === terrain) tiles.add(t);
  }
  return tiles.size;
}

function harvest(ctx: Ctx, terrain: Terrain): void {
  const resource = TILE_RESOURCE[terrain] ?? fail('No resource');
  const amount = Math.min(PER_TILE_BONUS * tilesTouching(ctx, terrain), ctx.s.bank[resource]);
  moveCards(ctx.s.bank, seat(ctx.s, ctx.actor).hand, { [resource]: amount });
  ctx.events.push({ type: 'yearOfPlenty', player: ctx.actor, cards: { [resource]: amount } });
}

function takeFromEveryone(ctx: Ctx, card: Card, maxEach: number): void {
  const me = seat(ctx.s, ctx.actor);
  let total = 0;
  for (const id of opponents(ctx)) {
    const hand = seat(ctx.s, id).hand;
    const n = Math.min(maxEach, hand[card]);
    moveCards(hand, me.hand, { [card]: n });
    total += n;
  }
  ctx.events.push({ type: 'monopoly', player: ctx.actor, card, total });
}

function buildRoadsFree(ctx: Ctx): void {
  const roadsLeft = PIECE_LIMITS.roads - seat(ctx.s, ctx.actor).roads.length;
  if (roadsLeft === 0 || legalPlacements(ctx.s, ctx.actor).roads.length === 0) fail('You have nowhere to build a road');
  ctx.s.phase = { kind: 'roadBuilding', remaining: Math.min(FREE_ROADS, roadsLeft), then: ctx.s.phase };
}

function isOpenRoad(ctx: Ctx, edge: EdgeId): boolean {
  const occ = occupancy(ctx.s);
  const owner = occ.edgeOwner[edge];
  if (owner === null || owner === undefined) return false;
  return occ.topo.edgeVertices[edge]!.some((v) => {
    if (occ.vertexOwner[v] === owner) return false;
    return occ.topo.vertexEdges[v]!.every((e) => e === edge || occ.edgeOwner[e] !== owner);
  });
}

function requireKnightList(ctx: Ctx, knights: unknown): VertexId[] {
  if (!Array.isArray(knights) || knights.length === 0 || knights.length > SMITH_PROMOTIONS) fail(`Pick 1 or ${SMITH_PROMOTIONS} knights`);
  if (new Set(knights).size !== knights.length) fail('Pick different knights');
  return knights.map((v) => {
    if (!isInteger(v)) fail('Invalid knight');
    return v as VertexId;
  });
}

const EFFECTS: Effects = {
  alchemist(ctx, { red, yellow }) {
    if (!isDieFace(red) || !isDieFace(yellow)) fail('Pick two die faces from 1 to 6');
    resolveRoll(ctx, { red, yellow, event: rollEventDie(ctx.s.rng) });
  },
  crane(ctx) {
    ckOf(ctx.s).thisTurn.craneDiscount = true;
  },
  engineer(ctx, { city }) {
    requireIn(wallSites(seat(ctx.s, ctx.actor)), city, 'You cannot build a wall there');
    ckSeat(ctx.s, ctx.actor).walls.push(city);
    ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'wall', at: city });
  },
  inventor(ctx, { tiles }) {
    if (!Array.isArray(tiles) || tiles.length !== 2 || tiles[0] === tiles[1]) fail('Pick two different tiles');
    const [a, b] = tiles.map((t) => ctx.s.board.tiles[t as number] ?? fail('Unknown tile'));
    for (const t of [a!, b!]) if (t.token === null || FIXED_TOKENS.has(t.token)) fail('Those numbers cannot be swapped');
    [a!.token, b!.token] = [b!.token, a!.token];
    ctx.events.push({ type: 'tokensSwapped', tiles: [a!.id, b!.id] });
  },
  irrigation(ctx) {
    harvest(ctx, 'fields');
  },
  medicine(ctx, { settlement }) {
    const me = seat(ctx.s, ctx.actor);
    if (me.cities.length >= PIECE_LIMITS.cities) fail('You have no city piece left');
    requireIn(me.settlements, settlement, 'Pick one of your settlements');
    if (!hasCards(me.hand, COSTS.medicineCity)) fail('You cannot afford that');
    moveCards(me.hand, ctx.s.bank, COSTS.medicineCity);
    me.settlements = me.settlements.filter((v) => v !== settlement);
    me.cities.push(settlement);
    ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'city', at: settlement });
  },
  mining(ctx) {
    harvest(ctx, 'mountains');
  },
  roadBuildingProgress(ctx) {
    buildRoadsFree(ctx);
  },
  smith(ctx, { knights }) {
    const picked = requireKnightList(ctx, knights).map((v) => knightAt(ctx, ctx.actor, v));
    for (const k of picked) if (canPromote(ctx, ctx.actor, k) === null) fail('That knight cannot be promoted');
    for (const k of picked) promoteFree(ctx, k);
  },
  bishop(ctx, { tile }) {
    if (robberLocked(ctx.s)) fail('The robber stays put until the first barbarian attack');
    requireIn(legalRobberTiles(ctx.s, ctx.actor), tile, 'You cannot move the robber there');
    ctx.s.robber = tile;
    ctx.events.push({ type: 'robberMoved', player: ctx.actor, tile });
    const me = seat(ctx.s, ctx.actor);
    for (const id of playersOnTile(occupancy(ctx.s), tile)) {
      if (id === ctx.actor) continue;
      const hand = seat(ctx.s, id).hand;
      const cards = cardsInHand(hand);
      if (cards.length === 0) continue;
      const card = pick(ctx.s.rng, cards);
      moveCards(hand, me.hand, { [card]: 1 });
      ctx.events.push({ type: 'stole', thief: ctx.actor, victim: id, card });
    }
  },
  deserter(ctx, { victim }) {
    requireIn(opponents(ctx), victim, 'Pick an opponent');
    if (ckSeat(ctx.s, victim).knights.length === 0) fail('That player has no knights');
    ctx.s.phase = { kind: 'ckDeserter', victim, then: ctx.s.phase };
  },
  diplomat(ctx, { road }) {
    if (!isOpenRoad(ctx, road)) fail('Pick a road with a loose end');
    const owner = occupancy(ctx.s).edgeOwner[road]!;
    const p = seat(ctx.s, owner);
    p.roads = p.roads.filter((e) => e !== road);
    ctx.events.push({ type: 'roadRemoved', player: owner, at: road });
    ctx.events.push(...awardLongestRoad(ctx.s));
    if (owner === ctx.actor) ctx.s.phase = { kind: 'ckReplaceRoad', then: ctx.s.phase };
  },
  intrigue(ctx, { knight }) {
    const occ = occupancy(ctx.s);
    const foe = occ.knightAt[knight];
    if (!foe || foe.owner === ctx.actor) fail('Pick an opposing knight');
    if (!networkVertices(occ, ctx.actor).has(knight)) fail('That knight is not on your road network');
    ctx.s.phase = displaceKnightAt(ctx, knight, ctx.s.phase);
  },
  saboteur(ctx) {
    const mine = vp(ctx, ctx.actor);
    const pending: Partial<Record<PlayerId, number>> = {};
    for (const id of opponents(ctx)) {
      const size = handSize(seat(ctx.s, id).hand);
      if (vp(ctx, id) >= mine && size > 0) pending[id] = Math.floor(size / 2);
    }
    for (const [id, n] of Object.entries(pending)) if (n === 0) delete pending[id as PlayerId];
    if (Object.keys(pending).length > 0) ctx.s.phase = { kind: 'discard', pending, then: ctx.s.phase };
  },
  spy(ctx, { victim }) {
    requireIn(opponents(ctx), victim, 'Pick an opponent');
    if (ckSeat(ctx.s, victim).progressCards.length === 0) fail('That player has no progress cards');
    ctx.s.phase = { kind: 'ckSpy', victim, then: ctx.s.phase };
  },
  warlord(ctx) {
    for (const k of ckSeat(ctx.s, ctx.actor).knights) {
      if (k.active) continue;
      k.active = true;
      k.activatedOnTurn = ctx.s.turnNumber;
      ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'activated', at: k.vertex });
    }
  },
  wedding(ctx) {
    const mine = vp(ctx, ctx.actor);
    const pending: Partial<Record<PlayerId, number>> = {};
    for (const id of opponents(ctx)) {
      const owed = Math.min(WEDDING_GIFT, handSize(seat(ctx.s, id).hand));
      if (vp(ctx, id) > mine && owed > 0) pending[id] = owed;
    }
    if (Object.keys(pending).length > 0) ctx.s.phase = { kind: 'ckGiveCards', to: ctx.actor, pending, then: ctx.s.phase };
  },
  commercialHarbor(ctx) {
    ctx.s.phase = nextHarborOffer(ctx, opponents(ctx), ctx.s.phase);
  },
  masterMerchant(ctx, { victim }) {
    requireIn(opponents(ctx), victim, 'Pick an opponent');
    if (vp(ctx, victim) <= vp(ctx, ctx.actor)) fail('Pick a player with more points than you');
    const count = Math.min(MASTER_MERCHANT_TAKE, handSize(seat(ctx.s, victim).hand));
    if (count === 0) fail('That player has no cards');
    ctx.s.phase = { kind: 'ckMasterMerchant', victim, count, then: ctx.s.phase };
  },
  merchant(ctx, { tile }) {
    const t = ctx.s.board.tiles[tile] ?? fail('Unknown tile');
    if (TILE_RESOURCE[t.terrain] === null) fail('The merchant needs a producing tile');
    if (!playersOnTile(occupancy(ctx.s), tile).includes(ctx.actor)) fail('You need a building next to that tile');
    ckOf(ctx.s).merchant = { tile, owner: ctx.actor };
    ctx.events.push({ type: 'merchantPlaced', player: ctx.actor, tile });
  },
  merchantFleet(ctx, { good }) {
    requireIn(CARDS, good, 'Pick a resource or commodity');
    ckOf(ctx.s).thisTurn.fleetGood = good;
  },
  resourceMonopoly(ctx, { resource }) {
    requireIn(RESOURCES, resource, 'Pick a resource');
    takeFromEveryone(ctx, resource, MONOPOLY_PER_PLAYER);
  },
  tradeMonopoly(ctx, { commodity }) {
    requireIn(COMMODITIES, commodity, 'Pick a commodity');
    takeFromEveryone(ctx, commodity, 1);
  },
};

function hasResource(ctx: Ctx, id: PlayerId): boolean {
  return RESOURCES.some((r) => seat(ctx.s, id).hand[r] > 0);
}

function hasCommodity(ctx: Ctx, id: PlayerId): boolean {
  return COMMODITIES.some((c) => seat(ctx.s, id).hand[c] > 0);
}

export function nextHarborOffer(ctx: Ctx, queue: PlayerId[], then: Phase): Phase {
  if (!hasResource(ctx, ctx.actor)) return then;
  const index = queue.findIndex((id) => hasCommodity(ctx, id));
  if (index === -1) return then;
  return { kind: 'ckHarborOffer', target: queue[index]!, remaining: queue.slice(index + 1), then };
}

const PRE_ROLL_CARDS: readonly PlayableProgressCard[] = ['alchemist'];

export function playProgress(ctx: Ctx, { play }: ActionOf<'playProgress'>): void {
  const { s } = ctx;
  if (typeof play !== 'object' || play === null || !(play.card in EFFECTS)) fail('Unknown progress card');
  const me = ckSeat(s, ctx.actor);
  const index = me.progressCards.indexOf(play.card);
  if (index === -1) fail('You do not have that card');
  const preRoll = s.phase.kind === 'preRoll';
  if (preRoll !== PRE_ROLL_CARDS.includes(play.card)) {
    fail(preRoll ? 'Roll first' : 'That card is played before you roll');
  }
  me.progressCards.splice(index, 1);
  const effect = EFFECTS[play.card] as (ctx: Ctx, play: ProgressPlay) => void;
  effect(ctx, play);
  ckOf(s).progressDecks[trackOf(play.card)].unshift(play.card);
  ctx.events.push({ type: 'progressPlayed', player: ctx.actor, card: play.card });
}

export function stealProgress(ctx: Ctx, { card }: ActionOf<'stealProgress'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckSpy');
  const victim = ckSeat(s, phase.victim);
  const index = victim.progressCards.indexOf(card);
  if (index === -1) fail('That player does not hold that card');
  victim.progressCards.splice(index, 1);
  ckSeat(s, ctx.actor).progressCards.push(card);
  ctx.events.push({ type: 'progressTaken', thief: ctx.actor, victim: phase.victim });
  s.phase = phase.then;
}

export function takeCards(ctx: Ctx, { cards }: ActionOf<'takeCards'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckMasterMerchant');
  if (!isCardBundle(cards) || bundleSize(cards) !== phase.count) fail(`Take exactly ${phase.count} cards`);
  const victimHand = seat(s, phase.victim).hand;
  if (!hasCards(victimHand, cards)) fail('That player does not have those cards');
  moveCards(victimHand, seat(s, ctx.actor).hand, cards);
  ctx.events.push({ type: 'cardsGiven', from: phase.victim, to: ctx.actor, count: phase.count });
  s.phase = phase.then;
}

export function giveCards(ctx: Ctx, { cards }: ActionOf<'giveCards'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckGiveCards');
  const owed = phase.pending[ctx.actor];
  if (owed === undefined) fail('You owe nothing');
  if (!isCardBundle(cards) || bundleSize(cards) !== owed) fail(`Give exactly ${owed} cards`);
  const hand = seat(s, ctx.actor).hand;
  if (!hasCards(hand, cards)) fail('You do not have those cards');
  moveCards(hand, seat(s, phase.to).hand, cards);
  ctx.events.push({ type: 'cardsGiven', from: ctx.actor, to: phase.to, count: owed });
  const pending = { ...phase.pending };
  delete pending[ctx.actor];
  s.phase = Object.keys(pending).length > 0 ? { ...phase, pending } : phase.then;
}

export function offerHarbor(ctx: Ctx, { resource }: ActionOf<'offerHarbor'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckHarborOffer');
  requireIn(RESOURCES, resource, 'Offer a resource');
  if (seat(s, ctx.actor).hand[resource] === 0) fail('You do not have that resource');
  s.phase = { kind: 'ckHarborAnswer', target: phase.target, resource, remaining: phase.remaining, then: phase.then };
}

export function answerHarbor(ctx: Ctx, { commodity }: ActionOf<'answerHarbor'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckHarborAnswer');
  if (phase.target !== ctx.actor) fail('This offer is not for you');
  requireIn(COMMODITIES, commodity, 'Answer with a commodity');
  const merchant = s.order[s.turnIndex]!;
  const mine = seat(s, ctx.actor).hand;
  const theirs = seat(s, merchant).hand;
  if (mine[commodity] === 0) fail('You do not have that commodity');
  if (theirs[phase.resource] === 0) fail('The offer is no longer backed');
  moveCards(theirs, mine, { [phase.resource]: 1 });
  moveCards(mine, theirs, { [commodity]: 1 });
  ctx.events.push({ type: 'playerTrade', from: merchant, to: ctx.actor, give: { [phase.resource]: 1 }, get: { [commodity]: 1 } });
  s.phase = nextHarborOffer({ ...ctx, actor: merchant }, phase.remaining, phase.then);
}

export function placeFreeKnight(ctx: Ctx, vertex: VertexId): void {
  const phase = phaseIs(ctx.s, 'ckPlaceKnight');
  if (knightsAtLevel(ctx, ctx.actor, phase.level) >= PIECE_LIMITS.knightsPerLevel) fail('You have no knight of that rank left');
  placeKnight(ctx, vertex, phase.level);
  ctx.s.phase = phase.then;
}
