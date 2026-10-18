import { COMMODITIES, RESOURCES, TRACKS, trackOf, type Action, type Card, type GameView, type Hand, type PlayableProgressCard, type PlayerId, type PublicPlayer } from '@hexlands/engine';
import { Modal } from '../../ui/Modal';
import { HandPickDialog, PlayerPickDialog } from '../Dialogs';
import { ResourceChoice } from '../ResourcePicker';
import { cardsInPlay, playerById } from '../rules';
import { opponentsWithKnights, opponentsWithProgress, richerOpponents } from './boardQueries';
import { PROGRESS_BLURB, PROGRESS_LABEL, TRACK_COLOR, TRACK_LABEL, type ProgressDraft, type ProgressPick } from './progressCards';

type Act = (action: Action) => void;

function ProgressCardList({ cards, verb, onPick }: { cards: readonly PlayableProgressCard[]; verb: string; onPick: (card: PlayableProgressCard) => void }) {
  return (
    <ul className="progress-list in-modal">
      {cards.map((card, i) => (
        <li key={`${card}-${i}`} className="progress-card" style={{ '--track': TRACK_COLOR[trackOf(card)] }}>
          <div className="progress-text">
            <strong>{PROGRESS_LABEL[card]}</strong>
            <small>{PROGRESS_BLURB[card]}</small>
          </div>
          <button type="button" className="btn small" onClick={() => onPick(card)}>
            {verb}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function DiscardProgressDialog({ cards, onAct }: { cards: readonly PlayableProgressCard[]; onAct: Act }) {
  return (
    <Modal title="Too many progress cards">
      <p className="modal-lead">You may keep four. Pick the one to put back under its deck.</p>
      <ProgressCardList cards={cards} verb="Discard" onPick={(card) => onAct({ type: 'discardProgress', card })} />
    </Modal>
  );
}

export function ChooseProgressDialog({ view, onAct }: { view: GameView; onAct: Act }) {
  return (
    <Modal title="Draw a progress card">
      <p className="modal-lead">You tied for strongest defender. Pick a deck to draw from.</p>
      <div className="track-choice">
        {TRACKS.map((track) => {
          const left = view.ck?.progressDeckCounts[track] ?? 0;
          return (
            <button key={track} type="button" className="choice track" style={{ '--track': TRACK_COLOR[track] }} disabled={left === 0} onClick={() => onAct({ type: 'chooseProgressTrack', track })}>
              <span className="track-dot" />
              <span>{TRACK_LABEL[track]}</span>
              <small className="muted">{left} left</small>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

const isResource = (card: Card): card is (typeof RESOURCES)[number] => (RESOURCES as readonly Card[]).includes(card);
const isCommodity = (card: Card): card is (typeof COMMODITIES)[number] => (COMMODITIES as readonly Card[]).includes(card);

export function AqueductDialog({ bank, onAct }: { bank: Hand | null; onAct: Act }) {
  return (
    <Modal title="Aqueduct">
      <p className="modal-lead">The roll gave you nothing, so your aqueduct does. Take one resource from the bank.</p>
      <ResourceChoice onPick={(card) => isResource(card) && onAct({ type: 'chooseAqueduct', card })} disabled={(card) => bank !== null && bank[card] === 0} />
    </Modal>
  );
}

export function SpyDialog({ victim, onAct }: { victim: PublicPlayer; onAct: Act }) {
  const cards = victim.ck?.progressCards ?? [];
  return (
    <Modal title={`${victim.name}'s progress cards`}>
      <p className="modal-lead">Take one card into your hand.</p>
      <ProgressCardList cards={cards} verb="Take" onPick={(card) => onAct({ type: 'stealProgress', card })} />
    </Modal>
  );
}

export function MasterMerchantDialog({ view, victim, count, onAct }: { view: GameView; victim: PublicPlayer; count: number; onAct: Act }) {
  if (!victim.hand) return null;
  return (
    <HandPickDialog
      title={`${victim.name}'s hand`}
      lead={`Master Merchant: take exactly ${count} card${count === 1 ? '' : 's'}.`}
      hand={victim.hand}
      cards={cardsInPlay(view)}
      count={count}
      verb="Take"
      onPick={(cards) => onAct({ type: 'takeCards', cards })}
    />
  );
}

export function GiveCardsDialog({ view, hand, to, count, onAct }: { view: GameView; hand: Hand; to: PlayerId; count: number; onAct: Act }) {
  return (
    <HandPickDialog
      title="Wedding gift"
      lead={`${playerById(view, to)?.name ?? 'The host'} is celebrating. Give ${count} card${count === 1 ? '' : 's'} of your choice.`}
      hand={hand}
      cards={cardsInPlay(view)}
      count={count}
      verb="Give"
      onPick={(cards) => onAct({ type: 'giveCards', cards })}
    />
  );
}

export function HarborOfferDialog({ target, hand, onAct }: { target: PublicPlayer; hand: Hand; onAct: Act }) {
  return (
    <Modal
      title="Commercial Harbor"
      actions={
        <button type="button" className="btn" onClick={() => onAct({ type: 'skip' })}>
          Skip {target.name}
        </button>
      }
    >
      <p className="modal-lead">Offer {target.name} one of your resources. They must hand you a commodity in return.</p>
      <ResourceChoice onPick={(card) => isResource(card) && onAct({ type: 'offerHarbor', resource: card })} disabled={(card) => hand[card] === 0} />
    </Modal>
  );
}

export function HarborAnswerDialog({ merchant, resource, hand, onAct }: { merchant: PublicPlayer; resource: Card; hand: Hand; onAct: Act }) {
  return (
    <Modal title="Commercial Harbor">
      <p className="modal-lead">
        {merchant.name} offers you 1 {resource}. Pick the commodity you give back.
      </p>
      <ResourceChoice cards={COMMODITIES} onPick={(card) => isCommodity(card) && onAct({ type: 'answerHarbor', commodity: card })} disabled={(card) => hand[card] === 0} />
    </Modal>
  );
}

const DIE_FACES = [1, 2, 3, 4, 5, 6];

function DiePicker({ tone, value, onPick }: { tone: 'red' | 'yellow'; value: number | null; onPick: (value: number) => void }) {
  return (
    <div className={`die-picker ${tone}`}>
      <span className="trade-label">{tone === 'red' ? 'Red die' : 'Yellow die'}</span>
      <div className="die-faces">
        {DIE_FACES.map((n) => (
          <button key={n} type="button" className={`die-face${value === n ? ' on' : ''}`} onClick={() => onPick(n)}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ProgressDraftDialog({
  draft,
  view,
  me,
  onPick,
  onClose,
}: {
  draft: ProgressDraft;
  view: GameView;
  me: PlayerId;
  onPick: (pick: ProgressPick) => void;
  onClose: () => void;
}) {
  const pickPlayer = (player: PlayerId) => onPick({ kind: 'player', player });
  const pickCard = (card: Card) => onPick({ kind: 'card', card });
  switch (draft.card) {
    case 'alchemist':
      return (
        <Modal title="Alchemist" onClose={onClose}>
          <p className="modal-lead">Choose both number dice. The event die still rolls on its own.</p>
          <DiePicker tone="red" value={draft.red} onPick={(value) => onPick({ kind: 'die', die: 'red', value })} />
          <DiePicker tone="yellow" value={draft.yellow} onPick={(value) => onPick({ kind: 'die', die: 'yellow', value })} />
        </Modal>
      );
    case 'deserter':
      return (
        <PlayerPickDialog
          title="Deserter"
          lead="Pick an opponent. They choose which knight to give up, and you may place one of the same rank for free."
          candidates={opponentsWithKnights(view, me)}
          players={view.players}
          detail={(p) => `${p.ck?.knights.length ?? 0} knights`}
          onPick={pickPlayer}
          onClose={onClose}
        />
      );
    case 'spy':
      return (
        <PlayerPickDialog
          title="Spy"
          lead="Pick an opponent whose progress cards you want to see."
          candidates={opponentsWithProgress(view, me)}
          players={view.players}
          detail={(p) => `${p.ck?.progressCardCount ?? 0} progress cards`}
          onPick={pickPlayer}
          onClose={onClose}
        />
      );
    case 'masterMerchant':
      return (
        <PlayerPickDialog
          title="Master Merchant"
          lead="Pick a player who is ahead of you on points. You will see their hand and take two cards."
          candidates={richerOpponents(view, me)}
          players={view.players}
          detail={(p) => `${p.publicVp} VP · ${p.cardCount} cards`}
          onPick={pickPlayer}
          onClose={onClose}
        />
      );
    case 'merchantFleet':
      return (
        <Modal title="Merchant Fleet" onClose={onClose}>
          <p className="modal-lead">Pick the card type you trade 2:1 with the bank this turn.</p>
          <ResourceChoice cards={cardsInPlay(view)} onPick={pickCard} />
        </Modal>
      );
    case 'resourceMonopoly':
      return (
        <Modal title="Resource Monopoly" onClose={onClose}>
          <p className="modal-lead">Name a resource. Each opponent hands over up to two.</p>
          <ResourceChoice onPick={pickCard} />
        </Modal>
      );
    case 'tradeMonopoly':
      return (
        <Modal title="Trade Monopoly" onClose={onClose}>
          <p className="modal-lead">Name a commodity. Each opponent hands over one.</p>
          <ResourceChoice cards={COMMODITIES} onPick={pickCard} />
        </Modal>
      );
    case 'inventor':
    case 'smith':
    case 'engineer':
    case 'medicine':
    case 'bishop':
    case 'diplomat':
    case 'intrigue':
    case 'merchant':
      return null;
    default: {
      const _exhaustive: never = draft;
      return _exhaustive;
    }
  }
}
