import type { EdgeId, GameView, PlayerId, TileId, VertexId } from './types.js';

export interface PlacementHints {
  settlements: VertexId[];
  cities: VertexId[];
  roads: EdgeId[];
  robberTiles: TileId[];
  walls: VertexId[];
  knights: VertexId[];
}

export function placementHints(_view: GameView, _player: PlayerId): PlacementHints {
  throw new Error('not implemented');
}
