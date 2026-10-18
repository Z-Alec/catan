import { useState, type FormEvent } from 'react';
import { navigate } from '../router';
import { loadName, saveName } from '../net/storage';
import { HeroArt } from './HeroArt';

const MAX_NAME_LENGTH = 20;

async function createRoom(): Promise<string> {
  const res = await fetch('/api/rooms', { method: 'POST' });
  if (!res.ok) throw new Error(`Server said ${res.status}`);
  const body: unknown = await res.json();
  if (typeof body === 'object' && body !== null && 'id' in body && typeof body.id === 'string') return body.id;
  throw new Error('Server sent an unexpected reply');
}

function roomFromInput(raw: string): string | null {
  const match = /(?:\/room\/)?([\w-]{3,})\/?$/.exec(raw.trim());
  return match?.[1] ?? null;
}

export function Home() {
  const [name, setName] = useState(loadName);
  const [join, setJoin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim();

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    saveName(trimmed);
    setBusy(true);
    setError(null);
    try {
      navigate(`/room/${await createRoom()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create a room');
      setBusy(false);
    }
  };

  const joinRoom = (e: FormEvent) => {
    e.preventDefault();
    const id = roomFromInput(join);
    if (!id || !trimmed) return;
    saveName(trimmed);
    navigate(`/room/${id}`);
  };

  return (
    <div className="home">
      <HeroArt />
      <div className="home-card">
        <h1>Hexlands</h1>
        <p className="tagline">Trade, build and race your friends across a hex island.</p>
        <form onSubmit={create} className="home-form">
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            autoFocus
            value={name}
            maxLength={MAX_NAME_LENGTH}
            placeholder="e.g. Sam"
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn primary big" disabled={!trimmed || busy}>
            {busy ? 'Creating…' : 'Create private room'}
          </button>
          {error && <p className="error">{error}</p>}
        </form>
        <form onSubmit={joinRoom} className="join-form">
          <input value={join} placeholder="Paste an invite link" onChange={(e) => setJoin(e.target.value)} aria-label="Invite link" />
          <button type="submit" className="btn" disabled={!roomFromInput(join) || !trimmed}>
            Join
          </button>
        </form>
      </div>
    </div>
  );
}
