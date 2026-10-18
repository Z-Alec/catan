import { useEffect, useState, type FormEvent } from 'react';
import { GameScreen } from '../game/GameScreen';
import { Lobby } from '../lobby/Lobby';
import { asRoomId, loadName, saveName } from '../net/storage';
import { useRoomConnection, type RoomSession } from '../net/useRoomConnection';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { Toast } from '../ui/Toast';

const MAX_NAME_LENGTH = 20;

function NameGate({ onName }: { onName: (name: string) => void }) {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    saveName(trimmed);
    onName(trimmed);
  };
  return (
    <div className="center-screen">
      <form className="home-card" onSubmit={submit}>
        <h1>Join the table</h1>
        <p className="tagline">Pick a name your friends will see.</p>
        <div className="home-form">
          <input autoFocus value={name} maxLength={MAX_NAME_LENGTH} placeholder="Your name" onChange={(e) => setName(e.target.value)} aria-label="Your name" />
          <button type="submit" className="btn primary big" disabled={!name.trim()}>
            Join room
          </button>
        </div>
      </form>
    </div>
  );
}

function LinkBanner({ link }: { link: RoomSession['link'] }) {
  if (link !== 'reconnecting') return null;
  return <div className="link-banner">Connection lost. Reconnecting…</div>;
}

function RoomBody({ roomId, name }: { roomId: string; name: string }) {
  const { session, send } = useRoomConnection(asRoomId(roomId), name);
  const { room, game, link, you, chat } = session;

  useEffect(() => {
    if (room) document.title = `Hexlands · ${room.status === 'lobby' ? 'Lobby' : 'Playing'}`;
  }, [room]);

  if (link === 'kicked') {
    return (
      <div className="center-screen">
        <div className="home-card">
          <h1>You left the room</h1>
          <p className="tagline">The host removed you from this game.</p>
          <a className="btn primary big" href="/">
            Back home
          </a>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="center-screen">
        <div className="loader" aria-label="Connecting" />
        <p className="muted">{link === 'reconnecting' ? 'Trying to reach the server…' : 'Joining room…'}</p>
      </div>
    );
  }

  return (
    <>
      <LinkBanner link={link} />
      {room.status !== 'lobby' && game ? (
        <ErrorBoundary>
          <GameScreen view={game.view} turnDeadline={game.turnDeadline} chat={chat} seats={room.seats} hostId={room.host} send={send} />
        </ErrorBoundary>
      ) : (
        <Lobby room={room} you={you} chat={chat} send={send} inviteUrl={`${window.location.origin}/room/${room.id}`} />
      )}
      {session.error && <Toast key={session.error.at} message={session.error.message} />}
    </>
  );
}

export function RoomPage({ roomId }: { roomId: string }) {
  const [name, setName] = useState(loadName);
  if (!name) return <NameGate onName={setName} />;
  return <RoomBody roomId={roomId} name={name} />;
}
