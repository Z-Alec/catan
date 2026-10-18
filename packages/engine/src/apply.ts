import type { Action, ActionResult, GameState, PlayerId } from './types.js';

export function applyAction(_state: GameState, _player: PlayerId, _action: Action, _now: number): ActionResult {
  throw new Error('not implemented');
}
