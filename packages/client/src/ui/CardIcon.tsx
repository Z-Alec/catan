import type { Card } from '@hexlands/engine';

const INK = '#2b2118';

export function CardGlyph({ card }: { card: Card }) {
  switch (card) {
    case 'brick':
      return (
        <g stroke={INK} strokeWidth={1.2} fill="#e07a4f">
          <rect x={3} y={13} width={8} height={5} rx={0.8} />
          <rect x={12} y={13} width={9} height={5} rx={0.8} />
          <rect x={7} y={7} width={9} height={5} rx={0.8} />
        </g>
      );
    case 'lumber':
      return (
        <g stroke={INK} strokeWidth={1.2}>
          <rect x={3} y={9} width={16} height={7} rx={3.5} fill="#a8703c" />
          <ellipse cx={19} cy={12.5} rx={2.6} ry={3.5} fill="#e8c48a" />
          <path d="M6 12.5h8" stroke="#6e4520" />
        </g>
      );
    case 'wool':
      return (
        <g stroke={INK} strokeWidth={1.2} fill="#f6f4ec">
          <path d="M6 16.5a3.5 3.5 0 0 1 1-6.8 4.5 4.5 0 0 1 8.4-1.2 3.8 3.8 0 0 1 3.4 6.8 2.6 2.6 0 0 1-2.4 1.6H8.2a2.4 2.4 0 0 1-2.2-.4z" />
          <path d="M9 17v3M15 17v3" />
        </g>
      );
    case 'grain':
      return (
        <g stroke={INK} strokeWidth={1.2}>
          <path d="M12 21V6" fill="none" />
          <g fill="#f4cd4b">
            <ellipse cx={9.6} cy={9} rx={2} ry={3} transform="rotate(-30 9.6 9)" />
            <ellipse cx={14.4} cy={9} rx={2} ry={3} transform="rotate(30 14.4 9)" />
            <ellipse cx={9.6} cy={14} rx={2} ry={3} transform="rotate(-30 9.6 14)" />
            <ellipse cx={14.4} cy={14} rx={2} ry={3} transform="rotate(30 14.4 14)" />
            <ellipse cx={12} cy={4.6} rx={1.8} ry={2.6} />
          </g>
        </g>
      );
    case 'ore':
      return (
        <g stroke={INK} strokeWidth={1.2} strokeLinejoin="round">
          <path d="M4 17l3-8 6-3 6 4 1 7-6 3z" fill="#a3acba" />
          <path d="M7 9l5 4 7-3M12 13l2 7" fill="none" />
        </g>
      );
    case 'cloth':
      return (
        <g stroke={INK} strokeWidth={1.2} fill="#d996c9">
          <path d="M4 7c3-2 5 2 8 0s5-2 8 0v10c-3-2-5 2-8 0s-5-2-8 0z" />
        </g>
      );
    case 'coin':
      return (
        <g stroke={INK} strokeWidth={1.2}>
          <circle cx={12} cy={12} r={7.5} fill="#f0c246" />
          <circle cx={12} cy={12} r={4.5} fill="none" />
        </g>
      );
    case 'paper':
      return (
        <g stroke={INK} strokeWidth={1.2}>
          <path d="M6 4h9l3 3v13H6z" fill="#f7f0dc" />
          <path d="M8.5 9h7M8.5 12h7M8.5 15h5" fill="none" />
        </g>
      );
    default: {
      const _exhaustive: never = card;
      return _exhaustive;
    }
  }
}

export function CardIcon({ card, size = 18 }: { card: Card; size?: number }) {
  return (
    <svg className="card-icon" width={size} height={size} viewBox="0 0 24 24" aria-label={card}>
      <CardGlyph card={card} />
    </svg>
  );
}
