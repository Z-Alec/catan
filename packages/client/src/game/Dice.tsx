import { useEffect, useRef, useState } from 'react';
import type { DiceRoll, EventDieFace } from '@hexlands/engine';
import { TRACK_COLOR, TRACK_LABEL } from './ck/progressCards';

const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[12, 12]],
  2: [[7, 7], [17, 17]],
  3: [[7, 7], [12, 12], [17, 17]],
  4: [[7, 7], [17, 7], [7, 17], [17, 17]],
  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
  6: [[7, 6], [17, 6], [7, 12], [17, 12], [7, 18], [17, 18]],
};

const ROLL_MS = 650;
const FRAME_MS = 70;
const EVENT_FACES: readonly EventDieFace[] = ['barbarian', 'barbarian', 'barbarian', 'trade', 'politics', 'science'];

function Die({ value, tone }: { value: number; tone: 'red' | 'yellow' }) {
  return (
    <svg className={`die die-${tone}`} width={44} height={44} viewBox="0 0 24 24">
      <rect x={1} y={1} width={22} height={22} rx={5} />
      {(PIP_LAYOUT[value] ?? []).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={2.1} />
      ))}
    </svg>
  );
}

export function ShipGlyph({ fill = '#f4ecd8' }: { fill?: string }) {
  return (
    <g fill={fill} stroke="#1f1a14" strokeWidth={1} strokeLinejoin="round">
      <path d="M4 15h16l-2.5 4H6.5z" />
      <path d="M12 4v10" strokeWidth={1.6} />
      <path d="M12 5l6 7h-6z" />
      <path d="M11.5 6l-5 6h5z" opacity={0.8} />
    </g>
  );
}

function GateGlyph() {
  return (
    <g fill="#f8f3e6" stroke="#1f1a14" strokeWidth={1} strokeLinejoin="round">
      <path d="M4 20V9l3-3h10l3 3v11h-5v-6a3 3 0 0 0-6 0v6z" />
      <path d="M8 9h8" strokeWidth={1.2} />
    </g>
  );
}

export function EventDie({ face }: { face: EventDieFace }) {
  const label = face === 'barbarian' ? 'Barbarian ship' : `${TRACK_LABEL[face]} gate`;
  return (
    <svg className="die die-event" width={44} height={44} viewBox="0 0 24 24" aria-label={label}>
      <title>{label}</title>
      <rect x={1} y={1} width={22} height={22} rx={5} fill={face === 'barbarian' ? '#2b2f36' : TRACK_COLOR[face]} stroke="#1f1a14" strokeWidth={1.2} />
      {face === 'barbarian' ? <ShipGlyph /> : <GateGlyph />}
    </svg>
  );
}

const randomFace = () => 1 + Math.floor(Math.random() * 6);
const randomEvent = () => EVENT_FACES[Math.floor(Math.random() * EVENT_FACES.length)]!;

export function Dice({ roll, rollKey }: { roll: DiceRoll | null; rollKey: string }) {
  const [tumble, setTumble] = useState<DiceRoll | null>(null);
  const shownKey = useRef(rollKey);

  useEffect(() => {
    if (!roll || shownKey.current === rollKey) return;
    shownKey.current = rollKey;
    const started = Date.now();
    const spin = (): DiceRoll => ({ red: randomFace(), yellow: randomFace(), event: roll.event ? randomEvent() : null });
    setTumble(spin());
    const id = window.setInterval(() => {
      if (Date.now() - started >= ROLL_MS) {
        window.clearInterval(id);
        setTumble(null);
      } else {
        setTumble(spin());
      }
    }, FRAME_MS);
    return () => window.clearInterval(id);
  }, [rollKey]);

  if (!roll) return null;
  const shown = tumble ?? roll;
  return (
    <div className={`dice${tumble ? ' rolling' : ''}`} aria-label={`Rolled ${roll.red + roll.yellow}`}>
      <Die value={shown.red} tone="red" />
      <Die value={shown.yellow} tone="yellow" />
      {shown.event && <EventDie face={shown.event} />}
      {!tumble && <span className="dice-total">{roll.red + roll.yellow}</span>}
    </div>
  );
}
