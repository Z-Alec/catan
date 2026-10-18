import { applyAction } from './apply.js';
import { emptyHand } from './cards.js';
import { createGame, defaultSettings, type NewPlayer } from './setup.js';
import { PLAYER_COLORS, type Action, type GameState, type PlayerId, type Settings } from './types.js';

export function makePlayers(count: number): NewPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}` as PlayerId,
    name: `Player ${i + 1}`,
    color: PLAYER_COLORS[i]!,
  }));
}

export function newGame(count: number, seed: number, overrides: Partial<Settings> = {}): GameState {
  return createGame({ ...defaultSettings('base'), ...overrides }, makePlayers(count), seed);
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

const SEED_SEARCH_LIMIT = 10_000;

export function rollExactly(state: GameState, total: number): GameState {
  for (let seed = 1; seed < SEED_SEARCH_LIMIT; seed++) {
    const result = applyAction({ ...state, rng: { seed } }, current(state), { type: 'roll' }, 0);
    if (!result.ok) throw new Error(`roll failed: ${result.error}`);
    const roll = result.state.lastRoll!;
    if (roll.red + roll.yellow === total) return result.state;
  }
  throw new Error(`no seed rolls ${total}`);
}
