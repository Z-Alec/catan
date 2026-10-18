import type { Card, PlayerColor, PortKind, Terrain } from '@hexlands/engine';

export const PLAYER_HEX: Record<PlayerColor, string> = {
  red: '#d6453d',
  blue: '#2f6fd6',
  orange: '#ec8a1c',
  white: '#f2efe6',
  green: '#3f9a4a',
  purple: '#8a4fc7',
};

export const PLAYER_INK: Record<PlayerColor, string> = {
  red: '#ff8f86',
  blue: '#82adff',
  orange: '#ffb35c',
  white: '#f2efe6',
  green: '#7fd487',
  purple: '#c39bf0',
};

export const TERRAIN_FILL: Record<Terrain, { base: string; shade: string; light: string }> = {
  hills: { base: '#c9683f', shade: '#9d4a2a', light: '#e08a5f' },
  forest: { base: '#2f7a3b', shade: '#1f5628', light: '#4c9a52' },
  pasture: { base: '#8fc85a', shade: '#6aa23c', light: '#b7e186' },
  fields: { base: '#e2b93b', shade: '#b98f1f', light: '#f2d673' },
  mountains: { base: '#8a93a3', shade: '#5f6878', light: '#b6bdc9' },
  desert: { base: '#dcc58f', shade: '#bea567', light: '#efdfb5' },
};

export const CARD_COLOR: Record<Card, string> = {
  brick: '#c4562f',
  lumber: '#2d7337',
  wool: '#8ccf5b',
  grain: '#e8bb34',
  ore: '#7d8696',
  cloth: '#c77ab8',
  coin: '#d9a92e',
  paper: '#e7dcc0',
};

export const CARD_LABEL: Record<Card, string> = {
  brick: 'Brick',
  lumber: 'Lumber',
  wool: 'Wool',
  grain: 'Grain',
  ore: 'Ore',
  cloth: 'Cloth',
  coin: 'Coin',
  paper: 'Paper',
};

export const PORT_COLOR: Record<PortKind, string> = {
  ...CARD_COLOR,
  any: '#f4ecd8',
};
