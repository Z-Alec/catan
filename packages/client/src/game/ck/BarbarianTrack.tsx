import type { GameView } from '@hexlands/engine';
import { ShipGlyph } from '../Dice';
import { citiesOnBoard, defenseOnBoard } from './boardQueries';

export const BARBARIAN_STEPS = 7;

export function BarbarianTrack({ view }: { view: GameView }) {
  const ck = view.ck;
  if (!ck) return null;
  const strength = citiesOnBoard(view);
  const defense = defenseOnBoard(view);
  const holding = defense >= strength;
  const position = Math.min(ck.barbarianPosition, BARBARIAN_STEPS);
  const stepsLeft = BARBARIAN_STEPS - position;
  return (
    <section className="barbarians" aria-label="Barbarian track">
      <div className="barbarian-steps" title={`The ship lands in ${stepsLeft} more ship roll${stepsLeft === 1 ? '' : 's'}`}>
        {Array.from({ length: BARBARIAN_STEPS }, (_, i) => (
          <span key={i} className={`barbarian-step${i === BARBARIAN_STEPS - 1 ? ' shore' : ''}${i < position ? ' passed' : ''}`}>
            {i === position && (
              <svg width={22} height={22} viewBox="0 0 24 24" className="barbarian-ship" aria-label="Barbarian ship">
                <ShipGlyph fill="#f4ecd8" />
              </svg>
            )}
          </span>
        ))}
      </div>
      <div className={`barbarian-odds${holding ? ' holding' : ' exposed'}`}>
        <span title="Barbarian strength: cities and metropolises on the board">
          Barbarians <b>{strength}</b>
        </span>
        <span className="vs">vs</span>
        <span title="Defense: ranks of every active knight">
          Knights <b>{defense}</b>
        </span>
        {ck.barbarianAttacks > 0 && (
          <span className="muted" title="Attacks so far">
            · {ck.barbarianAttacks} {ck.barbarianAttacks === 1 ? 'raid' : 'raids'}
          </span>
        )}
      </div>
    </section>
  );
}
