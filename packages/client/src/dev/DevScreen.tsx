import { useMemo, useState } from 'react';
import { CARDS, placementHints, type Card, type ChatMessage, type ClientMessage, type GameView, type Hand, type Phase, type VertexId } from '@hexlands/engine';
import { GameScreen } from '../game/GameScreen';
import { Lobby } from '../lobby/Lobby';
import { Toast } from '../ui/Toast';
import { CK_VERTICES, ckFixtureView, endFixtureView, FIXTURE_PEOPLE, fixtureHints, fixtureRoom, fixtureView, type EndFixtureSize } from './fixture';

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

const END_SIZES: readonly EndFixtureSize[] = [3, 4, 5, 6];

function endSize(raw: string | null): EndFixtureSize {
  return END_SIZES.find((n) => String(n) === raw) ?? 4;
}

function pickView(screen: string, phaseName: string, turn: number | null, params: URLSearchParams): { view: GameView; ck: boolean } {
  if (screen === 'end') {
    const ck = params.get('expansion') === 'ck';
    return { view: endFixtureView(ck ? 'ck' : 'base', endSize(params.get('players'))), ck };
  }
  if (screen === 'ck') {
    const entry = CK_PHASES[phaseName] ?? CK_PHASES.main!;
    return { view: ckFixtureView(entry.phase, turn ?? entry.turn ?? 0), ck: true };
  }
  const phase = PHASES[phaseName] ?? PHASES.main!;
  return { view: fixtureView(phase, turn ?? 0), ck: false };
}

function parseHand(spec: string): Hand {
  const counts = new Map(spec.split(',').map((part) => part.split(':') as [string, string]));
  return Object.fromEntries(CARDS.map((card: Card) => [card, Number(counts.get(card) ?? 0)])) as Hand;
}

function withHandParam(picked: { view: GameView; ck: boolean }, params: URLSearchParams): { view: GameView; ck: boolean } {
  const spec = params.get('hand');
  if (!spec) return picked;
  const hand = parseHand(spec);
  const cardCount = CARDS.reduce((sum, card) => sum + hand[card], 0);
  const players = picked.view.players.map((p) => (p.id === picked.view.you ? { ...p, hand, cardCount } : p));
  return { ...picked, view: { ...picked.view, players } };
}

export default function DevScreen({ screen }: { screen: string }) {
  const params = new URLSearchParams(window.location.search);
  const [last, setLast] = useState<{ text: string; at: number } | null>(null);
  const [deadline] = useState(() => Date.now() + TURN_SECONDS * 1000);
  const send = (msg: ClientMessage) => setLast({ text: describe(msg), at: Date.now() });

  const phaseName = params.get('phase') ?? 'main';
  const turn = params.has('turn') ? Number(params.get('turn')) : null;
  const search = window.location.search;
  const { view, ck } = useMemo(() => withHandParam(pickView(screen, phaseName, turn, new URLSearchParams(search)), new URLSearchParams(search)), [screen, phaseName, turn, search]);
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
  const seated = new Set(room.seats.map((s) => s.id));
  const seats = [...room.seats, ...view.players.filter((p) => !seated.has(p.id)).map((p) => ({ id: p.id, name: p.name, color: p.color, connected: true }))];
  return (
    <>
      <GameScreen view={view} turnDeadline={deadline} chat={CHAT} seats={seats} hostId={YOU} send={send} hintsFor={ck ? placementHints : fixtureHints} />
      {last && <Toast key={last.at} message={last.text} />}
    </>
  );
}
