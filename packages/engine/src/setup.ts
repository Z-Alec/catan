import type { GameState, PlayerColor, PlayerId, Settings } from './types.js';

export interface NewPlayer {
  id: PlayerId;
  name: string;
  color: PlayerColor;
}

export function defaultSettings(expansion: Settings['expansion'] = 'base'): Settings {
  return {
    expansion,
    maxPlayers: 4,
    vpToWin: expansion === 'ck' ? 13 : 10,
    turnTimer: 'normal',
    discardLimit: 7,
    friendlyRobber: false,
    hiddenBank: false,
    dice: 'random',
  };
}

export function createGame(_settings: Settings, _players: NewPlayer[], _seed: number): GameState {
  throw new Error('not implemented');
}
