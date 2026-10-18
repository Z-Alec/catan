import { RESOURCES, type GameView } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';

export function BankPanel({ view }: { view: GameView }) {
  return (
    <section className="bank-panel" aria-label="Bank">
      <span className="bank-title">Bank</span>
      {view.bank ? (
        RESOURCES.map((r) => (
          <span key={r} className="bank-item" title={r}>
            <CardIcon card={r} size={16} />
            {view.bank?.[r]}
          </span>
        ))
      ) : (
        <span className="bank-item muted">{view.bankCardCount} cards</span>
      )}
      <span className="bank-item" title="Development cards left">
        <svg width={12} height={16} viewBox="0 0 12 16">
          <rect x={0.5} y={0.5} width={11} height={15} rx={1.5} fill="#6a4fb3" stroke="#1f1a14" />
        </svg>
        {view.devDeckCount}
      </span>
    </section>
  );
}
