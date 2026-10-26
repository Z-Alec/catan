import type { Point, PortKind } from '@hexlands/engine';
import { PlacedGlyph } from '../../ui/CardIcon';
import { PORT_COLOR } from '../../ui/palette';
import { pips } from '../rules';

const OUTLINE = '#1f1a14';
export const PIECE_SCALE = 1.7;
const ROBBER_SCALE = 2;

export function Settlement({ at, fill, ghost = false }: { at: Point; fill: string; ghost?: boolean }) {
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${PIECE_SCALE})`} opacity={ghost ? 0.7 : 1} className="piece">
      <path d="M-11 8V-3L0-13L11-3V8Z" fill={fill} stroke={OUTLINE} strokeWidth={2.4} strokeLinejoin="round" />
      <path d="M-11-3L0-13L11-3" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={1.4} />
    </g>
  );
}

export function City({ at, fill, ghost = false }: { at: Point; fill: string; ghost?: boolean }) {
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${PIECE_SCALE})`} opacity={ghost ? 0.7 : 1} className="piece">
      <path
        d="M-17 11V-4L-9-13L-1-4V-1H17V11Z"
        fill={fill}
        stroke={OUTLINE}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <rect x={4} y={3} width={5} height={5} fill={OUTLINE} opacity={0.55} />
      <rect x={-12} y={1} width={5} height={6} fill={OUTLINE} opacity={0.55} />
    </g>
  );
}

export function Road({ from, to, fill, ghost = false }: { from: Point; to: Point; fill: string; ghost?: boolean }) {
  const inset = 0.17;
  const ax = from.x + (to.x - from.x) * inset;
  const ay = from.y + (to.y - from.y) * inset;
  const bx = to.x + (from.x - to.x) * inset;
  const by = to.y + (from.y - to.y) * inset;
  return (
    <g opacity={ghost ? 0.7 : 1} className="piece">
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke={OUTLINE} strokeWidth={17} strokeLinecap="round" />
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke={fill} strokeWidth={11} strokeLinecap="round" />
    </g>
  );
}

export function Robber({ at }: { at: Point }) {
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${ROBBER_SCALE})`} pointerEvents="none" className="robber">
      <ellipse cx={0} cy={16} rx={13} ry={4} fill="rgba(0,0,0,0.3)" />
      <path d="M-11 16C-11 4-7-2 0-2S11 4 11 16Z" fill="#3b3540" stroke={OUTLINE} strokeWidth={2} />
      <circle cx={0} cy={-10} r={8} fill="#3b3540" stroke={OUTLINE} strokeWidth={2} />
      <circle cx={-2.5} cy={-12} r={2.2} fill="rgba(255,255,255,0.35)" />
    </g>
  );
}

export function NumberToken({ at, value, hot }: { at: Point; value: number; hot: boolean }) {
  const count = pips(value);
  const red = value === 6 || value === 8;
  const ink = red ? '#c0322b' : '#2b2118';
  const dotGap = 6.4;
  return (
    <g transform={`translate(${at.x} ${at.y})`} pointerEvents="none">
      {hot && <circle r={38} fill="none" stroke="#fff6c8" strokeWidth={6} className="token-hot" />}
      <circle r={31} fill="#f6efdc" stroke="#7a6a4c" strokeWidth={2} />
      <circle r={27} fill="none" stroke="#e3d6b6" strokeWidth={1.2} />
      <text y={8} textAnchor="middle" fontSize={red ? 31 : 28} fontWeight={800} fill={ink} className="token-number">
        {value}
      </text>
      {Array.from({ length: count }, (_, i) => (
        <circle key={i} cx={(i - (count - 1) / 2) * dotGap} cy={19} r={2.5} fill={ink} />
      ))}
    </g>
  );
}

export function PortMarker({
  at,
  anchors,
  kind,
}: {
  at: Point;
  anchors: [Point, Point];
  kind: PortKind;
}) {
  return (
    <g pointerEvents="none">
      {anchors.map((a, i) => (
        <g key={i}>
          <line x1={a.x} y1={a.y} x2={at.x} y2={at.y} stroke="#4a331a" strokeWidth={10} strokeLinecap="round" />
          <line x1={a.x} y1={a.y} x2={at.x} y2={at.y} stroke="#b48553" strokeWidth={6} strokeLinecap="round" strokeDasharray="7 3" />
        </g>
      ))}
      <g transform={`translate(${at.x} ${at.y})`}>
        <circle r={34} fill="#fbf4e2" stroke="#4a331a" strokeWidth={3.5} />
        {kind === 'any' ? (
          <text y={9} textAnchor="middle" fontSize={25} fontWeight={900} fill="#3b2b18">
            3:1
          </text>
        ) : (
          <>
            <circle r={28.5} fill={PORT_COLOR[kind]} opacity={0.35} />
            <g transform="translate(0 -8)">
              <PlacedGlyph card={kind} size={34} />
            </g>
            <text y={25} textAnchor="middle" fontSize={15} fontWeight={900} fill="#3b2b18">
              2:1
            </text>
          </>
        )}
      </g>
    </g>
  );
}
