import { describe, expect, it } from 'vitest';
import type {
  Action,
  ActionResult,
  ClientMessage,
  GameState,
  GameView,
  PlayerId,
  RoomId,
  ServerMessage,
  SessionToken,
  Settings,
} from '@hexlands/engine';
import {
  OFFLINE_GRACE_MS,
  ABANDONED_AFTER_MS,
  CHAT_HISTORY,
  createRoom,
  disconnect,
  expireTurn,
  handle,
  isAbandoned,
  type ConnId,
  type Engine,
  type Outbound,
  type Room,
  type RoomEnv,
} from './room.js';

const SETTINGS: Settings = {
  expansion: 'base',
  maxPlayers: 4,
  vpToWin: 10,
  turnTimer: 60,
  discardLimit: 7,
  friendlyRobber: false,
  hiddenBank: false,
  dice: 'random',
};

const TURN_SECONDS = 60;

interface FakeGame {
  phase: GameState['phase'];
  moves: number;
  order: PlayerId[];
  turnIndex: number;
}

interface FakeView {
  you: PlayerId | null;
  moves: number;
}

const asGame = (game: FakeGame) => game as unknown as GameState;
const asFake = (state: GameState) => state as unknown as FakeGame;

function fakeEngine(seconds: number | null = TURN_SECONDS) {
  const calls = { autoAct: 0 };
  const engine: Engine = {
    createGame: (_settings, players) => asGame({ phase: { kind: 'main' }, moves: 0, order: players.map((p) => p.id), turnIndex: 0 }),
    applyAction: (state: GameState, _player: PlayerId, action: Action): ActionResult => {
      const game = asFake(state);
      if (action.type === 'skip') {
        const builder = game.order[1]!;
        return { ok: true, state: asGame({ ...game, phase: { kind: 'specialBuild', builder, remaining: [] } }), events: [] };
      }
      if (action.type === 'endTurn') return { ok: true, state: asGame({ ...game, moves: game.moves + 1 }), events: [] };
      if (action.type === 'buyDev') {
        return { ok: true, state: asGame({ ...game, phase: { kind: 'gameOver', winner: 'p1' as PlayerId } }), events: [] };
      }
      return { ok: false, error: 'Not now' };
    },
    viewFor: (state, player) => ({ you: player, moves: asFake(state).moves }) satisfies FakeView as unknown as GameView,
    autoAct: (state) => {
      calls.autoAct += 1;
      const game = asFake(state);
      return { state: asGame({ ...game, moves: game.moves + 1 }), actor: 'p1' as PlayerId };
    },
    turnSeconds: () => seconds,
  };
  return { engine, calls };
}

function harness(minPlayers = 3, seconds: number | null = TURN_SECONDS) {
  const { engine, calls } = fakeEngine(seconds);
  let counter = 0;
  const env: RoomEnv = {
    engine,
    now: 1_000,
    minPlayers,
    newToken: () => `t${++counter}` as SessionToken,
    newPlayerId: () => `p${++counter}` as PlayerId,
    newSeed: () => 42,
  };
  let room: Room = createRoom('room1' as RoomId, SETTINGS, env.now);
  let last: Outbound[] = [];

  const apply = (step: { room: Room; out: Outbound[] }) => {
    room = step.room;
    last = step.out;
    return step.out;
  };
  const send = (conn: string, msg: ClientMessage) => apply(handle(room, conn as ConnId, msg, env));
  const join = (conn: string, name: string, token: SessionToken | null = null) => {
    send(conn, { type: 'join', room: room.id, name, token });
    const joined = to(conn).find((m) => m.type === 'joined');
    if (joined?.type !== 'joined') throw new Error(`join failed: ${JSON.stringify(to(conn))}`);
    return joined;
  };
  const to = (conn: string): ServerMessage[] => last.filter((o) => o.to === conn).map((o) => o.msg);

  return {
    env,
    calls,
    get room() {
      return room;
    },
    send,
    join,
    to,
    drop: (conn: string) => apply(disconnect(room, conn as ConnId, env)),
    expire: () => apply(expireTurn(room, env)),
    seatOf: (id: PlayerId) => room.seats.find((s) => s.id === id),
  };
}

function seated(count: number, minPlayers = 3) {
  const h = harness(minPlayers);
  const ids = Array.from({ length: count }, (_, i) => h.join(`c${i + 1}`, `Player ${i + 1}`));
  return { h, ids };
}

function started(count = 3) {
  const { h, ids } = seated(count);
  h.send('c1', { type: 'start' });
  return { h, ids };
}

const views = (messages: ServerMessage[]) =>
  messages.flatMap((m) => (m.type === 'game' ? [m.view as unknown as FakeView] : []));

describe('joining the lobby', () => {
  it('seats the first joiner as host and tells everyone about later joiners', () => {
    const h = harness();
    const alice = h.join('c1', 'Alice');
    expect(alice.room.host).toBe(alice.you);
    expect(alice.room.seats).toEqual([{ id: alice.you, name: 'Alice', color: 'red', connected: true }]);

    const bob = h.join('c2', 'Bob');
    expect(bob.room.seats.map((s) => s.name)).toEqual(['Alice', 'Bob']);
    expect(h.to('c1')).toEqual([{ type: 'room', room: bob.room }]);
  });

  it('rejects a second join on the same connection', () => {
    const h = harness();
    h.join('c1', 'Alice');
    h.send('c1', { type: 'join', room: h.room.id, name: 'Again', token: null });
    expect(h.to('c1')).toEqual([{ type: 'error', message: 'Already joined' }]);
  });

  it('requires a join before anything else', () => {
    const h = harness();
    h.send('c1', { type: 'chat', text: 'hi' });
    expect(h.to('c1')).toEqual([{ type: 'error', message: 'Join a room first' }]);
  });
});

describe('colors', () => {
  it('auto-assigns a free color to each joiner', () => {
    const { h } = seated(4);
    const colors = h.room.seats.map((s) => s.color);
    expect(new Set(colors).size).toBe(4);
  });

  it('refuses a color someone else holds and allows a free one', () => {
    const { h, ids } = seated(2);
    h.send('c2', { type: 'pickColor', color: 'red' });
    expect(h.to('c2')).toEqual([{ type: 'error', message: 'That color is taken' }]);
    expect(h.to('c1')).toEqual([]);

    h.send('c2', { type: 'pickColor', color: 'purple' });
    expect(h.seatOf(ids[1]!.you)?.color).toBe('purple');
    expect(h.to('c1').map((m) => m.type)).toEqual(['room']);
  });

  it('frees the old color after a change', () => {
    const { h } = seated(2);
    h.send('c1', { type: 'pickColor', color: 'green' });
    h.send('c2', { type: 'pickColor', color: 'red' });
    expect(h.room.seats.map((s) => s.color)).toEqual(['green', 'red']);
  });
});

describe('host', () => {
  it('passes to the next seat when the host leaves the lobby', () => {
    const { h, ids } = seated(3);
    h.drop('c1');
    expect(h.room.host).toBe(ids[1]!.you);
    const update = h.to('c2')[0];
    expect(update?.type === 'room' && update.room.host).toBe(ids[1]!.you);
    expect(h.seatOf(ids[0]!.you)?.connected).toBe(false);
  });

  it('is the only one who can change settings', () => {
    const { h } = seated(2);
    h.send('c2', { type: 'updateSettings', settings: { vpToWin: 12 } });
    expect(h.to('c2')).toEqual([{ type: 'error', message: 'Only the host can do that' }]);

    h.send('c1', { type: 'updateSettings', settings: { vpToWin: 12 } });
    expect(h.room.settings.vpToWin).toBe(12);
  });

  it('moves points to win to the chosen expansion default unless the host sets them too', () => {
    const { h } = seated(3);
    h.send('c1', { type: 'updateSettings', settings: { expansion: 'ck' } });
    expect(h.room.settings).toMatchObject({ expansion: 'ck', vpToWin: 13 });

    h.send('c1', { type: 'updateSettings', settings: { vpToWin: 15 } });
    h.send('c1', { type: 'updateSettings', settings: { expansion: 'ck' } });
    expect(h.room.settings.vpToWin).toBe(15);

    h.send('c1', { type: 'updateSettings', settings: { expansion: 'base' } });
    expect(h.room.settings.vpToWin).toBe(10);

    h.send('c1', { type: 'updateSettings', settings: { expansion: 'ck', vpToWin: 11 } });
    expect(h.room.settings).toMatchObject({ expansion: 'ck', vpToWin: 11 });
  });

  it('cannot shrink the table below the seated count', () => {
    const { h } = seated(4);
    h.send('c1', { type: 'updateSettings', settings: { maxPlayers: 3 } });
    expect(h.to('c1')).toEqual([{ type: 'error', message: 'More players are seated than that' }]);
  });

  it('kicks a player, who gets told and loses the seat', () => {
    const { h, ids } = seated(3);
    const bob = ids[1]!.you;
    h.send('c2', { type: 'kick', player: ids[2]!.you });
    expect(h.to('c2')).toEqual([{ type: 'error', message: 'Only the host can do that' }]);

    h.send('c1', { type: 'kick', player: bob });
    expect(h.to('c2')).toEqual([{ type: 'kicked' }]);
    expect(h.seatOf(bob)).toBeUndefined();
    expect(h.to('c3').map((m) => m.type)).toEqual(['room']);

    h.send('c2', { type: 'chat', text: 'still here?' });
    expect(h.to('c2')).toEqual([{ type: 'error', message: 'Join a room first' }]);
  });
});

describe('starting', () => {
  it('needs the minimum player count', () => {
    const { h } = seated(2);
    h.send('c1', { type: 'start' });
    expect(h.to('c1')).toEqual([{ type: 'error', message: 'Need at least 3 players' }]);
    expect(h.room.status).toBe('lobby');
  });

  it('allows two players when the minimum is lowered', () => {
    const { h } = seated(2, 2);
    h.send('c1', { type: 'start' });
    expect(h.room.status).toBe('playing');
  });

  it('only lets the host start', () => {
    const { h } = seated(3);
    h.send('c2', { type: 'start' });
    expect(h.to('c2')).toEqual([{ type: 'error', message: 'Only the host can do that' }]);
  });
});

describe('reconnecting', () => {
  it('reclaims the same seat mid-game with the session token', () => {
    const { h, ids } = started();
    const bob = ids[1]!;
    h.drop('c2');
    expect(h.seatOf(bob.you)?.connected).toBe(false);

    const again = h.join('c9', 'Ignored name', bob.token);
    expect(again.you).toBe(bob.you);
    expect(again.token).toBe(bob.token);
    expect(h.room.seats).toHaveLength(3);
    expect(h.seatOf(bob.you)?.connected).toBe(true);
    expect(views(h.to('c9'))).toEqual([{ you: bob.you, moves: 0 }]);
  });

  it('gives a new seat in the lobby for an unknown token', () => {
    const { h } = seated(1);
    const stranger = h.join('c2', 'Stranger', 'forged' as SessionToken);
    expect(stranger.token).not.toBe('forged');
    expect(h.room.seats).toHaveLength(2);
  });

  it('ignores a second disconnect for the same connection', () => {
    const { h } = seated(2);
    h.drop('c2');
    const before = h.room;
    expect(h.drop('c2')).toEqual([]);
    expect(h.room).toBe(before);
  });
});

describe('spectators', () => {
  it('watch after the game starts without taking a seat', () => {
    const { h } = started();
    const late = h.join('c9', 'Late');
    expect(h.room.seats).toHaveLength(3);
    expect(late.room.seats.some((s) => s.id === late.you)).toBe(false);
    expect(views(h.to('c9'))).toEqual([{ you: null, moves: 0 }]);
  });

  it('cannot act', () => {
    const { h } = started();
    h.join('c9', 'Late');
    h.send('c9', { type: 'action', action: { type: 'endTurn' } });
    expect(h.to('c9')).toEqual([{ type: 'error', message: 'Spectators cannot play' }]);
  });

  it('watch when the lobby is full', () => {
    const { h } = seated(4);
    const fifth = h.join('c5', 'Fifth');
    expect(h.room.seats).toHaveLength(4);
    expect(fifth.room.seats.some((s) => s.id === fifth.you)).toBe(false);
  });
});

describe('game messages', () => {
  it('sends each player their own view and spectators the public view', () => {
    const { h, ids } = started();
    h.join('c9', 'Watcher');
    h.send('c2', { type: 'action', action: { type: 'endTurn' } });

    ids.forEach((id, i) => expect(views(h.to(`c${i + 1}`))).toEqual([{ you: id.you, moves: 1 }]));
    expect(views(h.to('c9'))).toEqual([{ you: null, moves: 1 }]);
  });

  it('includes the turn deadline', () => {
    const { h } = started();
    const game = h.to('c1').find((m) => m.type === 'game');
    expect(game?.type === 'game' && game.turnDeadline).toBe(h.env.now + TURN_SECONDS * 1000);
  });

  it('sends engine errors only to the sender', () => {
    const { h } = started();
    h.send('c1', { type: 'action', action: { type: 'roll' } });
    expect(h.to('c1')).toEqual([{ type: 'error', message: 'Not now' }]);
    expect(h.to('c2')).toEqual([]);
  });

  it('ends the room at game over and lets the host return everyone to the lobby', () => {
    const { h, ids } = started();
    h.send('c1', { type: 'action', action: { type: 'buyDev' } });
    expect(h.room.status).toBe('ended');
    expect(h.room.turnDeadline).toBeNull();

    h.send('c2', { type: 'backToLobby' });
    expect(h.to('c2')).toEqual([{ type: 'error', message: 'Only the host can do that' }]);

    h.send('c1', { type: 'backToLobby' });
    expect(h.room.status).toBe('lobby');
    expect(h.room.game).toBeNull();
    expect(h.room.seats.map((s) => s.id)).toEqual(ids.map((i) => i.you));
  });
});

describe('turn timer', () => {
  it('calls autoAct once the deadline passes and broadcasts the result', () => {
    const { h } = started();
    expect(h.expire()).toEqual([]);
    expect(h.calls.autoAct).toBe(0);

    h.env.now += TURN_SECONDS * 1000;
    h.expire();
    expect(h.calls.autoAct).toBe(1);
    expect(views(h.to('c3'))).toEqual([{ you: h.room.seats[2]!.id, moves: 1 }]);
    expect(h.room.turnDeadline).toBe(h.env.now + TURN_SECONDS * 1000);
  });

  it('does nothing for a stale timer after the game ended', () => {
    const { h } = started();
    h.send('c1', { type: 'action', action: { type: 'buyDev' } });
    h.env.now += TURN_SECONDS * 1000;
    expect(h.expire()).toEqual([]);
    expect(h.calls.autoAct).toBe(0);
  });
});

describe('offline player with the timer off', () => {
  function untimed() {
    const h = harness(3, null);
    const ids = ['Ann', 'Bob', 'Cy'].map((name, i) => h.join(`c${i + 1}`, name));
    h.send('c1', { type: 'start' });
    return { h, ids };
  }

  it('has no deadline while everyone is online', () => {
    const { h } = untimed();
    expect(h.room.turnDeadline).toBeNull();
  });

  it('gives the awaited player a grace period, then plays for them', () => {
    const { h } = untimed();
    h.drop('c1');
    expect(h.room.turnDeadline).toBe(h.env.now + OFFLINE_GRACE_MS);
    const game = h.to('c2').find((m) => m.type === 'game');
    expect(game?.type === 'game' && game.turnDeadline).toBe(h.env.now + OFFLINE_GRACE_MS);

    h.env.now += OFFLINE_GRACE_MS;
    h.expire();
    expect(h.calls.autoAct).toBe(1);
  });

  it('clears the grace deadline when the player comes back', () => {
    const { h, ids } = untimed();
    h.drop('c1');
    h.join('c9', 'Ann', ids[0]!.token);
    expect(h.room.turnDeadline).toBeNull();
  });

  it('waits on an offline player who must act out of turn', () => {
    const { h } = untimed();
    h.send('c1', { type: 'action', action: { type: 'skip' } });
    h.drop('c2');
    expect(h.room.turnDeadline).toBe(h.env.now + OFFLINE_GRACE_MS);
  });

  it('ignores a player who is not being waited on', () => {
    const { h } = untimed();
    h.drop('c3');
    expect(h.room.turnDeadline).toBeNull();
  });
});

describe('chat', () => {
  it('broadcasts, keeps the last messages, and replays them on join', () => {
    const { h, ids } = seated(2);
    for (let i = 0; i < CHAT_HISTORY + 5; i++) h.send('c1', { type: 'chat', text: `m${i}` });
    expect(h.to('c2')).toEqual([{ type: 'chat', message: { from: ids[0]!.you, text: `m${CHAT_HISTORY + 4}`, at: h.env.now } }]);

    const carol = h.join('c3', 'Carol');
    expect(carol.chat).toHaveLength(CHAT_HISTORY);
    expect(carol.chat[0]?.text).toBe('m5');
  });
});

describe('abandoned rooms', () => {
  it('count as abandoned 30 minutes after the last connection leaves', () => {
    const { h } = seated(2);
    expect(isAbandoned(h.room, h.env.now + ABANDONED_AFTER_MS)).toBe(false);
    h.drop('c1');
    h.drop('c2');
    const left = h.env.now;
    expect(isAbandoned(h.room, left + ABANDONED_AFTER_MS - 1)).toBe(false);
    expect(isAbandoned(h.room, left + ABANDONED_AFTER_MS)).toBe(true);
  });
});
