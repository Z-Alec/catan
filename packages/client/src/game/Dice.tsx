import { useEffect, useRef, useState } from 'react';
import type { DiceRoll } from '@hexlands/engine';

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

const randomFace = () => 1 + Math.floor(Math.random() * 6);

export function Dice({ roll, rollKey }: { roll: DiceRoll | null; rollKey: string }) {
  const [tumble, setTumble] = useState<[number, number] | null>(null);
  const shownKey = useRef(rollKey);

  useEffect(() => {
    if (!roll || shownKey.current === rollKey) return;
    shownKey.current = rollKey;
    const started = Date.now();
    setTumble([randomFace(), randomFace()]);
    const id = window.setInterval(() => {
      if (Date.now() - started >= ROLL_MS) {
        window.clearInterval(id);
        setTumble(null);
      } else {
        setTumble([randomFace(), randomFace()]);
      }
    }, FRAME_MS);
    return () => window.clearInterval(id);
  }, [rollKey]);

  if (!roll) return null;
  const [red, yellow] = tumble ?? [roll.red, roll.yellow];
  return (
    <div className={`dice${tumble ? ' rolling' : ''}`} aria-label={`Rolled ${roll.red + roll.yellow}`}>
      <Die value={red} tone="red" />
      <Die value={yellow} tone="yellow" />
      {!tumble && <span className="dice-total">{roll.red + roll.yellow}</span>}
    </div>
  );
}
