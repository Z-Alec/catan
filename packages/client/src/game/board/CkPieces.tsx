import type { ImprovementTrack, KnightLevel, Point } from '@hexlands/engine';
import { TRACK_COLOR } from '../ck/progressCards';
import { PIECE_SCALE } from './Pieces';

const OUTLINE = '#1f1a14';
const STONE = '#b9ad94';
const STONE_DARK = '#6f6450';

export function Wall({ at }: { at: Point }) {
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${PIECE_SCALE})`} className="piece wall">
      <circle r={23} fill="none" stroke={STONE_DARK} strokeWidth={7} />
      <circle r={23} fill="none" stroke={STONE} strokeWidth={4} strokeDasharray="6 3" />
    </g>
  );
}

export function Metropolis({ at, fill, track, ghost = false }: { at: Point; fill: string; track: ImprovementTrack | null; ghost?: boolean }) {
  const cap = track ? TRACK_COLOR[track] : '#f2b33d';
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${PIECE_SCALE})`} opacity={ghost ? 0.7 : 1} className="piece metropolis">
      <path d="M-17 11V-4L-9-13L-1-4V-1H17V11Z" fill={fill} stroke={OUTLINE} strokeWidth={2.4} strokeLinejoin="round" />
      <rect x={5} y={-22} width={9} height={22} fill={fill} stroke={OUTLINE} strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M3 -22h13l-2 -5h-9z" fill={cap} stroke={OUTLINE} strokeWidth={1.8} strokeLinejoin="round" />
      <rect x={8} y={-17} width={3} height={5} fill={OUTLINE} opacity={0.55} />
      <rect x={-12} y={1} width={5} height={6} fill={OUTLINE} opacity={0.55} />
      <path d="M14 -27l6 -3v6z" fill={cap} stroke={OUTLINE} strokeWidth={1.4} strokeLinejoin="round" />
    </g>
  );
}

const LEVEL_MARKS: Record<KnightLevel, number[]> = { 1: [0], 2: [-4.5, 4.5], 3: [-7, 0, 7] };

export function Knight({ at, fill, level, active, ghost = false }: { at: Point; fill: string; level: KnightLevel; active: boolean; ghost?: boolean }) {
  const face = active ? fill : '#1d2730';
  const mark = active ? '#fff8e8' : fill;
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${PIECE_SCALE})`} opacity={ghost ? 0.7 : 1} className={`piece knight${active ? ' active' : ''}`}>
      <path d="M0-15L12-10V-1C12 7 7 12 0 16C-7 12-12 7-12-1V-10Z" fill={face} stroke={active ? OUTLINE : fill} strokeWidth={2.4} strokeLinejoin="round" />
      {!active && <path d="M0-15L12-10V-1C12 7 7 12 0 16C-7 12-12 7-12-1V-10Z" fill="none" stroke={OUTLINE} strokeWidth={0.8} strokeDasharray="3 2" />}
      <path d="M-5-10C-5-13-2-15 0-15S5-13 5-10V-7H-5Z" fill={mark} opacity={0.9} />
      {LEVEL_MARKS[level].map((x) => (
        <rect key={x} x={x - 1.6} y={-1} width={3.2} height={9} rx={1.2} fill={mark} />
      ))}
    </g>
  );
}

export function Merchant({ at, fill }: { at: Point; fill: string }) {
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${PIECE_SCALE})`} pointerEvents="none" className="piece merchant">
      <ellipse cx={0} cy={14} rx={15} ry={4} fill="rgba(0,0,0,0.3)" />
      <path d="M-16 12L0 -14L16 12Z" fill="#f1e4c6" stroke={OUTLINE} strokeWidth={2} strokeLinejoin="round" />
      <path d="M-16 12L-8 12L0 -14Z" fill={fill} stroke={OUTLINE} strokeWidth={1.4} strokeLinejoin="round" />
      <path d="M0 12L8 12L0 -14Z" fill={fill} stroke={OUTLINE} strokeWidth={1.4} strokeLinejoin="round" />
      <path d="M-4 12V4A4 4 0 0 1 4 4V12Z" fill="#3b2b18" />
      <circle cx={0} cy={-15} r={3} fill="#f0c246" stroke={OUTLINE} strokeWidth={1.2} />
    </g>
  );
}

export function PickRing({ at, selected }: { at: Point; selected: boolean }) {
  return (
    <g transform={`translate(${at.x} ${at.y})`} className={`pick-ring${selected ? ' selected' : ''}`}>
      <circle r={36} fill="none" stroke={selected ? '#f2b33d' : '#ffffff'} strokeWidth={6} />
      <circle r={36} fill="none" stroke={OUTLINE} strokeWidth={1.5} strokeDasharray="5 4" />
    </g>
  );
}
