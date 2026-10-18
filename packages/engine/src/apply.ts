import {
  COSTS,
  PIECE_LIMITS,
  bundleEntries,
  bundleSize,
  cardsInHand,
  handSize,
  hasCards,
  isResourceBundle,
  moveCards,
  type Cost,
} from './cards.js';
import { rollDice, rollTotal } from './dice.js';
import { legalPlacements } from './hints.js';
import { pick } from './rng.js';
import { currentPlayer, legalRobberTiles, occupancy, playersOnTile, tradeRates } from './rules.js';
import { awardLargestArmy, awardLongestRoad, victoryPoints } from './scoring.js';
import {
  RESOURCES,
  type Action,
  type ActionResult,
  type CardBundle,
  type DevCard,
  type GameEvent,
  type GameState,
  type Phase,
  type Player,
  type PlayerId,
  type Resource,
  type Terrain,
  type TradeId,
  type TradeOffer,
} from './types.js';

class RuleError extends Error {}

function fail(message: string): never {
  throw new RuleError(message);
}

interface Ctx {
  s: GameState;
  actor: PlayerId;
  auto: boolean;
  events: GameEvent[];
}

type ActionOf<T extends Action['type']> = Extract<Action, { type: T }>;
type PhaseKind = Phase['kind'];

interface Rule<T extends Action['type']> {
  phases: readonly PhaseKind[];
  who: 'current' | 'anyone';
  run: (ctx: Ctx, action: ActionOf<T>) => void;
}

const CK_ONLY = 'ck-only';

type RuleTable = { [T in Action['type']]: Rule<T> | typeof CK_ONLY };

const TERRAIN_RESOURCE: Record<Terrain, Resource | null> = {
  hills: 'brick',
  forest: 'lumber',
  pasture: 'wool',
  fields: 'grain',
  mountains: 'ore',
  desert: null,
};

const ROADS_PER_CARD = 2;
const YEAR_OF_PLENTY_CARDS = 2;
const ROBBER_ROLL = 7;

function seat(s: GameState, id: PlayerId): Player {
  return s.players.find((p) => p.id === id) ?? fail('Unknown player');
}

function pay(ctx: Ctx, cost: Cost): void {
  const hand = seat(ctx.s, ctx.actor).hand;
  if (!hasCards(hand, COSTS[cost])) fail('You cannot afford that');
  moveCards(hand, ctx.s.bank, COSTS[cost]);
}

function requireIn<T>(items: readonly T[], item: T, message: string): void {
  if (!items.includes(item)) fail(message);
}

function advanceSetup(s: GameState, round: 1 | 2): void {
  const last = s.order.length - 1;
  if (round === 1 && s.turnIndex < last) {
    s.turnIndex += 1;
    s.phase = { kind: 'setup', round: 1, step: 'settlement', lastVertex: null };
  } else if (round === 1) {
    s.phase = { kind: 'setup', round: 2, step: 'settlement', lastVertex: null };
  } else if (s.turnIndex > 0) {
    s.turnIndex -= 1;
    s.phase = { kind: 'setup', round: 2, step: 'settlement', lastVertex: null };
  } else {
    s.turnNumber = 1;
    s.phase = { kind: 'preRoll' };
  }
}

function grantStartingResources(ctx: Ctx, vertex: number): void {
  const topo = occupancy(ctx.s).topo;
  const gained: CardBundle = {};
  for (const tile of topo.vertexTiles[vertex]!) {
    const resource = TERRAIN_RESOURCE[ctx.s.board.tiles[tile]!.terrain];
    if (resource) gained[resource] = (gained[resource] ?? 0) + 1;
  }
  moveCards(ctx.s.bank, seat(ctx.s, ctx.actor).hand, gained);
}

function placeSettlement(ctx: Ctx, { vertex }: ActionOf<'placeSettlement'>): void {
  const { s } = ctx;
  if (s.phase.kind === 'setup' && s.phase.step !== 'settlement') fail('Place your road first');
  requireIn(legalPlacements(s, ctx.actor).settlements, vertex, 'You cannot build a settlement there');
  if (s.phase.kind === 'main') pay(ctx, 'settlement');
  seat(s, ctx.actor).settlements.push(vertex);
  ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'settlement', at: vertex });
  if (s.phase.kind === 'setup') {
    if (s.phase.round === 2) grantStartingResources(ctx, vertex);
    s.phase = { ...s.phase, step: 'road', lastVertex: vertex };
  }
  ctx.events.push(...awardLongestRoad(s));
}

function placeRoad(ctx: Ctx, { edge }: ActionOf<'placeRoad'>): void {
  const { s } = ctx;
  if (s.phase.kind === 'setup' && s.phase.step !== 'road') fail('Place your settlement first');
  requireIn(legalPlacements(s, ctx.actor).roads, edge, 'You cannot build a road there');
  if (s.phase.kind === 'main') pay(ctx, 'road');
  seat(s, ctx.actor).roads.push(edge);
  ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'road', at: edge });
  ctx.events.push(...awardLongestRoad(s));

  const phase = s.phase;
  if (phase.kind === 'setup') advanceSetup(s, phase.round);
  if (phase.kind === 'roadBuilding') {
    const remaining = phase.remaining - 1;
    s.phase = { ...phase, remaining };
    if (remaining === 0 || legalPlacements(s, ctx.actor).roads.length === 0) s.phase = phase.then;
  }
}

function placeCity(ctx: Ctx, { vertex }: ActionOf<'placeCity'>): void {
  const { s } = ctx;
  requireIn(legalPlacements(s, ctx.actor).cities, vertex, 'You cannot build a city there');
  pay(ctx, 'city');
  const me = seat(s, ctx.actor);
  me.settlements = me.settlements.filter((v) => v !== vertex);
  me.cities.push(vertex);
  ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'city', at: vertex });
}

function produce(ctx: Ctx, total: number): void {
  const { s } = ctx;
  const owed = new Map<Resource, Map<PlayerId, number>>(RESOURCES.map((r) => [r, new Map()]));
  const topo = occupancy(s).topo;
  const yieldAt = new Map<number, { owner: PlayerId; amount: number }>();
  for (const p of s.players) {
    for (const v of p.settlements) yieldAt.set(v, { owner: p.id, amount: 1 });
    for (const v of p.cities) yieldAt.set(v, { owner: p.id, amount: 2 });
  }
  for (const tile of s.board.tiles) {
    const resource = TERRAIN_RESOURCE[tile.terrain];
    if (tile.token !== total || tile.id === s.robber || !resource) continue;
    for (const v of topo.tileVertices[tile.id]!) {
      const y = yieldAt.get(v);
      if (!y) continue;
      const perPlayer = owed.get(resource)!;
      perPlayer.set(y.owner, (perPlayer.get(y.owner) ?? 0) + y.amount);
    }
  }

  const gains: Partial<Record<PlayerId, CardBundle>> = {};
  for (const [resource, perPlayer] of owed) {
    if (perPlayer.size === 0) continue;
    const totalOwed = [...perPlayer.values()].reduce((a, b) => a + b, 0);
    const available = s.bank[resource];
    let payout: [PlayerId, number][] = [...perPlayer];
    if (totalOwed > available) {
      ctx.events.push({ type: 'bankShort', card: resource });
      payout = perPlayer.size === 1 ? payout.map(([id, n]) => [id, Math.min(n, available)]) : [];
    }
    for (const [id, n] of payout) {
      if (n === 0) continue;
      moveCards(s.bank, seat(s, id).hand, { [resource]: n });
      const bundle = (gains[id] ??= {});
      bundle[resource] = (bundle[resource] ?? 0) + n;
      const stat = (s.stats.resourcesGained[id] ??= {});
      stat[resource] = (stat[resource] ?? 0) + n;
    }
  }
  if (Object.keys(gains).length > 0) ctx.events.push({ type: 'produced', gains });
}

function roll(ctx: Ctx): void {
  const { s } = ctx;
  const { roll: dice, deck } = rollDice(s.settings.dice, s.rng, s.balancedDiceDeck);
  s.balancedDiceDeck = deck;
  s.lastRoll = dice;
  const total = rollTotal(dice);
  s.stats.rolls[total] = (s.stats.rolls[total] ?? 0) + 1;
  ctx.events.push({ type: 'rolled', player: ctx.actor, roll: dice });

  if (total !== ROBBER_ROLL) {
    produce(ctx, total);
    s.phase = { kind: 'main' };
    return;
  }
  const robberPhase: Phase = { kind: 'moveRobber', then: { kind: 'main' } };
  const pending: Partial<Record<PlayerId, number>> = {};
  for (const p of s.players) {
    const size = handSize(p.hand);
    if (size > s.settings.discardLimit) pending[p.id] = Math.floor(size / 2);
  }
  s.phase = Object.keys(pending).length > 0 ? { kind: 'discard', pending, then: robberPhase } : robberPhase;
}

function discard(ctx: Ctx, { cards }: ActionOf<'discard'>): void {
  const { s } = ctx;
  if (s.phase.kind !== 'discard') fail('Nothing to discard');
  const required = s.phase.pending[ctx.actor];
  if (required === undefined) fail('You do not need to discard');
  if (!isResourceBundle(cards)) fail('Invalid cards');
  if (bundleSize(cards) !== required) fail(`Discard exactly ${required} cards`);
  const hand = seat(s, ctx.actor).hand;
  if (!hasCards(hand, cards)) fail('You do not have those cards');
  moveCards(hand, s.bank, cards);
  ctx.events.push({ type: 'discarded', player: ctx.actor, cards });
  const pending = { ...s.phase.pending };
  delete pending[ctx.actor];
  s.phase = Object.keys(pending).length > 0 ? { ...s.phase, pending } : s.phase.then;
}

function stealFrom(ctx: Ctx, victim: PlayerId): void {
  const { s } = ctx;
  const victimHand = seat(s, victim).hand;
  const card = pick(s.rng, cardsInHand(victimHand));
  moveCards(victimHand, seat(s, ctx.actor).hand, { [card]: 1 });
  s.stats.resourcesStolen[ctx.actor] = (s.stats.resourcesStolen[ctx.actor] ?? 0) + 1;
  ctx.events.push({ type: 'stole', thief: ctx.actor, victim, card });
}

function moveRobber(ctx: Ctx, { tile }: ActionOf<'moveRobber'>): void {
  const { s } = ctx;
  if (s.phase.kind !== 'moveRobber') fail('You cannot move the robber now');
  requireIn(legalRobberTiles(s, ctx.actor), tile, 'You cannot move the robber there');
  const then = s.phase.then;
  s.robber = tile;
  ctx.events.push({ type: 'robberMoved', player: ctx.actor, tile });
  const candidates = playersOnTile(occupancy(s), tile).filter(
    (id) => id !== ctx.actor && handSize(seat(s, id).hand) > 0,
  );
  if (candidates.length === 1) stealFrom(ctx, candidates[0]!);
  s.phase = candidates.length > 1 ? { kind: 'steal', candidates, then } : then;
}

function steal(ctx: Ctx, { victim }: ActionOf<'steal'>): void {
  const { s } = ctx;
  if (s.phase.kind !== 'steal') fail('There is nobody to steal from');
  requireIn(s.phase.candidates, victim, 'You cannot steal from that player');
  const then = s.phase.then;
  stealFrom(ctx, victim);
  s.phase = then;
}

function buyDev(ctx: Ctx): void {
  const { s } = ctx;
  if (s.devDeck.length === 0) fail('No development cards left');
  pay(ctx, 'devCard');
  const card = s.devDeck.pop()!;
  seat(s, ctx.actor).devCards.push({ card, boughtOnTurn: s.turnNumber });
  s.stats.devCardsBought[ctx.actor] = (s.stats.devCardsBought[ctx.actor] ?? 0) + 1;
  ctx.events.push({ type: 'boughtDev', player: ctx.actor });
}

function takeDevCard(ctx: Ctx, card: DevCard): void {
  const { s } = ctx;
  if (s.devPlayedThisTurn) fail('You already played a development card this turn');
  const me = seat(s, ctx.actor);
  const index = me.devCards.findIndex((d) => d.card === card && d.boughtOnTurn < s.turnNumber);
  if (index === -1) {
    fail(me.devCards.some((d) => d.card === card) ? 'You cannot play a card on the turn you bought it' : 'You do not have that card');
  }
  me.devCards.splice(index, 1);
  s.devPlayedThisTurn = true;
  ctx.events.push({ type: 'playedDev', player: ctx.actor, card });
}

function playKnight(ctx: Ctx): void {
  const { s } = ctx;
  takeDevCard(ctx, 'knight');
  seat(s, ctx.actor).knightsPlayed += 1;
  ctx.events.push(...awardLargestArmy(s));
  s.phase = { kind: 'moveRobber', then: s.phase };
}

function playRoadBuilding(ctx: Ctx): void {
  const { s } = ctx;
  const roadsLeft = PIECE_LIMITS.roads - seat(s, ctx.actor).roads.length;
  const then = s.phase;
  s.phase = { kind: 'roadBuilding', remaining: Math.min(ROADS_PER_CARD, roadsLeft), then };
  if (roadsLeft === 0 || legalPlacements(s, ctx.actor).roads.length === 0) fail('You have nowhere to build a road');
  takeDevCard(ctx, 'roadBuilding');
}

function playYearOfPlenty(ctx: Ctx, { cards }: ActionOf<'playYearOfPlenty'>): void {
  const { s } = ctx;
  if (!isResourceBundle(cards) || bundleSize(cards) !== YEAR_OF_PLENTY_CARDS) {
    fail(`Choose exactly ${YEAR_OF_PLENTY_CARDS} resources`);
  }
  if (!hasCards(s.bank, cards)) fail('The bank does not have those cards');
  takeDevCard(ctx, 'yearOfPlenty');
  moveCards(s.bank, seat(s, ctx.actor).hand, cards);
  ctx.events.push({ type: 'yearOfPlenty', player: ctx.actor, cards });
}

function playMonopoly(ctx: Ctx, { card }: ActionOf<'playMonopoly'>): void {
  const { s } = ctx;
  requireIn(RESOURCES, card, 'Pick a resource');
  takeDevCard(ctx, 'monopoly');
  const me = seat(s, ctx.actor);
  let total = 0;
  for (const p of s.players) {
    if (p.id === ctx.actor) continue;
    total += p.hand[card];
    moveCards(p.hand, me.hand, { [card]: p.hand[card] });
  }
  ctx.events.push({ type: 'monopoly', player: ctx.actor, card, total });
}

function validTradeBundles(give: unknown, want: unknown): give is CardBundle {
  if (!isResourceBundle(give) || !isResourceBundle(want)) return false;
  if (bundleSize(give) === 0 || bundleSize(want) === 0) return false;
  return bundleEntries(give).every(([c]) => !want[c]);
}

function bankTrade(ctx: Ctx, { give, get }: ActionOf<'bankTrade'>): void {
  const { s } = ctx;
  if (!validTradeBundles(give, get)) fail('Invalid trade');
  const rates = tradeRates(s, ctx.actor);
  let credits = 0;
  for (const [card, n] of bundleEntries(give)) {
    const rate = rates[card as Resource];
    if (n % rate !== 0) fail(`Give ${card} in multiples of ${rate}`);
    credits += n / rate;
  }
  if (credits !== bundleSize(get)) fail('Those amounts do not match your trade rates');
  const hand = seat(s, ctx.actor).hand;
  if (!hasCards(hand, give)) fail('You do not have those cards');
  if (!hasCards(s.bank, get)) fail('The bank does not have those cards');
  moveCards(hand, s.bank, give);
  moveCards(s.bank, hand, get);
  s.stats.tradesMade[ctx.actor] = (s.stats.tradesMade[ctx.actor] ?? 0) + 1;
  ctx.events.push({ type: 'bankTrade', player: ctx.actor, give, get });
}

function findTrade(s: GameState, id: TradeId): TradeOffer {
  return s.trades.find((t) => t.id === id) ?? fail('That trade is no longer open');
}

function addressedTo(trade: TradeOffer, player: PlayerId): boolean {
  return trade.from !== player && (trade.to === 'anyone' || trade.to === player);
}

function offerTrade(ctx: Ctx, { to, give, want, counterOf }: ActionOf<'offerTrade'>): void {
  const { s, actor } = ctx;
  const current = currentPlayer(s);
  if (!validTradeBundles(give, want)) fail('Invalid trade');
  if (!hasCards(seat(s, actor).hand, give)) fail('You do not have those cards');

  let recipient: PlayerId | 'anyone';
  if (counterOf == null) {
    if (actor !== current) fail('Only the player whose turn it is can start a trade');
    if (to !== 'anyone' && (to === actor || !s.players.some((p) => p.id === to))) fail('Invalid trade partner');
    recipient = to;
  } else {
    const original = findTrade(s, counterOf);
    if (actor === current || original.from !== current || !addressedTo(original, actor)) fail('You cannot counter that trade');
    recipient = current;
  }

  const id = s.nextTradeId as TradeId;
  s.nextTradeId += 1;
  s.trades.push({ id, from: actor, to: recipient, give, want, responses: {}, counterOf: counterOf ?? null });
  ctx.events.push({ type: 'tradeOffered', trade: id, from: actor });
}

function dropTrade(s: GameState, id: TradeId): void {
  s.trades = s.trades.filter((t) => t.id !== id && t.counterOf !== id);
}

function respondTrade(ctx: Ctx, { trade: id, response }: ActionOf<'respondTrade'>): void {
  const { s, actor } = ctx;
  const trade = findTrade(s, id);
  if (response !== 'accept' && response !== 'decline') fail('Invalid response');
  if (!addressedTo(trade, actor)) fail('That trade is not for you');
  if (actor === currentPlayer(s)) {
    if (response !== 'decline') fail('Confirm the trade to accept it');
    dropTrade(s, id);
    return;
  }
  if (response === 'accept' && !hasCards(seat(s, actor).hand, trade.want)) fail('You do not have those cards');
  trade.responses[actor] = response;
}

function confirmTrade(ctx: Ctx, { trade: id, with: partner }: ActionOf<'confirmTrade'>): void {
  const { s, actor } = ctx;
  const trade = findTrade(s, id);
  const isOwnOffer = trade.from === actor;
  const ok = isOwnOffer
    ? addressedTo(trade, partner) && trade.responses[partner] === 'accept'
    : trade.to === actor && partner === trade.from;
  if (!ok) fail('That player has not accepted this trade');
  const counterparty = isOwnOffer ? partner : actor;
  const fromHand = seat(s, trade.from).hand;
  const otherHand = seat(s, counterparty).hand;
  if (!hasCards(fromHand, trade.give) || !hasCards(otherHand, trade.want)) fail('Someone no longer has those cards');
  moveCards(fromHand, otherHand, trade.give);
  moveCards(otherHand, fromHand, trade.want);
  for (const p of [trade.from, counterparty]) s.stats.tradesMade[p] = (s.stats.tradesMade[p] ?? 0) + 1;
  dropTrade(s, id);
  ctx.events.push({ type: 'playerTrade', from: trade.from, to: counterparty, give: trade.give, get: trade.want });
}

function cancelTrade(ctx: Ctx, { trade: id }: ActionOf<'cancelTrade'>): void {
  if (findTrade(ctx.s, id).from !== ctx.actor) fail('Only the player who offered a trade can cancel it');
  dropTrade(ctx.s, id);
}

function endTurn(ctx: Ctx): void {
  const { s } = ctx;
  s.trades = [];
  s.devPlayedThisTurn = false;
  s.turnIndex = (s.turnIndex + 1) % s.order.length;
  s.turnNumber += 1;
  s.phase = { kind: 'preRoll' };
  ctx.events.push({ type: 'turnEnded', player: ctx.actor, auto: ctx.auto });
}

const ck = CK_ONLY;

const RULES: RuleTable = {
  placeSettlement: { phases: ['setup', 'main'], who: 'current', run: placeSettlement },
  placeRoad: { phases: ['setup', 'main', 'roadBuilding'], who: 'current', run: placeRoad },
  placeCity: { phases: ['main'], who: 'current', run: placeCity },
  roll: { phases: ['preRoll'], who: 'current', run: roll },
  discard: { phases: ['discard'], who: 'anyone', run: discard },
  moveRobber: { phases: ['moveRobber'], who: 'current', run: moveRobber },
  steal: { phases: ['steal'], who: 'current', run: steal },
  buyDev: { phases: ['main'], who: 'current', run: buyDev },
  playKnight: { phases: ['preRoll', 'main'], who: 'current', run: playKnight },
  playRoadBuilding: { phases: ['main'], who: 'current', run: playRoadBuilding },
  playYearOfPlenty: { phases: ['main'], who: 'current', run: playYearOfPlenty },
  playMonopoly: { phases: ['main'], who: 'current', run: playMonopoly },
  bankTrade: { phases: ['main'], who: 'current', run: bankTrade },
  offerTrade: { phases: ['main'], who: 'anyone', run: offerTrade },
  respondTrade: { phases: ['main'], who: 'anyone', run: respondTrade },
  confirmTrade: { phases: ['main'], who: 'current', run: confirmTrade },
  cancelTrade: { phases: ['main'], who: 'anyone', run: cancelTrade },
  endTurn: { phases: ['main'], who: 'current', run: endTurn },
  buildWall: ck,
  improve: ck,
  buildKnight: ck,
  activateKnight: ck,
  promoteKnight: ck,
  moveKnight: ck,
  chaseRobber: ck,
  relocateKnight: ck,
  chooseProgressCard: ck,
  chooseAqueduct: ck,
  loseCity: ck,
  playProgress: ck,
  answerProgressPrompt: ck,
  discardProgress: ck,
};

const NOT_SUPPORTED = 'Cities & Knights is not supported yet';

function checkVictory(ctx: Ctx): void {
  const { s } = ctx;
  if (s.phase.kind === 'setup' || s.phase.kind === 'gameOver') return;
  const leader = currentPlayer(s);
  if (victoryPoints(s, leader) < s.settings.vpToWin) return;
  s.phase = { kind: 'gameOver', winner: leader };
  ctx.events.push({ type: 'gameOver', winner: leader });
}

function draftOf(state: GameState): GameState {
  return structuredClone({ ...state, log: [] });
}

export function runAction(
  state: GameState,
  player: PlayerId,
  action: Action,
  now: number,
  auto: boolean,
): ActionResult {
  if (state.settings.expansion !== 'base') return { ok: false, error: NOT_SUPPORTED };
  if (state.phase.kind === 'gameOver') return { ok: false, error: 'The game is over' };
  if (!state.players.some((p) => p.id === player)) return { ok: false, error: 'You are not in this game' };
  const rule = RULES[action?.type as Action['type']] as Rule<Action['type']> | typeof CK_ONLY | undefined;
  if (rule === undefined) return { ok: false, error: 'Unknown action' };
  if (rule === CK_ONLY) return { ok: false, error: NOT_SUPPORTED };
  if (!rule.phases.includes(state.phase.kind)) return { ok: false, error: 'You cannot do that right now' };
  if (rule.who === 'current' && player !== currentPlayer(state)) return { ok: false, error: 'It is not your turn' };

  const ctx: Ctx = { s: draftOf(state), actor: player, auto, events: [] };
  try {
    rule.run(ctx, action as never);
  } catch (error) {
    if (error instanceof RuleError) return { ok: false, error: error.message };
    throw error;
  }
  checkVictory(ctx);
  ctx.s.log = state.log.concat(ctx.events.map((event) => ({ turn: state.turnNumber, at: now, event })));
  return { ok: true, state: ctx.s, events: ctx.events };
}

export function applyAction(state: GameState, player: PlayerId, action: Action, now: number): ActionResult {
  return runAction(state, player, action, now, false);
}
