import { useEffect, useRef, type ReactNode } from 'react';
import type { PublicPlayer } from '@hexlands/engine';
import { PLAYER_HEX } from '../ui/palette';
import { useNow } from '../ui/hooks';
import { play } from '../ui/sound';

export interface PlayerPanelProps {
  player: PublicPlayer;
  active: boolean;
  isYou: boolean;
  connected: boolean;
  longestRoad: boolean;
  largestArmy: boolean;
  extra?: ReactNode;
}

const URGENT_SECONDS = 10;

export function Countdown({ deadline, tick = false }: { deadline: number; tick?: boolean }) {
  const now = useNow(250);
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const urgent = left <= URGENT_SECONDS;
  const lastTick = useRef(left);
  useEffect(() => {
    if (tick && urgent && left > 0 && left !== lastTick.current) play('tick');
    lastTick.current = left;
  }, [left, tick, urgent]);
  return (
    <span className={`countdown${urgent ? ' urgent' : ''}`} aria-label="Turn time left">
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
    </span>
  );
}

function Stat({ label, value, icon }: { label: string; value: number | string; icon: ReactNode }) {
  return (
    <span className="stat" title={label}>
      {icon}
      <b>{value}</b>
    </span>
  );
}

const CardsIcon = () => (
  <svg width={14} height={14} viewBox="0 0 14 14">
    <rect x={1.5} y={2.5} width={7} height={10} rx={1.3} fill="#e9dfc6" stroke="#2b2118" />
    <rect x={5} y={1} width={7} height={10} rx={1.3} fill="#f8f2e2" stroke="#2b2118" />
  </svg>
);
const DevIcon = () => (
  <svg width={14} height={14} viewBox="0 0 14 14">
    <rect x={3} y={1} width={8} height={12} rx={1.3} fill="#6a4fb3" stroke="#2b2118" />
    <path d="M7 4l1 2 2 .3-1.5 1.4.4 2.1L7 8.8l-1.9 1 .4-2.1L4 6.3 6 6z" fill="#f5d36b" />
  </svg>
);
const KnightIcon = () => (
  <svg width={14} height={14} viewBox="0 0 14 14">
    <path d="M7 1l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V3z" fill="#b8c0cc" stroke="#2b2118" />
    <path d="M7 3.5v7" stroke="#2b2118" />
  </svg>
);

export function PlayerPanel({
  player,
  active,
  isYou,
  connected,
  longestRoad,
  largestArmy,
  extra,
}: PlayerPanelProps) {
  const vp = player.vp ?? player.publicVp;
  return (
    <article
      className={`player-panel${active ? ' active' : ''}${connected ? '' : ' offline'}`}
      style={{ '--player': PLAYER_HEX[player.color] }}
    >
      <header>
        <span className="swatch" />
        <span className="name">
          {player.name}
          {isYou && <em> (you)</em>}
        </span>
        {!connected && <span className="offline-dot" title="Disconnected" aria-label="Disconnected" />}
        {active && <span className="thinking" aria-label="Taking their turn" />}
        <span className="vp" title="Victory points">
          {vp}
        </span>
      </header>
      <div className="stats">
        <Stat label="Resource cards" value={player.cardCount} icon={<CardsIcon />} />
        <Stat label="Development cards" value={player.devCardCount} icon={<DevIcon />} />
        <Stat label="Knights played" value={player.knightsPlayed} icon={<KnightIcon />} />
        <span className="stat" title="Longest road length">
          <svg width={14} height={14} viewBox="0 0 14 14">
            <path d="M2 12L12 2" stroke="#2b2118" strokeWidth={4} strokeLinecap="round" />
            <path d="M2 12L12 2" stroke={PLAYER_HEX[player.color]} strokeWidth={2} strokeLinecap="round" />
          </svg>
          <b>{player.longestRoadLength}</b>
        </span>
      </div>
      {(longestRoad || largestArmy) && (
        <div className="badges">
          {longestRoad && <span className="badge">Longest Road +2</span>}
          {largestArmy && <span className="badge">Largest Army +2</span>}
        </div>
      )}
      {extra}
    </article>
  );
}
