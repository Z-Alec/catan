import type { Resource, Terrain } from '@hexlands/engine';
import { PlacedGlyph } from '../../ui/CardIcon';
import { TERRAIN_FILL } from '../../ui/palette';

const TERRAIN_CARD: Record<Terrain, Resource | null> = {
  hills: 'brick',
  forest: 'lumber',
  pasture: 'wool',
  fields: 'grain',
  mountains: 'ore',
  desert: null,
};

const GLYPH_SIZE = 44;
const SPOT_RADIUS = 62;

type Spot = readonly [x: number, y: number, scale: number];

const ring = (angleDeg: number, scale = 1): Spot => {
  const a = (angleDeg * Math.PI) / 180;
  return [Math.cos(a) * SPOT_RADIUS, Math.sin(a) * SPOT_RADIUS, scale];
};

const SPOTS: Spot[] = [ring(-90, 1.05), ring(30, 0.95), ring(150)];

function Dune({ shade }: { shade: string }) {
  return (
    <g fill="none" stroke={shade} strokeWidth={2.2} strokeLinecap="round">
      <path d="M-20 3 Q-8 -9 5 1 T25 1" />
      <path d="M-13 11 Q-3 4 10 10" />
    </g>
  );
}

export function TerrainArt({ terrain }: { terrain: Terrain }) {
  const card = TERRAIN_CARD[terrain];
  return (
    <g pointerEvents="none">
      {SPOTS.map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s})`}>
          {card ? <PlacedGlyph card={card} size={GLYPH_SIZE} /> : <Dune shade={TERRAIN_FILL[terrain].shade} />}
        </g>
      ))}
    </g>
  );
}
