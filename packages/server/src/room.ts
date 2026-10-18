import {
  defaultSettings,
  PLAYER_COLORS,
  type Action,
  type ChatMessage,
  type ClientMessage,
  type GameState,
  type NewPlayer,
  type PlayerColor,
  type PlayerId,
  type RoomId,
  type RoomStatus,
  type RoomView,
  type Seat,
  type ServerMessage,
  type SessionToken,
  type Settings,
  type applyAction,
  type autoAct,
  type createGame,
  type turnSeconds,
  type viewFor,
} from '@hexlands/engine';

export type ConnId = string & { readonly __brand: 'ConnId' };

export interface Engine {
  createGame: typeof createGame;
  applyAction: typeof applyAction;
  viewFor: typeof viewFor;
  autoAct: typeof autoAct;
  turnSeconds: typeof turnSeconds;
}

export interface RoomEnv {
  engine: Engine;
  now: number;
  minPlayers: number;
  newToken(): SessionToken;
  newPlayerId(): PlayerId;
  newSeed(): number;
}

interface SeatRecord extends Seat {
  token: SessionToken;
}

interface Connection {
  conn: ConnId;
  player: PlayerId;
}

export interface Room {
  id: RoomId;
  host: PlayerId | null;
  seats: SeatRecord[];
  settings: Settings;
  status: RoomStatus;
  game: GameState | null;
  turnDeadline: number | null;
  chat: ChatMessage[];
  connections: Connection[];
  emptySince: number | null;
}

export interface Outbound {
  to: ConnId;
  msg: ServerMessage;
}

export interface Step {
  room: Room;
  out: Outbound[];
}

type Outcome = Step | string;

export const CHAT_HISTORY = 200;
export const ABANDONED_AFTER_MS = 30 * 60 * 1000;
export const OFFLINE_GRACE_MS = 60 * 1000;

export function createRoom(id: RoomId, settings: Settings, now: number): Room {
  return {
    id,
    host: null,
    seats: [],
    settings,
    status: 'lobby',
    game: null,
    turnDeadline: null,
    chat: [],
    connections: [],
    emptySince: now,
  };
}

export function handle(room: Room, conn: ConnId, msg: ClientMessage, env: RoomEnv): Step {
  const outcome = route(room, conn, msg, env);
  if (typeof outcome === 'string') return { room, out: [{ to: conn, msg: { type: 'error', message: outcome } }] };
  return outcome;
}

export function disconnect(room: Room, conn: ConnId, env: RoomEnv): Step {
  if (!room.connections.some((c) => c.conn === conn)) return { room, out: [] };
  const next = withPresenceDeadline(settle({ ...room, connections: room.connections.filter((c) => c.conn !== conn) }, env.now), env);
  const deadlineMoved = next.turnDeadline !== room.turnDeadline && next.game !== null;
  return { room: next, out: [...roomOut(next), ...(deadlineMoved ? gameOut(next, next.game!, env) : [])] };
}

export function expireTurn(room: Room, env: RoomEnv): Step {
  if (room.status !== 'playing' || room.game === null || room.turnDeadline === null || env.now < room.turnDeadline) {
    return { room, out: [] };
  }
  const { state } = env.engine.autoAct(room.game, env.now);
  return gameChanged(room, state, env);
}

export function isAbandoned(room: Room, now: number): boolean {
  return room.emptySince !== null && now - room.emptySince >= ABANDONED_AFTER_MS;
}

export function roomView(room: Room, host: PlayerId): RoomView {
  return {
    id: room.id,
    host,
    seats: room.seats.map(({ id, name, color, connected }) => ({ id, name, color, connected })),
    settings: room.settings,
    status: room.status,
  };
}

function route(room: Room, conn: ConnId, msg: ClientMessage, env: RoomEnv): Outcome {
  if (msg.type === 'join') return join(room, conn, msg.name, msg.token, env);
  const player = room.connections.find((c) => c.conn === conn)?.player;
  if (player === undefined) return 'Join a room first';
  switch (msg.type) {
    case 'setName':
      return lobbySeatEdit(room, player, (seat) => ({ ...seat, name: msg.name }));
    case 'pickColor':
      return pickColor(room, player, msg.color);
    case 'updateSettings':
      return updateSettings(room, player, msg.settings);
    case 'kick':
      return kick(room, player, msg.player);
    case 'start':
      return start(room, player, env);
    case 'action':
      return act(room, player, msg.action, env);
    case 'chat':
      return chat(room, player, msg.text, env.now);
    case 'backToLobby':
      return backToLobby(room, player);
  }
}

function join(room: Room, conn: ConnId, name: string, token: SessionToken | null, env: RoomEnv): Outcome {
  if (room.connections.some((c) => c.conn === conn)) return 'Already joined';
  const reclaimed = token === null ? undefined : room.seats.find((s) => s.token === token);
  const seat = reclaimed ?? (canTakeSeat(room) ? newSeat(room, name, env) : null);
  const player = seat?.id ?? env.newPlayerId();
  const issued = seat?.token ?? env.newToken();
  const seats = seat === null || reclaimed ? room.seats : [...room.seats, seat];
  const next = withPresenceDeadline(
    settle({ ...room, seats, host: room.host ?? player, connections: [...room.connections, { conn, player }] }, env.now),
    env,
  );
  const host = next.host ?? player;
  const out: Outbound[] = [
    { to: conn, msg: { type: 'joined', you: player, token: issued, room: roomView(next, host), chat: next.chat } },
    ...roomOut(next).filter((o) => o.to !== conn),
  ];
  if (next.game !== null) {
    const deadlineMoved = next.turnDeadline !== room.turnDeadline;
    const others = deadlineMoved ? gameOut(next, next.game, env).filter((o) => o.to !== conn) : [];
    out.push({ to: conn, msg: gameMessage(next, next.game, seatedId(next, player), env) }, ...others);
  }
  return { room: next, out };
}

function canTakeSeat(room: Room): boolean {
  return room.status === 'lobby' && room.seats.length < room.settings.maxPlayers;
}

function newSeat(room: Room, name: string, env: RoomEnv): SeatRecord {
  return { id: env.newPlayerId(), name, color: freeColor(room), connected: true, token: env.newToken() };
}

function freeColor(room: Room): PlayerColor {
  const taken = new Set(room.seats.map((s) => s.color));
  const color = PLAYER_COLORS.find((c) => !taken.has(c));
  if (color === undefined) throw new Error('more seats than colors');
  return color;
}

function lobbySeatEdit(room: Room, player: PlayerId, edit: (seat: SeatRecord) => SeatRecord): Outcome {
  if (room.status !== 'lobby') return 'Only possible in the lobby';
  if (!room.seats.some((s) => s.id === player)) return 'Spectators cannot do that';
  const next = { ...room, seats: room.seats.map((s) => (s.id === player ? edit(s) : s)) };
  return { room: next, out: roomOut(next) };
}

function pickColor(room: Room, player: PlayerId, color: PlayerColor): Outcome {
  if (room.seats.some((s) => s.color === color && s.id !== player)) return 'That color is taken';
  return lobbySeatEdit(room, player, (seat) => ({ ...seat, color }));
}

function hostCheck(room: Room, player: PlayerId): string | null {
  if (room.host !== player) return 'Only the host can do that';
  return null;
}

function updateSettings(room: Room, player: PlayerId, patch: Partial<Settings>): Outcome {
  const denied = hostCheck(room, player);
  if (denied !== null) return denied;
  if (room.status !== 'lobby') return 'Only possible in the lobby';
  const settings = patchSettings(room.settings, patch);
  if (settings.maxPlayers < room.seats.length) return 'More players are seated than that';
  const next = { ...room, settings };
  return { room: next, out: roomOut(next) };
}

function patchSettings(current: Settings, patch: Partial<Settings>): Settings {
  const switchedTo = patch.expansion !== undefined && patch.expansion !== current.expansion ? patch.expansion : null;
  const vpToWin = patch.vpToWin ?? (switchedTo === null ? current.vpToWin : defaultSettings(switchedTo).vpToWin);
  return { ...current, ...patch, vpToWin };
}

function kick(room: Room, player: PlayerId, target: PlayerId): Outcome {
  const denied = hostCheck(room, player);
  if (denied !== null) return denied;
  if (room.status !== 'lobby') return 'Only possible in the lobby';
  if (target === player) return 'You cannot kick yourself';
  if (!room.seats.some((s) => s.id === target)) return 'No such player';
  const kicked = room.connections.filter((c) => c.player === target);
  const next = {
    ...room,
    seats: room.seats.filter((s) => s.id !== target),
    connections: room.connections.filter((c) => c.player !== target),
  };
  return {
    room: next,
    out: [...kicked.map((c): Outbound => ({ to: c.conn, msg: { type: 'kicked' } })), ...roomOut(next)],
  };
}

function start(room: Room, player: PlayerId, env: RoomEnv): Outcome {
  const denied = hostCheck(room, player);
  if (denied !== null) return denied;
  if (room.status !== 'lobby') return 'The game has already started';
  if (room.seats.length < env.minPlayers) return `Need at least ${env.minPlayers} players`;
  if (room.seats.some((s) => !s.connected)) return 'Kick or wait for disconnected players first';
  const players: NewPlayer[] = room.seats.map(({ id, name, color }) => ({ id, name, color }));
  return gameChanged(room, env.engine.createGame(room.settings, players, env.newSeed()), env);
}

function act(room: Room, player: PlayerId, action: Action, env: RoomEnv): Outcome {
  if (room.status !== 'playing' || room.game === null) return 'No game in progress';
  if (seatedId(room, player) === null) return 'Spectators cannot play';
  const result = env.engine.applyAction(room.game, player, action, env.now);
  if (!result.ok) return result.error;
  return gameChanged(room, result.state, env);
}

function chat(room: Room, player: PlayerId, text: string, now: number): Outcome {
  if (seatedId(room, player) === null) return 'Spectators cannot chat';
  const message: ChatMessage = { from: player, text, at: now };
  const next = { ...room, chat: [...room.chat, message].slice(-CHAT_HISTORY) };
  return { room: next, out: toAll(next, { type: 'chat', message }) };
}

function backToLobby(room: Room, player: PlayerId): Outcome {
  const denied = hostCheck(room, player);
  if (denied !== null) return denied;
  if (room.status !== 'ended') return 'The game has not ended';
  const next: Room = { ...room, status: 'lobby', game: null, turnDeadline: null };
  return { room: next, out: roomOut(next) };
}

function awaitedPlayers(game: GameState): PlayerId[] {
  if (game.phase.kind === 'discard') return Object.keys(game.phase.pending) as PlayerId[];
  const current = game.order[game.turnIndex];
  return current === undefined ? [] : [current];
}

function awaitsOffline(room: Room, game: GameState): boolean {
  const offline = new Set(room.seats.filter((s) => !s.connected).map((s) => s.id));
  return awaitedPlayers(game).some((id) => offline.has(id));
}

function withPresenceDeadline(room: Room, env: RoomEnv): Room {
  if (room.status !== 'playing' || room.game === null || env.engine.turnSeconds(room.game) !== null) return room;
  const turnDeadline = awaitsOffline(room, room.game) ? (room.turnDeadline ?? env.now + OFFLINE_GRACE_MS) : null;
  return turnDeadline === room.turnDeadline ? room : { ...room, turnDeadline };
}

function deadlineFor(room: Room, game: GameState, env: RoomEnv): number | null {
  const seconds = env.engine.turnSeconds(game);
  if (seconds !== null) return env.now + seconds * 1000;
  return awaitsOffline(room, game) ? env.now + OFFLINE_GRACE_MS : null;
}

function gameChanged(room: Room, game: GameState, env: RoomEnv): Step {
  const status: RoomStatus = game.phase.kind === 'gameOver' ? 'ended' : 'playing';
  const next: Room = {
    ...room,
    game,
    status,
    turnDeadline: status === 'playing' ? deadlineFor(room, game, env) : null,
  };
  const statusOut = status === room.status ? [] : roomOut(next);
  return { room: next, out: [...statusOut, ...gameOut(next, game, env)] };
}

function settle(room: Room, now: number): Room {
  const online = new Set(room.connections.map((c) => c.player));
  const seats = room.seats.map((s) => (s.connected === online.has(s.id) ? s : { ...s, connected: online.has(s.id) }));
  return {
    ...room,
    seats,
    host: nextHost(seats, room.host),
    emptySince: room.connections.length === 0 ? (room.emptySince ?? now) : null,
  };
}

function nextHost(seats: SeatRecord[], host: PlayerId | null): PlayerId | null {
  const at = seats.findIndex((s) => s.id === host);
  if (at !== -1 && seats[at]?.connected) return host;
  const rotated = at === -1 ? seats : [...seats.slice(at + 1), ...seats.slice(0, at)];
  return rotated.find((s) => s.connected)?.id ?? host;
}

function seatedId(room: Room, player: PlayerId): PlayerId | null {
  return room.seats.some((s) => s.id === player) ? player : null;
}

function toAll(room: Room, msg: ServerMessage): Outbound[] {
  return room.connections.map((c) => ({ to: c.conn, msg }));
}

function roomOut(room: Room): Outbound[] {
  if (room.host === null) return [];
  return toAll(room, { type: 'room', room: roomView(room, room.host) });
}

function gameMessage(room: Room, game: GameState, viewer: PlayerId | null, env: RoomEnv): ServerMessage {
  return { type: 'game', view: env.engine.viewFor(game, viewer), turnDeadline: room.turnDeadline };
}

function gameOut(room: Room, game: GameState, env: RoomEnv): Outbound[] {
  const messages = new Map<PlayerId | null, ServerMessage>();
  return room.connections.map((c) => {
    const viewer = seatedId(room, c.player);
    const msg = messages.get(viewer) ?? gameMessage(room, game, viewer, env);
    messages.set(viewer, msg);
    return { to: c.conn, msg };
  });
}
