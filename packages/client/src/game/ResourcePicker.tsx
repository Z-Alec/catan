import { RESOURCES, type CardBundle, type Resource } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';
import { CARD_COLOR, CARD_LABEL } from '../ui/palette';

export function CounterRow({
  value,
  max,
  step = 1,
  onChange,
  note,
}: {
  value: CardBundle;
  max?: Partial<Record<Resource, number>>;
  step?: Partial<Record<Resource, number>> | number;
  onChange: (card: Resource, delta: number) => void;
  note?: (card: Resource) => string | null;
}) {
  return (
    <div className="counter-row">
      {RESOURCES.map((card) => {
        const n = value[card] ?? 0;
        const inc = typeof step === 'number' ? step : step[card] ?? 1;
        const limit = max?.[card];
        const canAdd = limit === undefined || n + inc <= limit;
        const extra = note?.(card);
        return (
          <div key={card} className={`counter${n > 0 ? ' set' : ''}`} style={{ '--card': CARD_COLOR[card] }}>
            <button type="button" className="counter-face" disabled={!canAdd} onClick={() => onChange(card, inc)} title={`Add ${CARD_LABEL[card]}`}>
              <CardIcon card={card} size={28} />
              <span className="counter-value">{n}</span>
            </button>
            <button type="button" className="counter-minus" disabled={n === 0} onClick={() => onChange(card, -inc)} aria-label={`Remove ${CARD_LABEL[card]}`}>
              −
            </button>
            {extra && <small className="counter-note">{extra}</small>}
          </div>
        );
      })}
    </div>
  );
}

export function ResourceChoice({ onPick, disabled }: { onPick: (card: Resource) => void; disabled?: (card: Resource) => boolean }) {
  return (
    <div className="choice-row">
      {RESOURCES.map((card) => (
        <button
          key={card}
          type="button"
          className="choice"
          style={{ '--card': CARD_COLOR[card] }}
          disabled={disabled?.(card) ?? false}
          onClick={() => onPick(card)}
        >
          <CardIcon card={card} size={34} />
          <span>{CARD_LABEL[card]}</span>
        </button>
      ))}
    </div>
  );
}
