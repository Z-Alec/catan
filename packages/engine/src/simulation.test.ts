import { describe, expect, it } from 'vitest';
import { applyAction } from './apply.js';
import { placementHints } from './hints.js';
import { tradeRates } from './rules.js';
import { pick, randomInt, shuffleInPlace, nextFloat } from './rng.js';
import { victoryPoints } from './scoring.js';
import { autoAct } from './timeout.js';
import { viewFor } from './view.js';
import { newGame } from './testing.js';
import {
  RESOURCES,
  type Action,
  type CardBundle,
  type DevCard,
  type DiceMode,
  type GameEvent,
  type GameState,
  type GameView,
  type PlayerId,
  type Resource,
  type Rng,
  type TradeId,
} from './types.js';

const STEP_CAP = 30_000;
const GAMES_PER_CONFIG = 25;
const COSTS_TO_CHASE: CardBundle[] = [
  { grain: 2, ore: 3 },
  { brick: 1, lumber: 1, wool: 1, grain: 1 },
  { wool: 1, grain: 1, ore: 1 },
  { brick: 1, lumber: 1 },
];

const EXPECTED_EVENTS = [
  'placed', 'rolled', 'produced', 'bankShort', 'discarded', 'robberMoved', 'stole', 'boughtDev',
  'played:knight', 'played:roadBuilding', 'played:yearOfPlenty', 'played:monopoly', 'monopoly', 'yearOfPlenty',
  'bankTrade', 'playerTrade', 'tradeOffered', 'longestRoad', 'largestArmy', 'turnEnded', 'gameOver',
];

interface Move {
  player: PlayerId;
  action: Action;
}

const chance = (rng: Rng, p: number) => nextFloat(rng) < p;

function handCards(view: GameView, me: PlayerId): Resource[] {
  const hand = view.players.find((p) => p.id === me)!.hand!;
  return RESOURCES.flatMap((r) => Array.from({ length: hand[r] }, () => r));
}

function playableDev(view: GameView, me: PlayerId, card: DevCard): boolean {
  if (view.devPlayedThisTurn) return false;
  const cards = view.players.find((p) => p.id === me)!.devCards!;
  return cards.some((d) => d.card === card && d.boughtOnTurn < view.turnNumber);
}

function bankTradeFor(view: GameView, me: PlayerId, rng: Rng): Action | null {
  const hand = view.players.find((p) => p.id === me)!.hand!;
  const target = pick(rng, COSTS_TO_CHASE);
  const missing = RESOURCES.find((r) => hand[r] < (target[r] ?? 0));
  const rates = tradeRates(view, me);
  const spare = RESOURCES.find((r) => r !== missing && hand[r] >= rates[r] + (target[r] ?? 0));
  if (!missing || !spare || (view.bank && view.bank[missing] === 0)) return null;
  return { type: 'bankTrade', give: { [spare]: rates[spare] }, get: { [missing]: 1 } };
}

function tradeMove(view: GameView, me: PlayerId, rng: Rng): Move | null {
  const counter = view.trades.find((t) => t.to === me);
  if (counter) {
    return chance(rng, 0.5)
      ? { player: me, action: { type: 'confirmTrade', trade: counter.id, with: counter.from } }
      : { player: me, action: { type: 'respondTrade', trade: counter.id, response: 'decline' } };
  }
  const own = view.trades.find((t) => t.from === me);
  if (!own) return null;
  const accepter = view.order.find((id) => own.responses[id] === 'accept');
  return accepter
    ? { player: me, action: { type: 'confirmTrade', trade: own.id, with: accepter } }
    : { player: me, action: { type: 'cancelTrade', trade: own.id } };
}

function responderMove(state: GameState, me: PlayerId, rng: Rng): Move | null {
  const trade = state.trades.find((t) => t.from === me);
  if (!trade) return null;
  const responder = state.order.find(
    (id) =>
      id !== me &&
      (trade.to === 'anyone' || trade.to === id) &&
      !trade.responses[id] &&
      !state.trades.some((t) => t.counterOf === trade.id && t.from === id),
  );
  if (!responder) return null;
  const view = viewFor(state, responder);
  const hand = view.players.find((p) => p.id === responder)!.hand!;
  const canPay = RESOURCES.every((r) => hand[r] >= (trade.want[r] ?? 0));
  const roll = nextFloat(rng);
  if (roll < 0.15) {
    const cards = handCards(view, responder);
    const give = cards.find((c) => !trade.want[c] && !trade.give[c]);
    if (give) {
      const wantCard = RESOURCES.find((r) => (trade.give[r] ?? 0) > 0)!;
      return {
        player: responder,
        action: { type: 'offerTrade', to: me, give: { [give]: 1 }, want: { [wantCard]: 1 }, counterOf: trade.id },
      };
    }
  }
  const response = canPay && roll < 0.6 ? 'accept' : 'decline';
  return { player: responder, action: { type: 'respondTrade', trade: trade.id, response } };
}

function mainMove(state: GameState, view: GameView, me: PlayerId, rng: Rng): Move {
  const hints = placementHints(view, me);
  const say = (action: Action): Move => ({ player: me, action });
  const responder = responderMove(state, me, rng);
  if (responder) return responder;
  const trade = tradeMove(view, me, rng);
  if (trade) return trade;

  if (hints.cities.length > 0 && chance(rng, 0.9)) return say({ type: 'placeCity', vertex: pick(rng, hints.cities) });
  if (hints.settlements.length > 0 && chance(rng, 0.9)) {
    return say({ type: 'placeSettlement', vertex: pick(rng, hints.settlements) });
  }
  if (playableDev(view, me, 'knight') && chance(rng, 0.5)) return say({ type: 'playKnight' });
  if (playableDev(view, me, 'monopoly') && chance(rng, 0.5)) return say({ type: 'playMonopoly', card: pick(rng, RESOURCES) });
  if (playableDev(view, me, 'yearOfPlenty') && view.bank && chance(rng, 0.5)) {
    const bank = view.bank;
    const available = RESOURCES.filter((r) => bank[r] >= 2);
    if (available.length > 0) return say({ type: 'playYearOfPlenty', cards: { [pick(rng, available)]: 2 } });
  }
  if (playableDev(view, me, 'roadBuilding') && chance(rng, 0.5)) {
    const asIfBuilding = { ...view, phase: { kind: 'roadBuilding' as const, remaining: 2, then: view.phase } };
    if (placementHints(asIfBuilding, me).roads.length > 0) return say({ type: 'playRoadBuilding' });
  }
  const hand = view.players.find((p) => p.id === me)!.hand!;
  if (view.devDeckCount > 0 && hand.wool > 0 && hand.grain > 0 && hand.ore > 0 && chance(rng, 0.5)) {
    return say({ type: 'buyDev' });
  }
  if (hints.roads.length > 0 && chance(rng, hints.settlements.length === 0 ? 0.7 : 0.3)) {
    return say({ type: 'placeRoad', edge: pick(rng, hints.roads) });
  }
  const bankTrade = bankTradeFor(view, me, rng);
  if (bankTrade && chance(rng, 0.7)) return say(bankTrade);
  const cards = handCards(view, me);
  if (cards.length > 0 && view.trades.length === 0 && chance(rng, 0.15)) {
    const give = pick(rng, cards);
    const want = pick(rng, RESOURCES.filter((r) => r !== give));
    const to = chance(rng, 0.7) ? 'anyone' : pick(rng, view.order.filter((id) => id !== me));
    return say({ type: 'offerTrade', to, give: { [give]: 1 }, want: { [want]: 1 } });
  }
  return say({ type: 'endTurn' });
}

function chooseMove(state: GameState, rng: Rng): Move {
  const phase = state.phase;
  if (phase.kind === 'discard') {
    const [player, count] = Object.entries(phase.pending)[0] as [PlayerId, number];
    const cards = shuffleInPlace(rng, handCards(viewFor(state, player), player)).slice(0, count);
    const bundle: CardBundle = {};
    for (const c of cards) bundle[c] = (bundle[c] ?? 0) + 1;
    return { player, action: { type: 'discard', cards: bundle } };
  }
  const me = state.order[state.turnIndex]!;
  const view = viewFor(state, me);
  const hints = placementHints(view, me);
  switch (phase.kind) {
    case 'setup':
      return phase.step === 'settlement'
        ? { player: me, action: { type: 'placeSettlement', vertex: pick(rng, hints.settlements) } }
        : { player: me, action: { type: 'placeRoad', edge: pick(rng, hints.roads) } };
    case 'preRoll':
      return playableDev(view, me, 'knight') && chance(rng, 0.3)
        ? { player: me, action: { type: 'playKnight' } }
        : { player: me, action: { type: 'roll' } };
    case 'moveRobber':
      return { player: me, action: { type: 'moveRobber', tile: pick(rng, hints.robberTiles) } };
    case 'steal':
      return { player: me, action: { type: 'steal', victim: pick(rng, phase.candidates) } };
    case 'roadBuilding':
      return { player: me, action: { type: 'placeRoad', edge: pick(rng, hints.roads) } };
    case 'main':
      return mainMove(state, view, me, rng);
    default:
      throw new Error(`driver cannot act in ${phase.kind}`);
  }
}

function invariantViolations(state: GameState, perResource: number): string[] {
  const problems: string[] = [];
  for (const r of RESOURCES) {
    const total = state.bank[r] + state.players.reduce((sum, p) => sum + p.hand[r], 0);
    if (total !== perResource) problems.push(`${r} total ${total} != ${perResource}`);
    if (state.bank[r] < 0 || state.players.some((p) => p.hand[r] < 0)) problems.push(`negative ${r}`);
  }
  const vertices = state.players.flatMap((p) => [...p.settlements, ...p.cities]);
  const roads = state.players.flatMap((p) => p.roads);
  if (new Set(vertices).size !== vertices.length) problems.push('two buildings share a vertex');
  if (new Set(roads).size !== roads.length) problems.push('two roads share an edge');
  for (const p of state.players) {
    if (p.roads.length > 15 || p.settlements.length > 5 || p.cities.length > 4) problems.push(`${p.id} over piece limit`);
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
    expect(p.hand, 'other hand hidden').toBeNull();
    expect(p.devCards, 'other dev cards hidden').toBeNull();
  }
  for (const { event } of view.log) {
    if (event.type === 'stole' && viewer !== event.thief && viewer !== event.victim) {
      expect(event.card, 'stolen card hidden from bystanders').toBeNull();
    }
  }
  const json = JSON.stringify(view);
  expect(json).not.toContain('"seed"');
  expect(json).not.toContain('"devDeck"');
  expect(json).not.toContain('balancedDiceDeck');
  if (state.settings.hiddenBank) expect(view.bank).toBeNull();
  if (state.phase.kind !== 'gameOver') {
    expect(view.stats).toBeNull();
    for (const p of view.players) if (p.id !== viewer) expect(p.vp).toBeNull();
  }
}

function eventLabel(event: GameEvent): string {
  return event.type === 'playedDev' ? `played:${event.card}` : event.type;
}

function cancelOrDecline(state: GameState, me: PlayerId, trade: TradeId): Action {
  const offer = state.trades.find((t) => t.id === trade)!;
  return offer.from === me ? { type: 'cancelTrade', trade } : { type: 'respondTrade', trade, response: 'decline' };
}

interface GameSummary {
  steps: number;
  winner: PlayerId;
  turns: number;
  events: Set<string>;
}

function playRandomGame(players: number, dice: DiceMode, seed: number): GameSummary {
  const rng: Rng = { seed: seed * 7919 + 13 };
  let state = newGame(players, seed, {
    dice,
    friendlyRobber: chance(rng, 0.5),
    hiddenBank: chance(rng, 0.5),
    discardLimit: chance(rng, 0.8) ? 7 : 9,
    turnTimer: 'fast',
  });
  const perResource = state.bank.brick;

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
      if (!result.ok) throw new Error(`step ${step}: ${action.type} by ${player} in ${state.phase.kind}: ${result.error}`);
      state = result.state;
    }
    const problems = invariantViolations(state, perResource);
    if (problems.length > 0) expect(problems, `step ${step}`).toEqual([]);
    if (step % 5 === 0) assertViewPrivate(state, randomInt(rng, 4) === 0 ? null : pick(rng, state.order));
  }
  throw new Error(`game ${seed} did not finish within ${STEP_CAP} steps`);
}

describe('random full games', () => {
  for (const players of [3, 4, 5, 6]) {
    for (const dice of ['random', 'balanced'] as const) {
      it(`${players} players with ${dice} dice keep every invariant and reach a winner`, { timeout: 120_000 }, () => {
        const seen = new Set<string>();
        for (let i = 0; i < GAMES_PER_CONFIG; i++) {
          const summary = playRandomGame(players, dice, players * 1000 + (dice === 'random' ? 0 : 500) + i);
          summary.events.forEach((e) => seen.add(e));
        }
        expect([...EXPECTED_EVENTS].filter((e) => !seen.has(e))).toEqual([]);
      });
    }
  }

  it('replays identically from the same seed', () => {
    expect(playRandomGame(4, 'random', 42)).toEqual(playRandomGame(4, 'random', 42));
  });
});
