import { useState } from 'react';
import type { Action, Card, CardBundle, Hand, PlayerId, PublicPlayer } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';
import { Modal } from '../ui/Modal';
import { PLAYER_HEX } from '../ui/palette';
import { YEAR_OF_PLENTY_PICKS } from './mode';
import { CounterRow, ResourceChoice } from './ResourcePicker';
import { bundleSize } from './rules';

type Act = (action: Action) => void;

export function HandPickDialog({
  title,
  lead,
  hand,
  cards,
  count,
  verb,
  onPick,
}: {
  title: string;
  lead: string;
  hand: Hand;
  cards: readonly Card[];
  count: number;
  verb: string;
  onPick: (cards: CardBundle) => void;
}) {
  const [picked, setPicked] = useState<CardBundle>({});
  const chosen = bundleSize(picked);
  const change = (card: Card, delta: number) => {
    const next = Math.max(0, (picked[card] ?? 0) + delta);
    if (delta > 0 && chosen >= count) return;
    setPicked({ ...picked, [card]: next });
  };
  const held = cards.filter((c) => hand[c] > 0);
  return (
    <Modal
      title={title}
      wide={held.length > 5}
      actions={
        <button type="button" className="btn primary" disabled={chosen !== count} onClick={() => onPick(picked)}>
          {verb} {chosen}/{count}
        </button>
      }
    >
      <p className="modal-lead">{lead}</p>
      <CounterRow value={picked} cards={held} max={hand} onChange={change} note={(card) => `of ${hand[card]}`} />
    </Modal>
  );
}

export function DiscardDialog({ hand, cards, owed, onAct }: { hand: Hand; cards: readonly Card[]; owed: number; onAct: Act }) {
  return (
    <HandPickDialog
      title={`Discard ${owed} cards`}
      lead={`The robber strikes. Pick exactly ${owed} cards to give back to the bank.`}
      hand={hand}
      cards={cards}
      count={owed}
      verb="Discard"
      onPick={(picked) => onAct({ type: 'discard', cards: picked })}
    />
  );
}

export function PlayerPickDialog({
  title,
  lead,
  candidates,
  players,
  detail,
  onPick,
  onClose,
}: {
  title: string;
  lead: string;
  candidates: readonly PlayerId[];
  players: PublicPlayer[];
  detail: (p: PublicPlayer) => string;
  onPick: (id: PlayerId) => void;
  onClose?: () => void;
}) {
  const victims = players.filter((p) => candidates.includes(p.id));
  return (
    <Modal title={title} onClose={onClose}>
      <p className="modal-lead">{lead}</p>
      {victims.length === 0 && <p className="muted">Nobody qualifies right now.</p>}
      <div className="steal-list">
        {victims.map((p) => (
          <button key={p.id} type="button" className="steal-target" style={{ '--player': PLAYER_HEX[p.color] }} onClick={() => onPick(p.id)}>
            <span className="swatch" />
            <span className="name">{p.name}</span>
            <span className="muted">{detail(p)}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function StealDialog({ candidates, players, onAct }: { candidates: PlayerId[]; players: PublicPlayer[]; onAct: Act }) {
  return (
    <PlayerPickDialog
      title="Steal a card"
      lead="Pick a player next to the robber. You take one random card."
      candidates={candidates}
      players={players}
      detail={(p) => `${p.cardCount} cards`}
      onPick={(victim) => onAct({ type: 'steal', victim })}
    />
  );
}

export function YearOfPlentyDialog({
  picks,
  bank,
  onPick,
  onUnpick,
  onAct,
  onClose,
}: {
  picks: Card[];
  bank: Hand | null;
  onPick: (card: Card) => void;
  onUnpick: (index: number) => void;
  onAct: Act;
  onClose: () => void;
}) {
  const full = picks.length >= YEAR_OF_PLENTY_PICKS;
  const cards = picks.reduce<CardBundle>((acc, c) => ({ ...acc, [c]: (acc[c] ?? 0) + 1 }), {});
  const bankHas = (card: Card) => !bank || bank[card] > (cards[card] ?? 0);
  return (
    <Modal
      title="Year of Plenty"
      onClose={onClose}
      actions={
        <button type="button" className="btn primary" disabled={!full} onClick={() => onAct({ type: 'playYearOfPlenty', cards })}>
          Take cards
        </button>
      }
    >
      <p className="modal-lead">Take any {YEAR_OF_PLENTY_PICKS} resources from the bank.</p>
      <ResourceChoice onPick={onPick} disabled={(card) => full || !bankHas(card)} />
      <div className="picks">
        {Array.from({ length: YEAR_OF_PLENTY_PICKS }, (_, i) => {
          const card = picks[i];
          return card ? (
            <button key={i} type="button" className="pick filled" onClick={() => onUnpick(i)} title="Remove">
              <CardIcon card={card} size={30} />
            </button>
          ) : (
            <span key={i} className="pick" />
          );
        })}
      </div>
    </Modal>
  );
}

const isResource = (card: Card): card is Extract<Action, { type: 'playMonopoly' }>['card'] =>
  card === 'brick' || card === 'lumber' || card === 'wool' || card === 'grain' || card === 'ore';

export function MonopolyDialog({ onAct, onClose }: { onAct: Act; onClose: () => void }) {
  return (
    <Modal title="Monopoly" onClose={onClose}>
      <p className="modal-lead">Name a resource. Every other player gives you all of theirs.</p>
      <ResourceChoice onPick={(card) => isResource(card) && onAct({ type: 'playMonopoly', card })} />
    </Modal>
  );
}
