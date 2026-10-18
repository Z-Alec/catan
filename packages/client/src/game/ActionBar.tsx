import type { ReactNode } from 'react';
import type { CardBundle } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';
import { bundleEntries } from './rules';

export type ActionIcon = 'dice' | 'road' | 'settlement' | 'city' | 'devCard' | 'trade' | 'endTurn' | 'wall' | 'knight' | 'pass';

export interface ActionButton {
  id: string;
  label: string;
  icon: ActionIcon;
  cost?: CardBundle;
  badge?: number;
  hint?: string;
  enabled: boolean;
  pressed?: boolean;
  primary?: boolean;
  onClick: () => void;
}

const INK = '#1f1a14';

function Icon({ icon }: { icon: ActionIcon }) {
  switch (icon) {
    case 'dice':
      return (
        <g>
          <rect x={3} y={6} width={12} height={12} rx={2.5} fill="#fff" stroke={INK} strokeWidth={1.5} transform="rotate(-10 9 12)" />
          <rect x={10} y={4} width={11} height={11} rx={2.5} fill="#f3e6c4" stroke={INK} strokeWidth={1.5} transform="rotate(12 15.5 9.5)" />
          <circle cx={7} cy={11} r={1.2} fill={INK} />
          <circle cx={11} cy={14} r={1.2} fill={INK} />
          <circle cx={15.5} cy={9.5} r={1.2} fill={INK} />
        </g>
      );
    case 'road':
      return <rect x={3} y={9.5} width={18} height={5} rx={2.5} fill="var(--me)" stroke={INK} strokeWidth={1.5} transform="rotate(-30 12 12)" />;
    case 'settlement':
      return <path d="M5 19V10l7-6 7 6v9z" fill="var(--me)" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />;
    case 'city':
      return <path d="M3 20V10l5-5 5 5v1h8v9z" fill="var(--me)" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />;
    case 'wall':
      return (
        <g>
          <circle cx={12} cy={13} r={8.5} fill="none" stroke="#6f6450" strokeWidth={3.6} />
          <circle cx={12} cy={13} r={8.5} fill="none" stroke="#c9bd9f" strokeWidth={2} strokeDasharray="3.5 2" />
          <path d="M8 16v-4l4-3.5 4 3.5v4z" fill="var(--me)" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
        </g>
      );
    case 'knight':
      return (
        <g>
          <path d="M12 3l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" fill="var(--me)" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
          <path d="M9 6c0-2 1.3-3 3-3s3 1 3 3v2H9z" fill="#fff8e8" opacity={0.9} />
          <rect x={10.8} y={10} width={2.4} height={7} rx={1} fill="#fff8e8" />
        </g>
      );
    case 'devCard':
      return (
        <g>
          <rect x={6} y={3} width={12} height={18} rx={2} fill="#6a4fb3" stroke={INK} strokeWidth={1.5} />
          <path d="M12 8l1.4 2.8 3 .4-2.2 2.1.5 3L12 14.9l-2.7 1.4.5-3-2.2-2.1 3-.4z" fill="#f5d36b" />
        </g>
      );
    case 'trade':
      return (
        <g fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h14l-3-3M20 16H6l3 3" />
        </g>
      );
    case 'endTurn':
      return (
        <g fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h12M13 7l5 5-5 5" />
        </g>
      );
    case 'pass':
      return (
        <g fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7l5 5-5 5M11 7l5 5-5 5" />
          <path d="M19 6v12" />
        </g>
      );
    default: {
      const _exhaustive: never = icon;
      return _exhaustive;
    }
  }
}

export function Cost({ cost }: { cost: CardBundle }) {
  return (
    <span className="cost">
      {bundleEntries(cost).flatMap(([card, n]) =>
        Array.from({ length: n }, (_, i) => <CardIcon key={`${card}${i}`} card={card} size={16} />),
      )}
    </span>
  );
}

export function ActionBar({ actions, extra }: { actions: ActionButton[]; extra?: ReactNode }) {
  return (
    <div className="action-bar">
      {extra}
      {actions.map((a) => (
        <button
          key={a.id}
          type="button"
          className={`action${a.pressed ? ' pressed' : ''}${a.primary ? ' primary' : ''}`}
          disabled={!a.enabled}
          aria-pressed={a.pressed}
          onClick={a.onClick}
        >
          <svg width={28} height={28} viewBox="0 0 24 24">
            <Icon icon={a.icon} />
          </svg>
          <span className="action-label">{a.label}</span>
          {a.badge !== undefined && <span className="action-badge">{a.badge}</span>}
          {(a.cost || a.hint) && (
            <span className="tip" role="tooltip">
              <strong>{a.label}</strong>
              {a.cost && <Cost cost={a.cost} />}
              {a.hint && <small>{a.hint}</small>}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
