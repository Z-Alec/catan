import { useState } from 'react';
import type { Settings } from '@hexlands/engine';
import { navigate } from '../router';
import { Modal } from '../ui/Modal';
import { setPrefs, usePrefs } from '../ui/prefs';
import { play } from '../ui/sound';

type Open = 'closed' | 'menu' | 'settings' | 'leave';

const TIMER_LABEL: Record<Settings['turnTimer'], string> = { off: 'Off', slow: 'Slow', normal: 'Normal', fast: 'Fast' };

export const SHORTCUTS: [string, string][] = [
  ['Space', 'Roll the dice, or end your turn'],
  ['Esc', 'Cancel building or close trade'],
  ['M', 'Mute or unmute'],
  ['↑ / ↓', 'Volume up or down'],
  ['F', 'Fullscreen'],
];

export function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

function GameInfo({ settings, players }: { settings: Settings; players: number }) {
  const rows: [string, string][] = [
    ['Points to win', String(settings.vpToWin)],
    ['Discard limit', String(settings.discardLimit)],
    ['Turn timer', TIMER_LABEL[settings.turnTimer]],
    ['Expansion', settings.expansion === 'ck' ? 'Cities & Knights' : 'Base'],
    ['Players', String(players)],
    ['Dice', settings.dice === 'balanced' ? 'Balanced' : 'Random'],
    ['Friendly robber', settings.friendlyRobber ? 'On' : 'Off'],
    ['Bank cards', settings.hiddenBank ? 'Hidden' : 'Shown'],
  ];
  return (
    <dl className="info-grid">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function SettingsDialog({ settings, players, onClose }: { settings: Settings; players: number; onClose: () => void }) {
  const p = usePrefs();
  return (
    <Modal title="Settings" onClose={onClose} wide>
      <section className="menu-section">
        <h3>Sound</h3>
        <label className="menu-row">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={p.volume}
            onChange={(e) => setPrefs({ volume: Number(e.target.value), muted: false })}
            onPointerUp={() => play('card')}
            aria-label="Volume"
          />
          <b className="menu-value">{p.muted ? 'Muted' : p.volume}</b>
        </label>
        <label className="menu-row">
          <span>Mute all sounds</span>
          <input type="checkbox" checked={p.muted} onChange={(e) => setPrefs({ muted: e.target.checked })} />
        </label>
      </section>
      <section className="menu-section">
        <h3>Controls</h3>
        <label className="menu-row">
          <span>Keyboard shortcuts</span>
          <input type="checkbox" checked={p.shortcuts} onChange={(e) => setPrefs({ shortcuts: e.target.checked })} />
        </label>
        <dl className={`info-grid keys${p.shortcuts ? '' : ' off'}`}>
          {SHORTCUTS.map(([key, what]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="menu-section">
        <h3>Game info</h3>
        <GameInfo settings={settings} players={players} />
      </section>
    </Modal>
  );
}

export function GameMenu({ settings, players }: { settings: Settings; players: number }) {
  const [open, setOpen] = useState<Open>('closed');
  const close = () => setOpen('closed');
  return (
    <div className="game-menu">
      <button
        type="button"
        className="menu-gear"
        aria-label="Game menu"
        aria-expanded={open === 'menu'}
        onClick={() => setOpen(open === 'menu' ? 'closed' : 'menu')}
      >
        <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />
        </svg>
      </button>
      {open === 'menu' && (
        <ul className="menu-list" role="menu">
          <li>
            <button type="button" role="menuitem" onClick={() => setOpen('settings')}>
              Settings
            </button>
          </li>
          <li>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                toggleFullscreen();
                close();
              }}
            >
              Fullscreen
            </button>
          </li>
          <li>
            <button type="button" role="menuitem" className="danger" onClick={() => setOpen('leave')}>
              Leave game
            </button>
          </li>
        </ul>
      )}
      {open === 'settings' && <SettingsDialog settings={settings} players={players} onClose={close} />}
      {open === 'leave' && (
        <Modal
          title="Leave the game?"
          onClose={close}
          actions={
            <>
              <button type="button" className="btn" onClick={close}>
                Stay
              </button>
              <button type="button" className="btn primary" onClick={() => navigate('/')}>
                Leave
              </button>
            </>
          }
        >
          <p className="modal-lead">Your seat stays open. Open the invite link again to come back. While you are away, the turn timer plays for you.</p>
        </Modal>
      )}
    </div>
  );
}
