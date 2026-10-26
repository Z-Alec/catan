import { describe, expect, it } from 'vitest';
import { emptyHand } from './cards.js';
import { act, current, emptyMainPhase, seatOf } from './testing.js';
import { autoAct, turnSeconds } from './timeout.js';
import { topology } from './topology.js';
import { viewFor } from './view.js';
import type { GameState, Phase, PlayerId, TurnTimer } from './types.js';

const topo = topology('standard');

function robberyGame() {
  let state: GameState = { ...emptyMainPhase(3, 30), phase: { kind: 'moveRobber', then: { kind: 'main' } } };
  const [thief, victim, bystander] = state.order as [PlayerId, PlayerId, PlayerId];
  const tile = state.board.tiles.find((t) => t.id !== state.robber)!.id;
  seatOf(state, victim).settlements = [topo.tileVertices[tile]![0]!];
  seatOf(state, victim).hand = { ...emptyHand(), ore: 1 };
  seatOf(state, thief).devCards = [{ card: 'knight', boughtOnTurn: 0 }];
  state = act(state, thief, { type: 'moveRobber', tile });
  return { state, thief, victim, bystander };
}

describe('viewFor', () => {
  it('shows your own hand and dev cards but only counts for others', () => {
    const { state, thief, victim } = robberyGame();
    const view = viewFor(state, thief);
    const me = view.players.find((p) => p.id === thief)!;
    const them = view.players.find((p) => p.id === victim)!;
    expect(me.hand?.ore).toBe(1);
    expect(me.devCards).toEqual([{ card: 'knight', boughtOnTurn: 0 }]);
    expect(me.vp).toBe(0);
    expect(them).toMatchObject({ hand: null, devCards: null, cardCount: 0, vp: null, publicVp: 1 });
    expect(view.players.find((p) => p.id === thief)!.devCardCount).toBe(1);
  });

  it('tells only the thief and the victim which card was stolen', () => {
    const { state, thief, victim, bystander } = robberyGame();
    const stolen = (viewer: PlayerId | null) =>
      viewFor(state, viewer).log.flatMap(({ event }) => (event.type === 'stole' ? [event.card] : []));
    expect(stolen(thief)).toEqual(['ore']);
    expect(stolen(victim)).toEqual(['ore']);
    expect(stolen(bystander)).toEqual([null]);
    expect(stolen(null)).toEqual([null]);
  });

  it('gives spectators public information only', () => {
    const { state } = robberyGame();
    const view = viewFor(state, null);
    expect(view.you).toBeNull();
    for (const p of view.players) expect(p).toMatchObject({ hand: null, devCards: null, vp: null });
    expect(JSON.stringify(view)).not.toMatch(/"seed"|"devDeck"|"balancedDiceDeck"/);
    expect(view.devDeckCount).toBe(state.devDeck.length);
  });

  it('hides the bank contents when hiddenBank is on, but not its size', () => {
    const open = emptyMainPhase(3, 1);
    const hidden = emptyMainPhase(3, 1, { hiddenBank: true });
    expect(viewFor(open, null).bank).toEqual(open.bank);
    expect(viewFor(hidden, null).bank).toBeNull();
    expect(viewFor(hidden, null).bankCardCount).toBe(95);
  });

  it('reveals stats and everyone’s points only once the game is over', () => {
    const state = emptyMainPhase(3, 1);
    expect(viewFor(state, null).stats).toBeNull();
    const winner = current(state);
    const over: GameState = { ...state, phase: { kind: 'gameOver', winner } };
    const view = viewFor(over, null);
    expect(view.stats).toEqual(state.stats);
    for (const p of view.players) expect(p.vp).toBe(0);
  });
});

describe('turn timer', () => {
  it('has no deadline when the timer is off or the game is over', () => {
    expect(turnSeconds(emptyMainPhase(3, 1, { turnTimer: 'off' }))).toBeNull();
    const state = emptyMainPhase(3, 1);
    expect(turnSeconds({ ...state, phase: { kind: 'gameOver', winner: current(state) } })).toBeNull();
  });

  const secondsAt = (turnTimer: TurnTimer, phase: Phase) => turnSeconds({ ...emptyMainPhase(3, 1, { turnTimer }), phase });

  it('gives the main turn the preset and derives discards from it', () => {
    const discard: Phase = { kind: 'discard', pending: {}, then: { kind: 'main' } };
    expect(secondsAt(60, { kind: 'main' })).toBe(60);
    expect(secondsAt(120, { kind: 'preRoll' })).toBe(120);
    expect(secondsAt(120, discard)).toBe(60);
    expect(secondsAt(15, discard)).toBe(15);
  });

  it('gives every initial placement a full minute whatever the preset', () => {
    const settlement: Phase = { kind: 'setup', round: 1, step: 'settlement', lastVertex: null };
    const road: Phase = { kind: 'setup', round: 2, step: 'road', lastVertex: null };
    for (const turnTimer of [15, 30, 60, 120] as const) {
      expect(secondsAt(turnTimer, settlement)).toBe(60);
      expect(secondsAt(turnTimer, road)).toBe(60);
    }
  });
});

describe('autoAct', () => {
  it('discards for everyone still pending in one go', () => {
    const state = emptyMainPhase(3, 2);
    const [a, b] = state.order as [PlayerId, PlayerId];
    seatOf(state, a).hand = { ...emptyHand(), brick: 8 };
    seatOf(state, b).hand = { ...emptyHand(), ore: 10 };
    const discarding: GameState = {
      ...state,
      phase: { kind: 'discard', pending: { [a]: 4, [b]: 5 }, then: { kind: 'moveRobber', then: { kind: 'main' } } },
    };
    const { state: after } = autoAct(discarding, 0);
    expect(seatOf(after, a).hand.brick).toBe(4);
    expect(seatOf(after, b).hand.ore).toBe(5);
    expect(after.phase.kind).toBe('moveRobber');
  });

  it('ends an idle main phase and marks it as automatic', () => {
    const state = emptyMainPhase(3, 2);
    const idle = current(state);
    const { state: after, actor } = autoAct(state, 5);
    expect(actor).toBe(idle);
    expect(current(after)).not.toBe(idle);
    expect(after.log.at(-1)).toEqual({ turn: 1, at: 5, event: { type: 'turnEnded', player: idle, auto: true } });
  });

  it('moves the robber and steals in one step', () => {
    const state: GameState = { ...emptyMainPhase(3, 2), phase: { kind: 'moveRobber', then: { kind: 'main' } } };
    const after = autoAct(state, 0).state;
    expect(after.robber).not.toBe(state.robber);
    expect(after.phase.kind).toBe('main');
  });
});
