import { applyAction } from './apply.js';
import { emptyHand } from './cards.js';
import { createGame, defaultSettings, type NewPlayer } from './setup.js';
import { PLAYER_COLORS, type Action, type Expansion, type GameState, type PlayerId, type Settings } from './types.js';

export function makePlayers(count: number): NewPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}` as PlayerId,
    name: `Player ${i + 1}`,
    color: PLAYER_COLORS[i]!,
  }));
}

const RULEBOOK_SETTINGS: Partial<Settings> = { friendlyRobber: false, dice: 'random' };

export function newGame(count: number, seed: number, overrides: Partial<Settings> = {}): GameState {
  const expansion: Expansion = overrides.expansion ?? 'base';
  return createGame({ ...defaultSettings(expansion), ...RULEBOOK_SETTINGS, ...overrides }, makePlayers(count), seed);
}

export function emptyMainPhase(count: number, seed: number, overrides: Partial<Settings> = {}): GameState {
  const state = newGame(count, seed, overrides);
  for (const p of state.players) {
    p.hand = emptyHand();
    p.settlements = [];
    p.cities = [];
    p.roads = [];
  }
  return { ...state, phase: { kind: 'main' }, turnIndex: 0, turnNumber: 1 };
}

export function emptyCkMainPhase(count: number, seed: number, overrides: Partial<Settings> = {}): GameState {
  return emptyMainPhase(count, seed, { expansion: 'ck', ...overrides });
}

export function current(state: GameState): PlayerId {
  return state.order[state.turnIndex]!;
}

export function seatOf(state: GameState, id: PlayerId) {
  return state.players.find((p) => p.id === id)!;
}

export function act(state: GameState, player: PlayerId, action: Action, now = 0): GameState {
  const result = applyAction(state, player, action, now);
  if (!result.ok) throw new Error(`${action.type} by ${player} failed: ${result.error}`);
  return result.state;
}

export function refuse(state: GameState, player: PlayerId, action: Action): string {
  const result = applyAction(state, player, action, 0);
  if (result.ok) throw new Error(`${action.type} by ${player} was expected to fail`);
  return result.error;
}

const SEED_SEARCH_LIMIT = 10_000;

export function rollExactly(state: GameState, total: number, event?: 'barbarian' | 'trade' | 'politics' | 'science'): GameState {
  for (let seed = 1; seed < SEED_SEARCH_LIMIT; seed++) {
    const result = applyAction({ ...state, rng: { seed } }, current(state), { type: 'roll' }, 0);
    if (!result.ok) throw new Error(`roll failed: ${result.error}`);
    const roll = result.state.lastRoll!;
    if (roll.red + roll.yellow === total && (event === undefined || roll.event === event)) return result.state;
  }
  throw new Error(`no seed rolls ${total}${event ? ` with ${event}` : ''}`);
}

export function rollFaces(state: GameState, red: number, yellow: number, event: 'barbarian' | 'trade' | 'politics' | 'science'): GameState {
  for (let seed = 1; seed < SEED_SEARCH_LIMIT; seed++) {
    const result = applyAction({ ...state, rng: { seed } }, current(state), { type: 'roll' }, 0);
    if (!result.ok) throw new Error(`roll failed: ${result.error}`);
    const roll = result.state.lastRoll!;
    if (roll.red === red && roll.yellow === yellow && roll.event === event) return result.state;
  }
  throw new Error(`no seed rolls ${red}/${yellow} with ${event}`);
}
