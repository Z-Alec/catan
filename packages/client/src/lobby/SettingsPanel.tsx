import type { ReactNode } from 'react';
import {
  MAX_DISCARD_LIMIT,
  MAX_VP_TO_WIN,
  MIN_DISCARD_LIMIT,
  MIN_VP_TO_WIN,
  TURN_TIMERS,
  type DiceMode,
  type Expansion,
  type Settings,
  type TurnTimer,
} from '@hexlands/engine';

type Patch = (patch: Partial<Settings>) => void;

function Segmented<T extends string | number>({
  value,
  options,
  disabled,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  disabled: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          disabled={disabled && o.value !== value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Stepper({ value, min, max, disabled, onChange }: { value: number; min: number; max: number; disabled: boolean; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <button type="button" disabled={disabled || value <= min} onClick={() => onChange(value - 1)} aria-label="Decrease">
        −
      </button>
      <b>{value}</b>
      <button type="button" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label="Increase">
        +
      </button>
    </div>
  );
}

function Toggle({ value, disabled, onChange }: { value: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={value} className={`toggle${value ? ' on' : ''}`} disabled={disabled} onClick={() => onChange(!value)}>
      <span />
    </button>
  );
}

function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="setting">
      <div>
        <span className="setting-label">{label}</span>
        {help && <small className="muted">{help}</small>}
      </div>
      {children}
    </div>
  );
}

const EXPANSIONS: { value: Expansion; label: string }[] = [
  { value: 'base', label: 'Base' },
  { value: 'ck', label: 'Cities & Knights' },
];
const PLAYER_COUNTS: { value: Settings['maxPlayers']; label: string }[] = [
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
  { value: 6, label: '6' },
];
const SECONDS_PER_MINUTE = 60;

export function timerLabel(timer: TurnTimer): string {
  if (timer === 'off') return 'Off';
  return timer < SECONDS_PER_MINUTE ? `${timer}s` : `${timer / SECONDS_PER_MINUTE} min`;
}

const TIMERS: { value: TurnTimer; label: string }[] = TURN_TIMERS.map((value) => ({ value, label: timerLabel(value) }));
const DICE: { value: DiceMode; label: string }[] = [
  { value: 'random', label: 'Random' },
  { value: 'balanced', label: 'Balanced' },
];

export function SettingsPanel({ settings, editable, onChange }: { settings: Settings; editable: boolean; onChange: Patch }) {
  const locked = !editable;
  return (
    <section className="panel settings">
      <header className="panel-title">
        Game settings {locked && <span className="muted">· set by host</span>}
      </header>
      <div className="settings-body">
        <Row label="Expansion">
          <Segmented value={settings.expansion} options={EXPANSIONS} disabled={locked} onChange={(expansion) => onChange({ expansion })} />
        </Row>
        <Row label="Max players" help="5–6 use the larger board">
          <Segmented value={settings.maxPlayers} options={PLAYER_COUNTS} disabled={locked} onChange={(maxPlayers) => onChange({ maxPlayers })} />
        </Row>
        <Row label="Points to win">
          <Stepper value={settings.vpToWin} min={MIN_VP_TO_WIN} max={MAX_VP_TO_WIN} disabled={locked} onChange={(vpToWin) => onChange({ vpToWin })} />
        </Row>
        <Row label="Turn timer" help="Time for each turn; discards and the robber scale with it. Starting placements always get 1 min">
          <Segmented value={settings.turnTimer} options={TIMERS} disabled={locked} onChange={(turnTimer) => onChange({ turnTimer })} />
        </Row>
        <Row label="Discard limit" help="Hands above this lose half on a 7">
          <Stepper value={settings.discardLimit} min={MIN_DISCARD_LIMIT} max={MAX_DISCARD_LIMIT} disabled={locked} onChange={(discardLimit) => onChange({ discardLimit })} />
        </Row>
        <Row label="Friendly robber" help="Robber skips players with 2 points or less">
          <Toggle value={settings.friendlyRobber} disabled={locked} onChange={(friendlyRobber) => onChange({ friendlyRobber })} />
        </Row>
        <Row label="Hidden bank" help="Hide how many cards the bank holds">
          <Toggle value={settings.hiddenBank} disabled={locked} onChange={(hiddenBank) => onChange({ hiddenBank })} />
        </Row>
        <Row label="Dice">
          <Segmented value={settings.dice} options={DICE} disabled={locked} onChange={(dice) => onChange({ dice })} />
        </Row>
      </div>
    </section>
  );
}
