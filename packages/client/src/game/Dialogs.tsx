import { useState } from 'react';
import type { Action, CardBundle, Hand, PlayerId, PublicPlayer, Resource } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';
import { Modal } from '../ui/Modal';
import { PLAYER_HEX } from '../ui/palette';
import { YEAR_OF_PLENTY_PICKS } from './mode';
import { CounterRow, ResourceChoice } from './ResourcePicker';
import { bundleSize } from './rules';

type Act = (action: Action) => void;

export function DiscardDialog({ hand, owed, onAct }: { hand: Hand; owed: number; onAct: Act }) {
  const [picked, setPicked] = useState<CardBundle>({});
  const chosen = bundleSize(picked);
  const change = (card: Resource, delta: number) => {
    const next = Math.max(0, (picked[card] ?? 0) + delta);
    if (delta > 0 && chosen >= owed) return;
    setPicked({ ...picked, [card]: next });
  };
  return (
    <Modal
      title={`Discard ${owed} cards`}
      actions={
        <button type="button" className="btn primary" disabled={chosen !== owed} onClick={() => onAct({ type: 'discard', cards: picked })}>
          Discard {chosen}/{owed}
        </button>
      }
    >
      <p className="modal-lead">The robber strikes. Pick exactly {owed} cards to give back to the bank.</p>
      <CounterRow value={picked} max={hand} onChange={change} note={(card) => `of ${hand[card]}`} />
    </Modal>
  );
}

export function StealDialog({ candidates, players, onAct }: { candidates: PlayerId[]; players: PublicPlayer[]; onAct: Act }) {
  const victims = players.filter((p) => candidates.includes(p.id));
  return (
    <Modal title="Steal a card">
      <p className="modal-lead">Pick a player next to the robber. You take one random card.</p>
      <div className="steal-list">
        {victims.map((p) => (
          <button key={p.id} type="button" className="steal-target" style={{ '--player': PLAYER_HEX[p.color] }} onClick={() => onAct({ type: 'steal', victim: p.id })}>
            <span className="swatch" />
            <span className="name">{p.name}</span>
            <span className="muted">{p.cardCount} cards</span>
          </button>
        ))}
      </div>
    </Modal>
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
  picks: Resource[];
  bank: Hand | null;
  onPick: (card: Resource) => void;
  onUnpick: (index: number) => void;
  onAct: Act;
  onClose: () => void;
}) {
  const full = picks.length >= YEAR_OF_PLENTY_PICKS;
  const cards = picks.reduce<CardBundle>((acc, c) => ({ ...acc, [c]: (acc[c] ?? 0) + 1 }), {});
  const bankHas = (card: Resource) => !bank || bank[card] > (cards[card] ?? 0);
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

export function MonopolyDialog({ onAct, onClose }: { onAct: Act; onClose: () => void }) {
  return (
    <Modal title="Monopoly" onClose={onClose}>
      <p className="modal-lead">Name a resource. Every other player gives you all of theirs.</p>
      <ResourceChoice onPick={(card) => onAct({ type: 'playMonopoly', card })} />
    </Modal>
  );
}
