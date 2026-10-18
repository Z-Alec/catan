import { hexCenter, hexCorner, type Terrain } from '@hexlands/engine';
import { TerrainArt } from '../game/board/TerrainArt';
import { TERRAIN_FILL } from '../ui/palette';

const S = 100;
const ISLAND: { q: number; r: number; terrain: Terrain }[] = [
  { q: 0, r: 0, terrain: 'fields' },
  { q: 1, r: 0, terrain: 'forest' },
  { q: 1, r: -1, terrain: 'mountains' },
  { q: 0, r: -1, terrain: 'pasture' },
  { q: -1, r: 0, terrain: 'hills' },
  { q: -1, r: 1, terrain: 'forest' },
  { q: 0, r: 1, terrain: 'pasture' },
  { q: 2, r: -1, terrain: 'fields' },
  { q: -2, r: 1, terrain: 'desert' },
  { q: 1, r: 1, terrain: 'mountains' },
];

function points(cx: number, cy: number, size: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const c = hexCorner({ x: 0, y: 0 }, i);
    return `${cx + c.x * S * size},${cy + c.y * S * size}`;
  }).join(' ');
}

export function HeroArt() {
  return (
    <svg className="hero-art" viewBox="-420 -300 840 600" aria-hidden>
      {ISLAND.map((t) => {
        const c = hexCenter(t);
        return <polygon key={`r${t.q},${t.r}`} points={points(c.x * S, c.y * S, 1.2)} fill="#e7d3a1" />;
      })}
      {ISLAND.map((t) => {
        const c = hexCenter(t);
        const x = c.x * S;
        const y = c.y * S;
        return (
          <g key={`${t.q},${t.r}`}>
            <polygon points={points(x, y, 1)} fill={TERRAIN_FILL[t.terrain].base} stroke="#f1e2bb" strokeWidth={5} />
            <g transform={`translate(${x} ${y})`}>
              <TerrainArt terrain={t.terrain} />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
