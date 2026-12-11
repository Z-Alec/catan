import {
  COSTS,
  PIECE_LIMITS,
  TRACK_COMMODITY,
  TRACKS,
  trackOf,
  type GameView,
  type ImprovementTrack,
  type PlacementHints,
  type PlayableProgressCard,
  type PublicCkPlayer,
  type PublicPlayer,
} from '@hexlands/engine';
import { CardIcon } from '../../ui/CardIcon';
import { Cost } from '../ActionBar';
import { canBuildNow, isMyTurn } from '../rules';
import {
  ABILITY_LEVEL,
  MAX_IMPROVEMENT,
  METROPOLIS_LEVEL,
  PRE_ROLL_CARDS,
  PROGRESS_BLURB,
  PROGRESS_LABEL,
  TRACK_ABILITY,
  TRACK_COLOR,
  TRACK_LABEL,
  VP_CARD_BLURB,
} from './progressCards';

function TrackRow({
  track,
  level,
  canBuy,
  cost,
  holdsMetropolis,
  craneDiscount,
  onBuy,
}: {
  track: ImprovementTrack;
  level: number;
  canBuy: boolean;
  cost: number | null;
  holdsMetropolis: boolean;
  craneDiscount: boolean;
  onBuy: () => void;
}) {
  const ability = TRACK_ABILITY[track];
  const commodity = TRACK_COMMODITY[track];
  const unlocked = level >= ABILITY_LEVEL;
  return (
    <div className={`track-row${holdsMetropolis ? ' metropolis' : ''}`} style={{ '--track': TRACK_COLOR[track] }}>
      <div className="track-head">
        <span className="track-name">
          <CardIcon card={commodity} size={16} />
          {TRACK_LABEL[track]}
        </span>
        <span className={`track-ability${unlocked ? ' on' : ''}`} title={ability.blurb}>
          {ability.name}
        </span>
        {holdsMetropolis && (
          <span className="track-metropolis" title={`You hold the ${TRACK_LABEL[track]} metropolis`}>
            Metropolis
          </span>
        )}
      </div>
      <div className="track-steps">
        {Array.from({ length: MAX_IMPROVEMENT }, (_, i) => {
          const step = i + 1;
          const tag = step === ABILITY_LEVEL ? 'ability' : step === METROPOLIS_LEVEL ? 'metro' : '';
          return <span key={step} className={`track-step${step <= level ? ' on' : ''} ${tag}`} title={`Level ${step}`} />;
        })}
        {cost !== null ? (
          <button type="button" className={`btn small track-buy${canBuy ? ' can' : ''}`} disabled={!canBuy} onClick={onBuy} title={`Level ${level + 1}: ${cost} ${commodity}${craneDiscount ? ' (crane discount)' : ''}`}>
            <Cost cost={{ [commodity]: cost }} />
            {cost === 0 && <span>Free</span>}
          </button>
        ) : (
          <span className="track-buy done muted">{level >= MAX_IMPROVEMENT ? 'Max' : 'Needs a city'}</span>
        )}
      </div>
    </div>
  );
}

export function ImprovementTracks({
  view,
  player,
  hints,
  onImprove,
}: {
  view: GameView;
  player: PublicPlayer;
  hints: PlacementHints | null;
  onImprove: (track: ImprovementTrack) => void;
}) {
  const ck = player.ck;
  if (!ck || !view.ck) return null;
  const building = canBuildNow(view);
  const crane = view.ck.thisTurn.craneDiscount && isMyTurn(view);
  const priceOf = (track: ImprovementTrack): number | null => {
    const level = ck.improvements[track] + 1;
    if (player.cities.length === 0 || level > MAX_IMPROVEMENT) return null;
    return Math.max(0, level - (crane ? 1 : 0));
  };
  return (
    <div className="tracks">
      {TRACKS.map((track) => (
        <TrackRow
          key={track}
          track={track}
          level={ck.improvements[track]}
          cost={priceOf(track)}
          canBuy={building && (hints?.improve.includes(track) ?? false)}
          holdsMetropolis={view.ck?.metropolises[track]?.owner === player.id}
          craneDiscount={crane}
          onBuy={() => onImprove(track)}
        />
      ))}
    </div>
  );
}

function progressPlayable(view: GameView, card: PlayableProgressCard): { ok: boolean; why: string } {
  if (!isMyTurn(view)) return { ok: false, why: 'Wait for your turn' };
  const preRoll = view.phase.kind === 'preRoll';
  const beforeRoll = PRE_ROLL_CARDS.includes(card);
  if (preRoll) return beforeRoll ? { ok: true, why: '' } : { ok: false, why: 'Roll first' };
  if (view.phase.kind !== 'main') return { ok: false, why: 'Finish the current step first' };
  return beforeRoll ? { ok: false, why: 'Only before you roll' } : { ok: true, why: '' };
}

export function ProgressHand({ view, ck, onPlay }: { view: GameView; ck: PublicCkPlayer; onPlay: (card: PlayableProgressCard) => void }) {
  const cards = ck.progressCards ?? [];
  if (cards.length === 0 && ck.vpCards.length === 0) return <p className="muted progress-empty">No progress cards yet. Gate rolls at or under your track level draw one.</p>;
  return (
    <ul className="progress-list">
      {cards.map((card, i) => {
        const { ok, why } = progressPlayable(view, card);
        const track = trackOf(card);
        return (
          <li key={`${card}-${i}`} className="progress-card" style={{ '--track': TRACK_COLOR[track] }} title={PROGRESS_BLURB[card]}>
            <div className="progress-text">
              <strong>{PROGRESS_LABEL[card]}</strong>
              <small>{PROGRESS_BLURB[card]}</small>
            </div>
            <button type="button" className={`btn small${ok ? ' primary' : ''}`} disabled={!ok} title={ok ? `Play ${PROGRESS_LABEL[card]}` : why} onClick={() => onPlay(card)}>
              Play
            </button>
          </li>
        );
      })}
      {ck.vpCards.map((card, i) => (
        <li key={`${card}-${i}`} className="progress-card vp" style={{ '--track': TRACK_COLOR[trackOf(card)] }} title={VP_CARD_BLURB[card]}>
          <div className="progress-text">
            <strong>{PROGRESS_LABEL[card]}</strong>
            <small>{VP_CARD_BLURB[card]}</small>
          </div>
          <span className="progress-vp">+1 VP</span>
        </li>
      ))}
    </ul>
  );
}

export function ImprovementPanel({
  view,
  player,
  hints,
  onImprove,
}: {
  view: GameView;
  player: PublicPlayer;
  hints: PlacementHints | null;
  onImprove: (track: ImprovementTrack) => void;
}) {
  const ck = player.ck;
  if (!ck) return null;
  return (
    <section className="panel improvements">
      <header className="panel-title">
        City improvements
        <span className="muted" title={`City walls cost ${COSTS.wall.brick} brick each`}>
          {PIECE_LIMITS.walls - ck.walls.length} walls left
        </span>
      </header>
      <ImprovementTracks view={view} player={player} hints={hints} onImprove={onImprove} />
    </section>
  );
}

export function ProgressPanel({ view, player, onPlay }: { view: GameView; player: PublicPlayer; onPlay: (card: PlayableProgressCard) => void }) {
  const ck = player.ck;
  if (!ck) return null;
  const held = ck.progressCardCount;
  return (
    <section className="panel progress-panel">
      <header className="panel-title">
        Progress cards
        <span className={`muted${held > 4 ? ' over' : ''}`}>{held}/4 in hand</span>
      </header>
      <ProgressHand view={view} ck={ck} onPlay={onPlay} />
    </section>
  );
}
