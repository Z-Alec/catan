import { useMemo, useState } from 'react';
import { placementHints, type ChatMessage, type ClientMessage, type GameView, type Phase, type VertexId } from '@hexlands/engine';
import { GameScreen } from '../game/GameScreen';
import { Lobby } from '../lobby/Lobby';
import { Toast } from '../ui/Toast';
import { CK_VERTICES, ckFixtureView, FIXTURE_PEOPLE, fixtureHints, fixtureRoom, fixtureView } from './fixture';

const { YOU, MIRA, TOBIAS, JUN } = FIXTURE_PEOPLE;
const TURN_SECONDS = 87;

const MAIN: Phase = { kind: 'main' };

const PHASES: Record<string, Phase> = {
  main: MAIN,
  preRoll: { kind: 'preRoll' },
  setup: { kind: 'setup', round: 1, step: 'settlement', lastVertex: null },
  setupRoad: { kind: 'setup', round: 2, step: 'road', lastVertex: 20 as VertexId },
  discard: { kind: 'discard', pending: { [YOU]: 5, [JUN]: 4 }, then: { kind: 'moveRobber', then: MAIN } },
  robber: { kind: 'moveRobber', then: MAIN },
  steal: { kind: 'steal', candidates: [MIRA, TOBIAS], then: MAIN },
  roadBuilding: { kind: 'roadBuilding', remaining: 2, then: MAIN },
  specialBuild: { kind: 'specialBuild', builder: YOU, remaining: [TOBIAS] },
  gameOver: { kind: 'gameOver', winner: YOU },
};

const CK_PHASES: Record<string, { phase: Phase; turn?: number }> = {
  main: { phase: MAIN },
  preRoll: { phase: { kind: 'preRoll' } },
  setupCity: { phase: { kind: 'setup', round: 2, step: 'city', lastVertex: null } },
  discard: { phase: { kind: 'discard', pending: { [YOU]: 10 }, then: MAIN } },
  specialBuild: { phase: { kind: 'specialBuild', builder: YOU, remaining: [TOBIAS] }, turn: 1 },
  specialBuildOther: { phase: { kind: 'specialBuild', builder: MIRA, remaining: [TOBIAS] }, turn: 3 },
  ckDiscardProgress: { phase: { kind: 'ckDiscardProgress', pending: [YOU], then: MAIN } },
  ckChooseProgress: { phase: { kind: 'ckChooseProgress', pending: [YOU, MIRA], then: MAIN } },
  ckLoseCity: { phase: { kind: 'ckLoseCity', pending: [YOU], then: MAIN } },
  ckChooseAqueduct: { phase: { kind: 'ckChooseAqueduct', pending: [YOU], then: MAIN } },
  ckPlaceMetropolis: { phase: { kind: 'ckPlaceMetropolis', player: YOU, track: 'politics', then: MAIN } },
  ckDisplacedKnight: {
    phase: { kind: 'ckDisplacedKnight', owner: YOU, from: CK_VERTICES.KNIGHT_A, knight: { level: 2, active: true, activatedOnTurn: 7, promotedOnTurn: null }, then: MAIN },
    turn: 1,
  },
  ckSpy: { phase: { kind: 'ckSpy', victim: MIRA, then: MAIN } },
  ckMasterMerchant: { phase: { kind: 'ckMasterMerchant', victim: MIRA, count: 2, then: MAIN } },
  ckGiveCards: { phase: { kind: 'ckGiveCards', to: MIRA, pending: { [YOU]: 2 }, then: MAIN }, turn: 1 },
  ckHarborOffer: { phase: { kind: 'ckHarborOffer', target: MIRA, remaining: [JUN], then: MAIN } },
  ckHarborAnswer: { phase: { kind: 'ckHarborAnswer', target: YOU, resource: 'ore', remaining: [], then: MAIN }, turn: 1 },
  ckDeserter: { phase: { kind: 'ckDeserter', victim: YOU, then: MAIN }, turn: 1 },
  ckPlaceKnight: { phase: { kind: 'ckPlaceKnight', level: 2, then: MAIN } },
  ckReplaceRoad: { phase: { kind: 'ckReplaceRoad', then: MAIN } },
  waiting: { phase: { kind: 'ckLoseCity', pending: [MIRA], then: MAIN }, turn: 1 },
  gameOver: { phase: { kind: 'gameOver', winner: YOU } },
};

const CHAT: ChatMessage[] = [
  { from: MIRA, text: 'anyone have brick?', at: 1 },
  { from: TOBIAS, text: 'nope, all in on roads 😅', at: 2 },
  { from: YOU, text: 'maybe for ore', at: 3 },
];

function describe(msg: ClientMessage): string {
  return msg.type === 'action' ? `action: ${JSON.stringify(msg.action)}` : `sent: ${msg.type}`;
}

function pickView(screen: string, phaseName: string, turn: number | null): { view: GameView; ck: boolean } {
  if (screen === 'ck') {
    const entry = CK_PHASES[phaseName] ?? CK_PHASES.main!;
    return { view: ckFixtureView(entry.phase, turn ?? entry.turn ?? 0), ck: true };
  }
  const phase = screen === 'end' ? PHASES.gameOver! : PHASES[phaseName] ?? PHASES.main!;
  return { view: fixtureView(phase, turn ?? 0), ck: false };
}

export default function DevScreen({ screen }: { screen: string }) {
  const params = new URLSearchParams(window.location.search);
  const [last, setLast] = useState<{ text: string; at: number } | null>(null);
  const [deadline] = useState(() => Date.now() + TURN_SECONDS * 1000);
  const send = (msg: ClientMessage) => setLast({ text: describe(msg), at: Date.now() });

  const phaseName = params.get('phase') ?? 'main';
  const turn = params.has('turn') ? Number(params.get('turn')) : null;
  const { view, ck } = useMemo(() => pickView(screen, phaseName, turn), [screen, phaseName, turn]);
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
      <GameScreen view={view} turnDeadline={deadline} chat={CHAT} seats={seats} hostId={YOU} send={send} hintsFor={ck ? placementHints : fixtureHints} />
      {last && <Toast key={last.at} message={last.text} />}
    </>
  );
}
