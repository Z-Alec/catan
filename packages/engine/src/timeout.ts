import type { GameState, PlayerId } from './types.js';

export function turnSeconds(_state: GameState): number | null {
  throw new Error('not implemented');
}

export function autoAct(_state: GameState, _now: number): { state: GameState; actor: PlayerId } {
  throw new Error('not implemented');
}
