import type { GameState, GameView, PlayerId } from './types.js';

export function viewFor(_state: GameState, _player: PlayerId | null): GameView {
  throw new Error('not implemented');
}
