import type { GameView, PlayerColor, PlayerId, Seat } from '@hexlands/engine';
import { PLAYER_INK } from './palette';

export type People = ReadonlyMap<PlayerId, { name: string; color: PlayerColor }>;

export function peopleFromSeats(seats: Seat[]): People {
  return new Map(seats.map((s) => [s.id, { name: s.name, color: s.color }]));
}

export function peopleFromView(view: GameView): People {
  return new Map(view.players.map((p) => [p.id, { name: p.name, color: p.color }]));
}

export function PlayerName({ id, people }: { id: PlayerId; people: People }) {
  const person = people.get(id);
  if (!person) return <span className="player-name">Someone</span>;
  return (
    <span className="player-name" style={{ color: PLAYER_INK[person.color] }}>
      {person.name}
    </span>
  );
}
