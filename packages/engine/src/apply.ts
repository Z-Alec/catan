import {
  bundleEntries,
  bundleSize,
  cardsInHand,
  handSize,
  hasCards,
  isCardBundle,
  moveCards,
  PIECE_LIMITS,
} from './cards.js';
import { ActionOf, Ctx, fail, pay, phaseIs, requireIn, RuleError, seat, type Rule, type RuleTable } from './ctx.js';
import { rollDice } from './dice.js';
import { legalPlacements } from './hints.js';
import {
  activateKnight,
  buildKnight,
  buildWall,
  chaseRobber,
  chooseAqueduct,
  chooseProgressTrack,
  discardProgress,
  improve,
  loseCity,
  moveKnight,
  placeMetropolis,
  promoteKnight,
  relocateKnight,
  removeKnight,
} from './knights.js';
import { resolveRoll } from './production.js';
import {
  answerHarbor,
  giveCards,
  nextHarborOffer,
  offerHarbor,
  placeFreeKnight,
  playProgress,
  stealProgress,
  takeCards,
} from './progress.js';
import { pick } from './rng.js';
import { addressees, currentPlayer, legalRobberTiles, occupancy, playersOnTile, tradeRates, TILE_RESOURCE } from './rules.js';
import { awardLargestArmy, awardLongestRoad, victoryPoints } from './scoring.js';
import {
  RESOURCES,
  type Action,
  type ActionResult,
  type CardBundle,
  type DevCard,
  type GameState,
  type Phase,
  type PlayerId,
  type TradeId,
  type TradeOffer,
} from './types.js';

const ROADS_PER_CARD = 2;
const YEAR_OF_PLENTY_CARDS = 2;
const SPECIAL_BUILD_FROM = 5;

const BUILD_PHASES = ['main', 'specialBuild'] as const;

function paysForBuilding(s: GameState): boolean {
  return s.phase.kind === 'main' || s.phase.kind === 'specialBuild';
}

function advanceSetup(s: GameState, round: 1 | 2): void {
  const last = s.order.length - 1;
  const secondPiece = s.ck ? 'city' : 'settlement';
  if (round === 1 && s.turnIndex < last) {
    s.turnIndex += 1;
    s.phase = { kind: 'setup', round: 1, step: 'settlement', lastVertex: null };
  } else if (round === 1) {
    s.phase = { kind: 'setup', round: 2, step: secondPiece, lastVertex: null };
  } else if (s.turnIndex > 0) {
    s.turnIndex -= 1;
    s.phase = { kind: 'setup', round: 2, step: secondPiece, lastVertex: null };
  } else {
    s.turnNumber = 1;
    s.phase = { kind: 'preRoll' };
  }
}

function grantStartingResources(ctx: Ctx, vertex: number): void {
  const topo = occupancy(ctx.s).topo;
  const gained: CardBundle = {};
  for (const tile of topo.vertexTiles[vertex]!) {
    const resource = TILE_RESOURCE[ctx.s.board.tiles[tile]!.terrain];
    if (resource) gained[resource] = (gained[resource] ?? 0) + 1;
  }
  moveCards(ctx.s.bank, seat(ctx.s, ctx.actor).hand, gained);
}

function placeSettlement(ctx: Ctx, { vertex }: ActionOf<'placeSettlement'>): void {
  const { s } = ctx;
  if (s.phase.kind === 'setup' && s.phase.step !== 'settlement') fail('Place your road first');
  requireIn(legalPlacements(s, ctx.actor).settlements, vertex, 'You cannot build a settlement there');
  if (paysForBuilding(s)) pay(ctx, 'settlement');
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
  if (paysForBuilding(s)) pay(ctx, 'road');
  seat(s, ctx.actor).roads.push(edge);
  ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'road', at: edge });
  ctx.events.push(...awardLongestRoad(s));

  const phase = s.phase;
  if (phase.kind === 'setup') advanceSetup(s, phase.round);
  if (phase.kind === 'ckReplaceRoad') s.phase = phase.then;
  if (phase.kind === 'roadBuilding') {
    const remaining = phase.remaining - 1;
    s.phase = { ...phase, remaining };
    if (remaining === 0 || legalPlacements(s, ctx.actor).roads.length === 0) s.phase = phase.then;
  }
}

function placeCity(ctx: Ctx, { vertex }: ActionOf<'placeCity'>): void {
  const { s } = ctx;
  if (s.phase.kind === 'setup' && s.phase.step !== 'city') fail('You cannot build a city now');
  requireIn(legalPlacements(s, ctx.actor).cities, vertex, 'You cannot build a city there');
  const me = seat(s, ctx.actor);
  if (s.phase.kind === 'setup') {
    me.cities.push(vertex);
    grantStartingResources(ctx, vertex);
    s.phase = { ...s.phase, step: 'road', lastVertex: vertex };
  } else {
    pay(ctx, 'city');
    me.settlements = me.settlements.filter((v) => v !== vertex);
    me.cities.push(vertex);
  }
  ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'city', at: vertex });
  ctx.events.push(...awardLongestRoad(s));
}

function roll(ctx: Ctx): void {
  const { s } = ctx;
  const { roll: dice, deck } = rollDice(s.settings.dice, s.rng, s.balancedDiceDeck, s.ck !== null);
  s.balancedDiceDeck = deck;
  resolveRoll(ctx, dice);
}

function discard(ctx: Ctx, { cards }: ActionOf<'discard'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'discard');
  const required = phase.pending[ctx.actor];
  if (required === undefined) fail('You do not need to discard');
  if (!isCardBundle(cards)) fail('Invalid cards');
  if (bundleSize(cards) !== required) fail(`Discard exactly ${required} cards`);
  const hand = seat(s, ctx.actor).hand;
  if (!hasCards(hand, cards)) fail('You do not have those cards');
  moveCards(hand, s.bank, cards);
  ctx.events.push({ type: 'discarded', player: ctx.actor, cards });
  const pending = { ...phase.pending };
  delete pending[ctx.actor];
  s.phase = Object.keys(pending).length > 0 ? { ...phase, pending } : phase.then;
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
  const phase = phaseIs(s, 'moveRobber');
  requireIn(legalRobberTiles(s, ctx.actor), tile, 'You cannot move the robber there');
  s.robber = tile;
  ctx.events.push({ type: 'robberMoved', player: ctx.actor, tile });
  const candidates = playersOnTile(occupancy(s), tile).filter(
    (id) => id !== ctx.actor && handSize(seat(s, id).hand) > 0,
  );
  if (candidates.length === 1) stealFrom(ctx, candidates[0]!);
  s.phase = candidates.length > 1 ? { kind: 'steal', candidates, then: phase.then } : phase.then;
}

function steal(ctx: Ctx, { victim }: ActionOf<'steal'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'steal');
  requireIn(phase.candidates, victim, 'You cannot steal from that player');
  stealFrom(ctx, victim);
  s.phase = phase.then;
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
  if (!isCardBundle(cards) || bundleSize(cards) !== YEAR_OF_PLENTY_CARDS) {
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
  if (!isCardBundle(give) || !isCardBundle(want)) return false;
  if (bundleSize(give) === 0 || bundleSize(want) === 0) return false;
  return bundleEntries(give).every(([c]) => !want[c]);
}

function bankTrade(ctx: Ctx, { give, get }: ActionOf<'bankTrade'>): void {
  const { s } = ctx;
  if (!validTradeBundles(give, get)) fail('Invalid trade');
  const rates = tradeRates(s, ctx.actor);
  let credits = 0;
  for (const [card, n] of bundleEntries(give)) {
    const rate = rates[card];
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

function startNextTurn(s: GameState): void {
  s.turnIndex = (s.turnIndex + 1) % s.order.length;
  s.turnNumber += 1;
  s.phase = { kind: 'preRoll' };
}

function endTurn(ctx: Ctx): void {
  const { s } = ctx;
  s.trades = [];
  s.devPlayedThisTurn = false;
  if (s.ck) s.ck.thisTurn = { fleetGood: null, craneDiscount: false };
  ctx.events.push({ type: 'turnEnded', player: ctx.actor, auto: ctx.auto });
  if (s.order.length < SPECIAL_BUILD_FROM) {
    startNextTurn(s);
    return;
  }
  const others = Array.from({ length: s.order.length - 1 }, (_, i) => s.order[(s.turnIndex + 1 + i) % s.order.length]!);
  s.phase = { kind: 'specialBuild', builder: others[0]!, remaining: others.slice(1) };
}

function passSpecialBuild(ctx: Ctx): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'specialBuild');
  ctx.events.push({ type: 'buildPassed', player: ctx.actor, auto: ctx.auto });
  const [builder, ...remaining] = phase.remaining;
  if (builder === undefined) startNextTurn(s);
  else s.phase = { kind: 'specialBuild', builder, remaining };
}

function skip(ctx: Ctx): void {
  const { s } = ctx;
  switch (s.phase.kind) {
    case 'specialBuild':
      return passSpecialBuild(ctx);
    case 'ckHarborOffer':
      s.phase = nextHarborOffer(ctx, s.phase.remaining, s.phase.then);
      return;
    case 'ckPlaceKnight':
    case 'ckReplaceRoad':
      s.phase = s.phase.then;
      return;
    default:
      fail('Nothing to skip');
  }
}

function buildOrPlaceKnight(ctx: Ctx, action: ActionOf<'buildKnight'>): void {
  if (ctx.s.phase.kind === 'ckPlaceKnight') placeFreeKnight(ctx, action.vertex);
  else buildKnight(ctx, action);
}

const RULES: RuleTable = {
  placeSettlement: { phases: ['setup', ...BUILD_PHASES], who: 'addressee', scope: 'both', run: placeSettlement },
  placeRoad: { phases: ['setup', ...BUILD_PHASES, 'roadBuilding', 'ckReplaceRoad'], who: 'addressee', scope: 'both', run: placeRoad },
  placeCity: { phases: ['setup', ...BUILD_PHASES], who: 'addressee', scope: 'both', run: placeCity },
  roll: { phases: ['preRoll'], who: 'addressee', scope: 'both', run: roll },
  discard: { phases: ['discard'], who: 'addressee', scope: 'both', run: discard },
  moveRobber: { phases: ['moveRobber'], who: 'addressee', scope: 'both', run: moveRobber },
  steal: { phases: ['steal'], who: 'addressee', scope: 'both', run: steal },
  buyDev: { phases: [...BUILD_PHASES], who: 'addressee', scope: 'base', run: buyDev },
  playKnight: { phases: ['preRoll', 'main'], who: 'addressee', scope: 'base', run: playKnight },
  playRoadBuilding: { phases: ['main'], who: 'addressee', scope: 'base', run: playRoadBuilding },
  playYearOfPlenty: { phases: ['main'], who: 'addressee', scope: 'base', run: playYearOfPlenty },
  playMonopoly: { phases: ['main'], who: 'addressee', scope: 'base', run: playMonopoly },
  bankTrade: { phases: ['main'], who: 'addressee', scope: 'both', run: bankTrade },
  offerTrade: { phases: ['main'], who: 'anyone', scope: 'both', run: offerTrade },
  respondTrade: { phases: ['main'], who: 'anyone', scope: 'both', run: respondTrade },
  confirmTrade: { phases: ['main'], who: 'addressee', scope: 'both', run: confirmTrade },
  cancelTrade: { phases: ['main'], who: 'anyone', scope: 'both', run: cancelTrade },
  endTurn: { phases: ['main'], who: 'addressee', scope: 'both', run: endTurn },
  skip: { phases: ['specialBuild', 'ckHarborOffer', 'ckPlaceKnight', 'ckReplaceRoad'], who: 'addressee', scope: 'both', run: skip },
  buildWall: { phases: [...BUILD_PHASES], who: 'addressee', scope: 'ck', run: buildWall },
  improve: { phases: [...BUILD_PHASES], who: 'addressee', scope: 'ck', run: improve },
  placeMetropolis: { phases: ['ckPlaceMetropolis'], who: 'addressee', scope: 'ck', run: placeMetropolis },
  buildKnight: { phases: [...BUILD_PHASES, 'ckPlaceKnight'], who: 'addressee', scope: 'ck', run: buildOrPlaceKnight },
  activateKnight: { phases: [...BUILD_PHASES], who: 'addressee', scope: 'ck', run: activateKnight },
  promoteKnight: { phases: [...BUILD_PHASES], who: 'addressee', scope: 'ck', run: promoteKnight },
  moveKnight: { phases: ['main'], who: 'addressee', scope: 'ck', run: moveKnight },
  chaseRobber: { phases: ['main'], who: 'addressee', scope: 'ck', run: chaseRobber },
  relocateKnight: { phases: ['ckDisplacedKnight'], who: 'addressee', scope: 'ck', run: relocateKnight },
  removeKnight: { phases: ['ckDisplacedKnight', 'ckDeserter'], who: 'addressee', scope: 'ck', run: removeKnight },
  chooseProgressTrack: { phases: ['ckChooseProgress'], who: 'addressee', scope: 'ck', run: chooseProgressTrack },
  chooseAqueduct: { phases: ['ckChooseAqueduct'], who: 'addressee', scope: 'ck', run: chooseAqueduct },
  loseCity: { phases: ['ckLoseCity'], who: 'addressee', scope: 'ck', run: loseCity },
  playProgress: { phases: ['preRoll', 'main'], who: 'addressee', scope: 'ck', run: playProgress },
  discardProgress: { phases: ['ckDiscardProgress'], who: 'addressee', scope: 'ck', run: discardProgress },
  stealProgress: { phases: ['ckSpy'], who: 'addressee', scope: 'ck', run: stealProgress },
  takeCards: { phases: ['ckMasterMerchant'], who: 'addressee', scope: 'ck', run: takeCards },
  giveCards: { phases: ['ckGiveCards'], who: 'addressee', scope: 'ck', run: giveCards },
  offerHarbor: { phases: ['ckHarborOffer'], who: 'addressee', scope: 'ck', run: offerHarbor },
  answerHarbor: { phases: ['ckHarborAnswer'], who: 'addressee', scope: 'ck', run: answerHarbor },
};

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

function scopeAllows(scope: Rule<Action['type']>['scope'], state: GameState): boolean {
  return scope === 'both' || (scope === 'ck') === (state.ck !== null);
}

export function runAction(
  state: GameState,
  player: PlayerId,
  action: Action,
  now: number,
  auto: boolean,
): ActionResult {
  if (state.phase.kind === 'gameOver') return { ok: false, error: 'The game is over' };
  if (!state.players.some((p) => p.id === player)) return { ok: false, error: 'You are not in this game' };
  const rule = RULES[action?.type as Action['type']] as Rule<Action['type']> | undefined;
  if (rule === undefined) return { ok: false, error: 'Unknown action' };
  if (!scopeAllows(rule.scope, state)) return { ok: false, error: 'That action is not part of this game mode' };
  if (!rule.phases.includes(state.phase.kind)) return { ok: false, error: 'You cannot do that right now' };
  if (rule.who === 'addressee' && !addressees(state).includes(player)) return { ok: false, error: 'It is not your turn' };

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
