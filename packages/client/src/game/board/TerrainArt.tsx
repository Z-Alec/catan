import type { Terrain } from '@hexlands/engine';
import { TERRAIN_FILL } from '../../ui/palette';

type Spot = readonly [x: number, y: number, scale: number];

const ring = (angleDeg: number, radius: number, scale = 1): Spot => {
  const a = (angleDeg * Math.PI) / 180;
  return [Math.cos(a) * radius, Math.sin(a) * radius, scale];
};

const SPOTS: Record<Terrain, Spot[]> = {
  forest: [ring(205, 58), ring(250, 60, 1.1), ring(300, 58), ring(340, 56, 0.9), ring(160, 56, 0.9), ring(120, 60), ring(60, 60), ring(20, 56, 0.9)],
  hills: [ring(220, 55, 1.1), ring(320, 55), ring(100, 58, 0.9)],
  pasture: [ring(215, 56), ring(325, 58, 0.9), ring(95, 60)],
  fields: [ring(230, 58), ring(310, 58), ring(150, 58, 0.9), ring(30, 58, 0.9)],
  mountains: [ring(225, 52, 1.1), ring(315, 52), ring(95, 58, 0.9)],
  desert: [ring(210, 50), ring(330, 52, 0.9), ring(90, 56)],
};

function Pine({ shade, light }: { shade: string; light: string }) {
  return (
    <g>
      <rect x={-1.5} y={6} width={3} height={5} fill="#5b3a1d" />
      <path d="M0-13 L9 2 H-9Z" fill={light} stroke={shade} strokeWidth={1.2} />
      <path d="M0-7 L10 8 H-10Z" fill={light} stroke={shade} strokeWidth={1.2} />
    </g>
  );
}

function ClayMound({ shade, light }: { shade: string; light: string }) {
  return (
    <g>
      <path d="M-16 8 Q-6 -12 6 -4 Q12 -10 18 8Z" fill={light} stroke={shade} strokeWidth={1.4} />
      <path d="M-6 2h7M3 5h7M-2 -2h5" stroke={shade} strokeWidth={1.4} strokeLinecap="round" />
    </g>
  );
}

function Sheep({ shade }: { shade: string }) {
  return (
    <g>
      <path d="M-5 5v4M4 5v4" stroke="#3a3128" strokeWidth={1.6} strokeLinecap="round" />
      <ellipse cx={0} cy={0} rx={9} ry={6.5} fill="#fbf8ef" stroke={shade} strokeWidth={1.2} />
      <ellipse cx={9} cy={-2} rx={3.4} ry={3} fill="#3a3128" />
    </g>
  );
}

function Sheaf({ shade, light }: { shade: string; light: string }) {
  return (
    <g stroke={shade} strokeWidth={1.3} strokeLinecap="round">
      <path d="M0 10V-6M-4 10L-1 -4M4 10L1 -4" fill="none" />
      <ellipse cx={0} cy={-9} rx={2.6} ry={4.5} fill={light} />
      <ellipse cx={-3.5} cy={-6} rx={2.2} ry={4} fill={light} transform="rotate(-20 -3.5 -6)" />
      <ellipse cx={3.5} cy={-6} rx={2.2} ry={4} fill={light} transform="rotate(20 3.5 -6)" />
    </g>
  );
}

function Peak({ shade, light }: { shade: string; light: string }) {
  return (
    <g strokeLinejoin="round">
      <path d="M-17 10 L-3 -14 L4 -3 L8 -8 L19 10Z" fill={light} stroke={shade} strokeWidth={1.4} />
      <path d="M-7 -7 L-3 -14 L1 -7 L-2 -5Z" fill="#f7f8fb" />
    </g>
  );
}

function Dune({ shade }: { shade: string }) {
  return (
    <g fill="none" stroke={shade} strokeWidth={1.6} strokeLinecap="round">
      <path d="M-16 4 Q-6 -6 4 2 T20 2" />
      <path d="M-10 10 Q-2 4 8 9" />
    </g>
  );
}

function Glyph({ terrain }: { terrain: Terrain }) {
  const { shade, light } = TERRAIN_FILL[terrain];
  switch (terrain) {
    case 'forest':
      return <Pine shade={shade} light={light} />;
    case 'hills':
      return <ClayMound shade={shade} light={light} />;
    case 'pasture':
      return <Sheep shade={shade} />;
    case 'fields':
      return <Sheaf shade={shade} light={light} />;
    case 'mountains':
      return <Peak shade={shade} light={light} />;
    case 'desert':
      return <Dune shade={shade} />;
    default: {
      const _exhaustive: never = terrain;
      return _exhaustive;
    }
  }
}

export function TerrainArt({ terrain }: { terrain: Terrain }) {
  return (
    <g pointerEvents="none">
      {SPOTS[terrain].map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s})`}>
          <Glyph terrain={terrain} />
        </g>
      ))}
    </g>
  );
}
