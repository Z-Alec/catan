import type { Action, Card, CardBundle, GameView, Hand, PlayerId, TradeOffer } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';
import { PlayerName, type People } from '../ui/people';
import type { TradeTab, UiEvent, UiMode } from './mode';
import { CounterRow } from './ResourcePicker';
import { bundleEntries, bundleSize, canAfford, cardsInPlay, currentPlayerId } from './rules';

type Act = (action: Action) => void;
type Trading = Extract<UiMode, { kind: 'trading' }>;

export function Bundle({ cards }: { cards: CardBundle }) {
  const entries = bundleEntries(cards);
  if (entries.length === 0) return <span className="muted">nothing</span>;
  return (
    <span className="bundle">
      {entries.map(([card, n]) => (
        <span key={card} className="bundle-item">
          <CardIcon card={card} size={20} />
          <b>{n}</b>
        </span>
      ))}
    </span>
  );
}

const overlaps = (a: CardBundle, b: CardBundle, cards: readonly Card[]) => cards.some((c) => (a[c] ?? 0) > 0 && (b[c] ?? 0) > 0);

type TradeRates = Record<Card, number>;

function bankLots(give: CardBundle, ratios: TradeRates, cards: readonly Card[]): number | null {
  let lots = 0;
  for (const c of cards) {
    const n = give[c] ?? 0;
    if (n % ratios[c] !== 0) return null;
    lots += n / ratios[c];
  }
  return lots;
}

export function TradeComposer({
  mode,
  view,
  hand,
  ratios,
  canBank,
  dispatch,
  onAct,
}: {
  mode: Trading;
  view: GameView;
  hand: Hand;
  ratios: TradeRates;
  canBank: boolean;
  dispatch: (e: UiEvent) => void;
  onAct: Act;
}) {
  const cards = cardsInPlay(view);
  const change = (side: 'give' | 'want') => (card: Card, delta: number) => dispatch({ type: 'adjustTrade', side, card, delta });
  const original = mode.counterOf === null ? undefined : view.trades.find((t) => t.id === mode.counterOf);
  const giveSize = bundleSize(mode.give);
  const wantSize = bundleSize(mode.want);
  const tab = (t: TradeTab, label: string, enabled: boolean) => (
    <button type="button" className={`tab${mode.tab === t ? ' on' : ''}`} disabled={!enabled} onClick={() => dispatch({ type: 'switchTradeTab', tab: t })}>
      {label}
    </button>
  );

  const lots = bankLots(mode.give, ratios, cards);
  const bankValid = lots !== null && lots > 0 && lots === wantSize && !overlaps(mode.give, mode.want, cards);
  const playerValid = giveSize > 0 && wantSize > 0 && !overlaps(mode.give, mode.want, cards);
  const bankMax: Partial<Record<Card, number>> | undefined = view.bank ?? undefined;

  const send = () => {
    if (mode.tab === 'bank') {
      onAct({ type: 'bankTrade', give: mode.give, get: mode.want });
    } else {
      onAct({
        type: 'offerTrade',
        to: original ? original.from : 'anyone',
        give: mode.give,
        want: mode.want,
        ...(original ? { counterOf: original.id } : {}),
      });
    }
    dispatch({ type: 'cancel' });
  };

  return (
    <section className={`trade-composer${cards.length > 5 ? ' wide' : ''}`}>
      <header>
        <div className="tabs">
          {tab('players', original ? 'Counter offer' : 'Players', mode.counterOf === null || mode.tab === 'players')}
          {tab('bank', 'Bank & ports', canBank)}
        </div>
        <button type="button" className="icon-btn" onClick={() => dispatch({ type: 'cancel' })} aria-label="Close trade">
          ×
        </button>
      </header>
      <div className="trade-side">
        <span className="trade-label">You get</span>
        <CounterRow value={mode.want} cards={cards} max={mode.tab === 'bank' ? bankMax : undefined} onChange={change('want')} />
      </div>
      <div className="trade-side">
        <span className="trade-label">You give</span>
        <CounterRow
          value={mode.give}
          cards={cards}
          max={hand}
          step={mode.tab === 'bank' ? ratios : 1}
          onChange={change('give')}
          note={mode.tab === 'bank' ? (card) => `${ratios[card]}:1` : undefined}
        />
      </div>
      <footer>
        <span className="muted">
          {mode.tab === 'bank'
            ? lots === null
              ? 'Give cards in full sets of the ratio'
              : `${lots} set${lots === 1 ? '' : 's'} for ${wantSize} card${wantSize === 1 ? '' : 's'}`
            : original
              ? 'Your counter goes back to the offerer'
              : 'Offer goes to every player'}
        </span>
        <button type="button" className="btn primary" disabled={mode.tab === 'bank' ? !bankValid : !playerValid} onClick={send}>
          {mode.tab === 'bank' ? 'Trade with bank' : 'Send offer'}
        </button>
      </footer>
    </section>
  );
}

function OwnOffer({ offer, others, countered, people, onAct }: { offer: TradeOffer; others: PlayerId[]; countered: Set<PlayerId>; people: People; onAct: Act }) {
  const askedOf = offer.to === 'anyone' ? others : [offer.to];
  const accepted = askedOf.filter((pid) => offer.responses[pid] === 'accept');
  return (
    <article className="offer own">
      <header>
        <strong>Your offer</strong>
        <button type="button" className="link" onClick={() => onAct({ type: 'cancelTrade', trade: offer.id })}>
          Cancel
        </button>
      </header>
      <div className="offer-body">
        <span className="offer-caption">You get</span>
        <Bundle cards={offer.want} />
        <span className="offer-caption">You give</span>
        <Bundle cards={offer.give} />
      </div>
      <ul className="reply-list">
        {askedOf.map((pid) => {
          const reply = offer.responses[pid];
          return (
            <li key={pid} className={`reply ${reply ?? 'waiting'}`}>
              <PlayerName id={pid} people={people} />
              {reply === 'accept' ? (
                <button type="button" className="btn small accept" onClick={() => onAct({ type: 'confirmTrade', trade: offer.id, with: pid })}>
                  Trade
                </button>
              ) : (
                <span className="reply-state">{reply === 'decline' ? 'declined' : countered.has(pid) ? 'sent a counter ↓' : 'thinking…'}</span>
              )}
            </li>
          );
        })}
      </ul>
      {accepted.length > 1 && <p className="muted reply-hint">Several players accepted. Pick one.</p>}
    </article>
  );
}

function IncomingOffer({
  offer,
  you,
  yourTurn,
  hand,
  people,
  onAct,
  onCounter,
}: {
  offer: TradeOffer;
  you: PlayerId;
  yourTurn: boolean;
  hand: Hand | null;
  people: People;
  onAct: Act;
  onCounter: (() => void) | null;
}) {
  const reply = offer.responses[you];
  const affordable = canAfford(hand, offer.want);
  const accept: Action = yourTurn
    ? { type: 'confirmTrade', trade: offer.id, with: offer.from }
    : { type: 'respondTrade', trade: offer.id, response: 'accept' };
  return (
    <article className="offer">
      <header>
        <PlayerName id={offer.from} people={people} />
        <span className="muted">{offer.counterOf === null ? 'offers' : 'counters'}</span>
      </header>
      <div className="offer-body">
        <span className="offer-caption">You get</span>
        <Bundle cards={offer.give} />
        <span className="offer-caption">You give</span>
        <Bundle cards={offer.want} />
      </div>
      <div className="offer-replies">
        <button
          type="button"
          className={`btn small accept${reply === 'accept' ? ' chosen' : ''}`}
          disabled={!affordable || reply === 'accept'}
          title={affordable ? 'Accept' : "You don't have these cards"}
          onClick={() => onAct(accept)}
        >
          {reply === 'accept' ? 'Accepted' : yourTurn ? 'Trade' : 'Accept'}
        </button>
        <button
          type="button"
          className={`btn small decline${reply === 'decline' ? ' chosen' : ''}`}
          disabled={reply === 'decline'}
          onClick={() => onAct({ type: 'respondTrade', trade: offer.id, response: 'decline' })}
        >
          {reply === 'decline' ? 'Declined' : 'Decline'}
        </button>
        {onCounter && (
          <button type="button" className="btn small" onClick={onCounter}>
            Counter
          </button>
        )}
      </div>
    </article>
  );
}

export function TradeOffers({
  view,
  hand,
  people,
  onAct,
  dispatch,
}: {
  view: GameView;
  hand: Hand | null;
  people: People;
  onAct: Act;
  dispatch: (e: UiEvent) => void;
}) {
  const you = view.you;
  if (!you) return null;
  const visible = view.trades.filter((t) => t.from === you || t.to === you || t.to === 'anyone');
  if (visible.length === 0) return null;
  const current = currentPlayerId(view);
  const yourTurn = current === you;
  const others = view.order.filter((id) => id !== you);
  return (
    <div className="offers">
      {visible.map((offer) =>
        offer.from === you ? (
          <OwnOffer
            key={offer.id}
            offer={offer}
            others={others}
            countered={new Set(view.trades.filter((t) => t.counterOf === offer.id).map((t) => t.from))}
            people={people}
            onAct={onAct}
          />
        ) : (
          <IncomingOffer
            key={offer.id}
            offer={offer}
            you={you}
            yourTurn={yourTurn}
            hand={hand}
            people={people}
            onAct={onAct}
            onCounter={!yourTurn && offer.from === current ? () => dispatch({ type: 'counter', offer }) : null}
          />
        ),
      )}
    </div>
  );
}
