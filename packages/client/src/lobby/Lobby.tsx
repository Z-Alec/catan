import { useState } from 'react';
import { PLAYER_COLORS, type ChatMessage, type PlayerId, type RoomView } from '@hexlands/engine';
import type { Send } from '../net/useRoomConnection';
import { Chat } from '../ui/Chat';
import { PLAYER_HEX } from '../ui/palette';
import { peopleFromSeats } from '../ui/people';
import { SettingsPanel } from './SettingsPanel';

const MIN_PLAYERS_TO_START = 3;
const COPIED_MS = 1600;

function InviteLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), COPIED_MS);
  };
  return (
    <div className="invite">
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
      <button type="button" className="btn primary" onClick={copy}>
        {copied ? 'Copied!' : 'Copy invite link'}
      </button>
    </div>
  );
}

export function Lobby({
  room,
  you,
  chat,
  send,
  inviteUrl,
}: {
  room: RoomView;
  you: PlayerId | null;
  chat: ChatMessage[];
  send: Send;
  inviteUrl: string;
}) {
  const isHost = you === room.host;
  const people = peopleFromSeats(room.seats);
  const taken = new Set(room.seats.filter((s) => s.id !== you).map((s) => s.color));
  const mine = room.seats.find((s) => s.id === you);
  const openSeats = Math.max(0, room.settings.maxPlayers - room.seats.length);
  const canStart = isHost && room.seats.length >= MIN_PLAYERS_TO_START;

  return (
    <div className="lobby">
      <header className="lobby-header">
        <a className="brand" href="/">
          <svg width={30} height={30} viewBox="0 0 32 32" aria-hidden>
            <polygon points="16,2 29,9.5 29,22.5 16,30 3,22.5 3,9.5" fill="#d9a441" stroke="#573a12" strokeWidth={2} />
            <path d="M10 20l4-7 3 4 2-3 4 6z" fill="#7a5a2a" />
          </svg>
          Hexlands
        </a>
        <span className="muted">Private room · {room.id}</span>
      </header>

      <div className="lobby-grid">
        <section className="panel seats">
          <header className="panel-title">
            Players <span className="muted">{room.seats.length}/{room.settings.maxPlayers}</span>
          </header>
          <ul className="seat-list">
            {room.seats.map((seat) => (
              <li key={seat.id} className={`seat${seat.connected ? '' : ' offline'}`} style={{ '--player': PLAYER_HEX[seat.color] }}>
                <span className="swatch" />
                <span className="name">
                  {seat.name}
                  {seat.id === you && <em> (you)</em>}
                </span>
                {seat.id === room.host && <span className="tag">host</span>}
                {!seat.connected && <span className="tag dim">offline</span>}
                {isHost && seat.id !== you && (
                  <button type="button" className="icon-btn" title={`Kick ${seat.name}`} onClick={() => send({ type: 'kick', player: seat.id })}>
                    ×
                  </button>
                )}
              </li>
            ))}
            {Array.from({ length: openSeats }, (_, i) => (
              <li key={`open-${i}`} className="seat open">
                <span className="swatch" />
                <span className="name muted">Waiting for a friend…</span>
              </li>
            ))}
          </ul>

          {mine && (
            <div className="color-picker">
              <span className="setting-label">Your color</span>
              <div className="swatches">
                {PLAYER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`color-swatch${mine.color === c ? ' on' : ''}`}
                    style={{ '--player': PLAYER_HEX[c] }}
                    disabled={taken.has(c)}
                    title={taken.has(c) ? `${c} is taken` : c}
                    aria-label={c}
                    onClick={() => send({ type: 'pickColor', color: c })}
                  />
                ))}
              </div>
            </div>
          )}

          <InviteLink url={inviteUrl} />

          <div className="start-row">
            {isHost ? (
              <button type="button" className="btn primary big" disabled={!canStart} onClick={() => send({ type: 'start' })}>
                Start game
              </button>
            ) : (
              <span className="muted">Waiting for the host to start…</span>
            )}
            {isHost && !canStart && <small className="muted">Invite at least two friends to start</small>}
          </div>
        </section>

        <SettingsPanel settings={room.settings} editable={isHost} onChange={(settings) => send({ type: 'updateSettings', settings })} />

        <Chat messages={chat} people={people} onSend={(text) => send({ type: 'chat', text })} />
      </div>
    </div>
  );
}
