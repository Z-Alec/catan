import { useMemo, useState } from 'react';
import type { ChatMessage, ClientMessage, Phase, VertexId } from '@hexlands/engine';
import { GameScreen } from '../game/GameScreen';
import { Lobby } from '../lobby/Lobby';
import { Toast } from '../ui/Toast';
import { FIXTURE_PEOPLE, fixtureHints, fixtureRoom, fixtureView } from './fixture';

const { YOU, MIRA, TOBIAS, JUN } = FIXTURE_PEOPLE;
const TURN_SECONDS = 87;

const PHASES: Record<string, Phase> = {
  main: { kind: 'main' },
  preRoll: { kind: 'preRoll' },
  setup: { kind: 'setup', round: 1, step: 'settlement', lastVertex: null },
  setupRoad: { kind: 'setup', round: 2, step: 'road', lastVertex: 20 as VertexId },
  discard: { kind: 'discard', pending: { [YOU]: 5, [JUN]: 4 }, then: { kind: 'moveRobber', then: { kind: 'main' } } },
  robber: { kind: 'moveRobber', then: { kind: 'main' } },
  steal: { kind: 'steal', candidates: [MIRA, TOBIAS], then: { kind: 'main' } },
  roadBuilding: { kind: 'roadBuilding', remaining: 2, then: { kind: 'main' } },
  gameOver: { kind: 'gameOver', winner: YOU },
};

const CHAT: ChatMessage[] = [
  { from: MIRA, text: 'anyone have brick?', at: 1 },
  { from: TOBIAS, text: 'nope, all in on roads 😅', at: 2 },
  { from: YOU, text: 'maybe for ore', at: 3 },
];

function describe(msg: ClientMessage): string {
  return msg.type === 'action' ? `action: ${JSON.stringify(msg.action)}` : `sent: ${msg.type}`;
}

export default function DevScreen({ screen }: { screen: string }) {
  const params = new URLSearchParams(window.location.search);
  const [last, setLast] = useState<{ text: string; at: number } | null>(null);
  const [deadline] = useState(() => Date.now() + TURN_SECONDS * 1000);
  const send = (msg: ClientMessage) => setLast({ text: describe(msg), at: Date.now() });

  const phaseName = screen === 'end' ? 'gameOver' : params.get('phase') ?? 'main';
  const activeIndex = Number(params.get('turn') ?? 0);
  const view = useMemo(() => fixtureView(PHASES[phaseName] ?? PHASES.main, activeIndex), [phaseName, activeIndex]);
  if (screen === 'lobby') {
    const room = fixtureRoom(params.has('guest') ? MIRA : YOU);
    return (
      <>
        <Lobby room={room} you={YOU} chat={CHAT} send={send} inviteUrl={`${window.location.origin}/room/${room.id}`} />
        {last && <Toast key={last.at} message={last.text} />}
      </>
    );
  }

  const room = fixtureRoom(YOU);
  const seats = [...room.seats, { id: JUN, name: 'Jun', color: 'white' as const, connected: true }];
  return (
    <>
      <GameScreen
        view={view}
        turnDeadline={deadline}
        chat={CHAT}
        seats={seats}
        hostId={YOU}
        send={send}
        hintsFor={fixtureHints}
      />
      {last && <Toast key={last.at} message={last.text} />}
    </>
  );
}
