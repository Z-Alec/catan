import { useEffect, useRef, type ReactNode } from 'react';
import { TRACKS, type PublicCkPlayer, type PublicPlayer } from '@hexlands/engine';
import { PLAYER_HEX } from '../ui/palette';
import { useNow } from '../ui/hooks';
import { play } from '../ui/sound';
import { activeKnightStrength } from './ck/boardQueries';
import { TRACK_COLOR, TRACK_LABEL } from './ck/progressCards';

export interface PlayerPanelProps {
  player: PublicPlayer;
  active: boolean;
  isYou: boolean;
  connected: boolean;
  longestRoad: boolean;
  largestArmy: boolean;
  metropolises: readonly ('trade' | 'politics' | 'science')[];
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
const ProgressIcon = () => (
  <svg width={14} height={14} viewBox="0 0 14 14">
    <rect x={3} y={1} width={8} height={12} rx={1.3} fill="#4caf64" stroke="#2b2118" />
    <path d="M5 5h4M5 7.5h4M5 10h2.5" stroke="#f8f2e2" strokeWidth={1.1} />
  </svg>
);
const KnightIcon = ({ fill = '#b8c0cc' }: { fill?: string }) => (
  <svg width={14} height={14} viewBox="0 0 14 14">
    <path d="M7 1l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V3z" fill={fill} stroke="#2b2118" />
    <path d="M7 3.5v7" stroke="#2b2118" />
  </svg>
);
const WallIcon = () => (
  <svg width={14} height={14} viewBox="0 0 14 14">
    <circle cx={7} cy={7} r={5} fill="none" stroke="#b9ad94" strokeWidth={2.4} strokeDasharray="3 1.5" />
  </svg>
);

function Tracks({ ck }: { ck: PublicCkPlayer }) {
  return (
    <div className="mini-tracks" aria-label="City improvements">
      {TRACKS.map((t) => (
        <span key={t} className="mini-track" title={`${TRACK_LABEL[t]} level ${ck.improvements[t]}`} style={{ '--track': TRACK_COLOR[t] }}>
          <span className="mini-track-pips">
            {Array.from({ length: 5 }, (_, i) => (
              <i key={i} className={i < ck.improvements[t] ? 'on' : ''} />
            ))}
          </span>
        </span>
      ))}
    </div>
  );
}

export function PlayerPanel({ player, active, isYou, connected, longestRoad, largestArmy, metropolises, extra }: PlayerPanelProps) {
  const vp = player.vp ?? player.publicVp;
  const ck = player.ck;
  return (
    <article className={`player-panel${active ? ' active' : ''}${connected ? '' : ' offline'}`} style={{ '--player': PLAYER_HEX[player.color] }}>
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
        {ck ? (
          <>
            <Stat label="Progress cards" value={ck.progressCardCount} icon={<ProgressIcon />} />
            <Stat label="Active knight strength" value={activeKnightStrength(player)} icon={<KnightIcon fill={PLAYER_HEX[player.color]} />} />
            <Stat label="City walls" value={ck.walls.length} icon={<WallIcon />} />
          </>
        ) : (
          <>
            <Stat label="Development cards" value={player.devCardCount} icon={<DevIcon />} />
            <Stat label="Knights played" value={player.knightsPlayed} icon={<KnightIcon />} />
          </>
        )}
        <span className="stat" title="Longest road length">
          <svg width={14} height={14} viewBox="0 0 14 14">
            <path d="M2 12L12 2" stroke="#2b2118" strokeWidth={4} strokeLinecap="round" />
            <path d="M2 12L12 2" stroke={PLAYER_HEX[player.color]} strokeWidth={2} strokeLinecap="round" />
          </svg>
          <b>{player.longestRoadLength}</b>
        </span>
      </div>
      {ck && <Tracks ck={ck} />}
      {(longestRoad || largestArmy || metropolises.length > 0 || (ck && (ck.defenderPoints > 0 || ck.vpCards.length > 0))) && (
        <div className="badges">
          {longestRoad && <span className="badge">Longest Road +2</span>}
          {largestArmy && <span className="badge">Largest Army +2</span>}
          {metropolises.map((t) => (
            <span key={t} className="badge track" style={{ '--track': TRACK_COLOR[t] }}>
              {TRACK_LABEL[t]} metropolis +2
            </span>
          ))}
          {ck && ck.defenderPoints > 0 && <span className="badge">Defender +{ck.defenderPoints}</span>}
          {ck && ck.vpCards.length > 0 && <span className="badge">Progress VP +{ck.vpCards.length}</span>}
        </div>
      )}
      {extra}
    </article>
  );
}
