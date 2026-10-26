import type { Card, DevCard, Hand as HandCounts, OwnedDevCard } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';
import { CARD_COLOR, CARD_LABEL } from '../ui/palette';
import { DEV_LABEL } from './describe';

function ResourceStack({ card, count }: { card: Card; count: number }) {
  const label = CARD_LABEL[card];
  if (count === 0) {
    return (
      <div className="res-stack" role="listitem" aria-label={`No ${label}`}>
        <div className="res-card empty" data-card={card} style={{ '--card': CARD_COLOR[card] }} title={`${label}: none`}>
          <div className="res-face">
            <CardIcon card={card} size={26} />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="res-stack" role="listitem" aria-label={`${count} ${label}`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="res-card" data-card={card} style={{ '--card': CARD_COLOR[card] }} title={`${label}: ${count}`}>
          <div className="res-face">
            <span className="res-corner">
              <CardIcon card={card} size={12} />
            </span>
            <CardIcon card={card} size={26} />
            {i === count - 1 && count > 1 && <span className="res-count">{count}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ResourceHand({ hand, cards, warn }: { hand: HandCounts; cards: readonly Card[]; warn: string | null }) {
  return (
    <div className={`res-hand${warn ? ' over-limit' : ''}`} role="list" aria-label="Your cards" title={warn ?? undefined}>
      {cards.map((card) => (
        <ResourceStack key={card} card={card} count={hand[card]} />
      ))}
    </div>
  );
}

const DEV_ORDER: DevCard[] = ['knight', 'roadBuilding', 'yearOfPlenty', 'monopoly', 'victoryPoint'];

function DevGlyph({ card }: { card: DevCard }) {
  switch (card) {
    case 'knight':
      return <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z M12 6v12 M8 11h8" fill="#c8ced8" stroke="#1f1a14" strokeWidth={1.4} />;
    case 'victoryPoint':
      return <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" fill="#f5cf55" stroke="#1f1a14" strokeWidth={1.4} />;
    case 'roadBuilding':
      return (
        <g stroke="#1f1a14" strokeWidth={1.4}>
          <rect x={3} y={6} width={18} height={4.5} rx={2} fill="#d9a35d" />
          <rect x={3} y={13.5} width={18} height={4.5} rx={2} fill="#d9a35d" />
        </g>
      );
    case 'yearOfPlenty':
      return (
        <g stroke="#1f1a14" strokeWidth={1.4}>
          <rect x={4} y={5} width={9} height={13} rx={1.5} fill="#e8bb34" transform="rotate(-12 8.5 11.5)" />
          <rect x={11} y={6} width={9} height={13} rx={1.5} fill="#8ccf5b" transform="rotate(10 15.5 12.5)" />
        </g>
      );
    case 'monopoly':
      return <path d="M4 18V8l4 4 4-7 4 7 4-4v10z" fill="#f5cf55" stroke="#1f1a14" strokeWidth={1.4} strokeLinejoin="round" />;
    default: {
      const _exhaustive: never = card;
      return _exhaustive;
    }
  }
}

export interface DevCardGroup {
  card: DevCard;
  count: number;
  playable: boolean;
}

export function groupDevCards(cards: OwnedDevCard[], canPlay: (c: OwnedDevCard) => boolean): DevCardGroup[] {
  return DEV_ORDER.flatMap((card) => {
    const owned = cards.filter((c) => c.card === card);
    if (owned.length === 0) return [];
    return [{ card, count: owned.length, playable: owned.some(canPlay) }];
  });
}

export function DevCardHand({ groups, onPlay }: { groups: DevCardGroup[]; onPlay: (card: DevCard) => void }) {
  if (groups.length === 0) return <div className="dev-hand empty-note">No development cards</div>;
  return (
    <div className="dev-hand">
      {groups.map(({ card, count, playable }) => (
        <button
          key={card}
          type="button"
          className={`dev-card${playable ? ' playable' : ''}`}
          disabled={!playable}
          onClick={() => onPlay(card)}
          title={playable ? `Play ${DEV_LABEL[card]}` : DEV_LABEL[card]}
        >
          <svg width={26} height={26} viewBox="0 0 24 24">
            <DevGlyph card={card} />
          </svg>
          <span className="dev-name">{DEV_LABEL[card]}</span>
          {count > 1 && <span className="dev-count">×{count}</span>}
        </button>
      ))}
    </div>
  );
}
