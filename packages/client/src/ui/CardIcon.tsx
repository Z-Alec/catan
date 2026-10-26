import type { Card } from '@hexlands/engine';

const INK = '#2b2118';
const LINE = 1.2;
const GLYPH_BOX = 24;

type Puff = readonly [cx: number, cy: number, r: number];

const FLEECE: Puff[] = [
  [7, 10.5, 3.3],
  [11, 8.6, 3.5],
  [15, 10, 3.2],
  [7.6, 14, 3.1],
  [11.6, 14.4, 3.3],
  [15.4, 13.6, 2.9],
];

function Brick() {
  return (
    <g stroke={INK} strokeWidth={LINE} strokeLinejoin="round">
      <rect x={2.5} y={13.5} width={9} height={6} rx={1} fill="#d8653a" />
      <rect x={12.5} y={13.5} width={9} height={6} rx={1} fill="#d8653a" />
      <rect x={7.5} y={6.5} width={9} height={6} rx={1} fill="#ea8a5c" />
      <path d="M4.3 15.4h5.4M14.3 15.4h5.4M9.3 8.4h5.4" stroke="#f7c09f" strokeWidth={1} strokeLinecap="round" />
    </g>
  );
}

function Pine() {
  const crown = 'M12 2.5L18 10H15.2L19.8 16.8H4.2L8.8 10H6Z';
  return (
    <g strokeLinejoin="round">
      <rect x={10.5} y={16.2} width={3} height={5.3} fill="#7a4a24" stroke={INK} strokeWidth={LINE} />
      <path d={crown} fill="#5daa52" />
      <path d="M12 2.5L18 10H15.2L19.8 16.8H12Z" fill="#3f8a3c" />
      <path d={crown} fill="none" stroke={INK} strokeWidth={LINE} />
    </g>
  );
}

function Sheep() {
  return (
    <g>
      <path d="M7.4 16v4.4M10.4 16.6v4.2M13.8 16.6v4.2M16.4 15.8v4.4" stroke={INK} strokeWidth={1.7} strokeLinecap="round" />
      {FLEECE.map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={INK} stroke={INK} strokeWidth={LINE * 2} />
      ))}
      {FLEECE.map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="#fbf8ef" />
      ))}
      <ellipse cx={17.6} cy={6.9} rx={1.8} ry={1} fill="#3a3128" stroke={INK} strokeWidth={0.8} transform="rotate(-28 17.6 6.9)" />
      <ellipse cx={19.3} cy={9.6} rx={2.9} ry={3.5} fill="#3a3128" stroke={INK} strokeWidth={LINE} />
      <circle cx={20.3} cy={8.9} r={0.7} fill="#fbf8ef" />
    </g>
  );
}

const KERNELS: Array<readonly [x: number, y: number, tilt: number]> = [
  [9.5, 8.6, -32],
  [14.5, 8.6, 32],
  [9.5, 12.6, -32],
  [14.5, 12.6, 32],
  [9.5, 16.6, -32],
  [14.5, 16.6, 32],
];

function Wheat() {
  return (
    <g stroke={INK} strokeWidth={1.1}>
      <path d="M12 21.5V6" fill="none" strokeLinecap="round" />
      <g fill="#f7d45c">
        {KERNELS.map(([x, y, tilt]) => (
          <ellipse key={`${x}-${y}`} cx={x} cy={y} rx={2.1} ry={3.1} transform={`rotate(${tilt} ${x} ${y})`} />
        ))}
        <ellipse cx={12} cy={4.6} rx={1.9} ry={2.8} />
      </g>
    </g>
  );
}

function Ore() {
  const outline = 'M3.5 19L6 11.2L11 6.4L16.8 8L20.6 13.4L20 19Z';
  return (
    <g strokeLinejoin="round">
      <path d={outline} fill="#bcc4d0" />
      <path d="M12.6 12.2L20.6 13.4L20 19H14.2Z" fill="#8a94a6" />
      <path d="M11 6.4L16.8 8L12.6 12.2Z" fill="#e6ebf2" />
      <path d="M11 6.4L12.6 12.2L6 11.2M12.6 12.2L14.2 19" fill="none" stroke={INK} strokeWidth={0.9} />
      <path d={outline} fill="none" stroke={INK} strokeWidth={LINE} />
    </g>
  );
}

function Cloth() {
  return (
    <g stroke={INK} strokeWidth={LINE} strokeLinejoin="round">
      <path d="M3 7c3-2.2 6 1.8 9 0s6-2.2 9 0v10.5c-3-2.2-6 1.8-9 0s-6-2.2-9 0z" fill="#d98cc6" />
      <path d="M3 12.2c3-2.2 6 1.8 9 0s6-2.2 9 0" fill="none" stroke="#9c4f8d" strokeWidth={1} />
    </g>
  );
}

function Coin() {
  return (
    <g stroke={INK} strokeWidth={LINE}>
      <circle cx={12} cy={12} r={8.2} fill="#f0c246" />
      <circle cx={12} cy={12} r={5.2} fill="none" stroke="#a87a17" strokeWidth={1} />
      <path d="M12 8.6l1.2 2.2 2.2 1.2-2.2 1.2-1.2 2.2-1.2-2.2-2.2-1.2 2.2-1.2z" fill="#fff1b8" stroke="none" />
    </g>
  );
}

function Paper() {
  return (
    <g stroke={INK} strokeWidth={LINE} strokeLinejoin="round">
      <path d="M5.5 3.5h9l3.5 3.5v13.5H5.5z" fill="#f7f0dc" />
      <path d="M14.5 3.5V7H18" fill="#e2d6b5" />
      <path d="M8 10.5h7.5M8 13.5h7.5M8 16.5h5" fill="none" strokeLinecap="round" />
    </g>
  );
}

export function CardGlyph({ card }: { card: Card }) {
  switch (card) {
    case 'brick':
      return <Brick />;
    case 'lumber':
      return <Pine />;
    case 'wool':
      return <Sheep />;
    case 'grain':
      return <Wheat />;
    case 'ore':
      return <Ore />;
    case 'cloth':
      return <Cloth />;
    case 'coin':
      return <Coin />;
    case 'paper':
      return <Paper />;
    default: {
      const _exhaustive: never = card;
      return _exhaustive;
    }
  }
}

export function PlacedGlyph({ card, size }: { card: Card; size: number }) {
  const s = size / GLYPH_BOX;
  return (
    <g transform={`scale(${s}) translate(${-GLYPH_BOX / 2} ${-GLYPH_BOX / 2})`}>
      <CardGlyph card={card} />
    </g>
  );
}

export function CardIcon({ card, size = 18 }: { card: Card; size?: number }) {
  return (
    <svg className="card-icon" width={size} height={size} viewBox={`0 0 ${GLYPH_BOX} ${GLYPH_BOX}`} aria-label={card}>
      <CardGlyph card={card} />
    </svg>
  );
}
