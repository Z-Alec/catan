import {
  CARDS,
  PLAYER_COLORS,
  RESOURCES,
  type Action,
  type CardBundle,
  type ClientMessage,
  type EdgeId,
  type ImprovementTrack,
  type PlayerColor,
  type PlayerId,
  type ProgressCard,
  type Resource,
  type RoomId,
  type SessionToken,
  type Settings,
  type TileId,
  type TradeId,
  type VertexId,
} from '@hexlands/engine';

export const MAX_NAME = 24;
export const MAX_CHAT = 300;
const MAX_ID = 10_000;
const MAX_CARDS = 99;
const SHORT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export type Parsed = { ok: true; msg: ClientMessage } | { ok: false; error: string };

class Invalid extends Error {}

type Fields = Record<string, unknown>;

export function parseClientMessage(text: string): Parsed {
  try {
    return { ok: true, msg: clientMessage(JSON.parse(text)) };
  } catch (error) {
    if (error instanceof SyntaxError) return { ok: false, error: 'Message is not JSON' };
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
}

function fail(field: string, expected: string): never {
  throw new Invalid(`Invalid ${field}: expected ${expected}`);
}

function record(raw: unknown, field: string): Fields {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail(field, 'an object');
  return raw as Fields;
}

function int(raw: unknown, field: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    fail(field, `an integer from ${min} to ${max}`);
  }
  return raw;
}

function bool(raw: unknown, field: string): boolean {
  if (typeof raw !== 'boolean') fail(field, 'true or false');
  return raw;
}

function text(raw: unknown, field: string, max: number): string {
  if (typeof raw !== 'string') fail(field, 'text');
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > max) fail(field, `1 to ${max} characters`);
  return trimmed;
}

function shortId(raw: unknown, field: string): string {
  if (typeof raw !== 'string' || !SHORT_ID.test(raw)) fail(field, 'an id');
  return raw;
}

function oneOf<T extends string>(raw: unknown, field: string, values: readonly T[]): T {
  if (typeof raw !== 'string' || !(values as readonly string[]).includes(raw)) fail(field, values.join(' | '));
  return raw as T;
}

const keysOf = <T extends string>(members: Record<T, true>): T[] => Object.keys(members) as T[];

const TRACKS = keysOf<ImprovementTrack>({ trade: true, politics: true, science: true });

const PROGRESS_CARDS = keysOf<ProgressCard>({
  alchemist: true, crane: true, engineer: true, inventor: true, irrigation: true, medicine: true, mining: true,
  printer: true, roadBuildingProgress: true, smith: true, bishop: true, constitution: true, deserter: true,
  diplomat: true, intrigue: true, saboteur: true, spy: true, warlord: true, wedding: true, commercialHarbor: true,
  masterMerchant: true, merchant: true, merchantFleet: true, resourceMonopoly: true, tradeMonopoly: true,
});

const vertex = (o: Fields, key = 'vertex') => int(o[key], key, 0, MAX_ID) as VertexId;
const edge = (o: Fields, key = 'edge') => int(o[key], key, 0, MAX_ID) as EdgeId;
const tile = (o: Fields, key = 'tile') => int(o[key], key, 0, MAX_ID) as TileId;
const trade = (o: Fields, key = 'trade') => int(o[key], key, 0, Number.MAX_SAFE_INTEGER) as TradeId;
const playerId = (o: Fields, key: string) => shortId(o[key], key) as PlayerId;
const resource = (o: Fields, key: string): Resource => oneOf(o[key], key, RESOURCES);
const track = (o: Fields): ImprovementTrack => oneOf(o.track, 'track', TRACKS);
const progressCard = (o: Fields): ProgressCard => oneOf(o.card, 'card', PROGRESS_CARDS);
const data = (o: Fields, key = 'data') => record(o[key], key);

function bundle(o: Fields, key: string): CardBundle {
  const raw = record(o[key], key);
  const out: CardBundle = {};
  for (const [card, count] of Object.entries(raw)) {
    out[oneOf(card, `${key} card`, CARDS)] = int(count, `${key}.${card}`, 0, MAX_CARDS);
  }
  return out;
}

type ActionParsers = { [K in Action['type']]: (o: Fields) => Extract<Action, { type: K }> };

const ACTIONS: ActionParsers = {
  placeSettlement: (o) => ({ type: 'placeSettlement', vertex: vertex(o) }),
  placeRoad: (o) => ({ type: 'placeRoad', edge: edge(o) }),
  placeCity: (o) => ({ type: 'placeCity', vertex: vertex(o) }),
  roll: () => ({ type: 'roll' }),
  discard: (o) => ({ type: 'discard', cards: bundle(o, 'cards') }),
  moveRobber: (o) => ({ type: 'moveRobber', tile: tile(o) }),
  steal: (o) => ({ type: 'steal', victim: playerId(o, 'victim') }),
  buyDev: () => ({ type: 'buyDev' }),
  playKnight: () => ({ type: 'playKnight' }),
  playRoadBuilding: () => ({ type: 'playRoadBuilding' }),
  playYearOfPlenty: (o) => ({ type: 'playYearOfPlenty', cards: bundle(o, 'cards') }),
  playMonopoly: (o) => ({ type: 'playMonopoly', card: resource(o, 'card') }),
  bankTrade: (o) => ({ type: 'bankTrade', give: bundle(o, 'give'), get: bundle(o, 'get') }),
  offerTrade: (o) => ({
    type: 'offerTrade',
    to: o.to === 'anyone' ? 'anyone' : playerId(o, 'to'),
    give: bundle(o, 'give'),
    want: bundle(o, 'want'),
    ...(o.counterOf === undefined ? {} : { counterOf: trade(o, 'counterOf') }),
  }),
  respondTrade: (o) => ({
    type: 'respondTrade',
    trade: trade(o),
    response: oneOf(o.response, 'response', ['accept', 'decline'] as const),
  }),
  confirmTrade: (o) => ({ type: 'confirmTrade', trade: trade(o), with: playerId(o, 'with') }),
  cancelTrade: (o) => ({ type: 'cancelTrade', trade: trade(o) }),
  endTurn: () => ({ type: 'endTurn' }),
  buildWall: (o) => ({ type: 'buildWall', vertex: vertex(o) }),
  improve: (o) => ({ type: 'improve', track: track(o) }),
  buildKnight: (o) => ({ type: 'buildKnight', vertex: vertex(o) }),
  activateKnight: (o) => ({ type: 'activateKnight', vertex: vertex(o) }),
  promoteKnight: (o) => ({ type: 'promoteKnight', vertex: vertex(o) }),
  moveKnight: (o) => ({ type: 'moveKnight', from: vertex(o, 'from'), to: vertex(o, 'to') }),
  chaseRobber: (o) => ({ type: 'chaseRobber', knight: vertex(o, 'knight'), tile: tile(o) }),
  relocateKnight: (o) => ({ type: 'relocateKnight', to: o.to === null ? null : vertex(o, 'to') }),
  chooseProgressCard: (o) => ({ type: 'chooseProgressCard', card: progressCard(o) }),
  chooseAqueduct: (o) => ({ type: 'chooseAqueduct', card: resource(o, 'card') }),
  loseCity: (o) => ({ type: 'loseCity', vertex: vertex(o) }),
  playProgress: (o) => ({
    type: 'playProgress',
    card: progressCard(o),
    ...(o.data === undefined ? {} : { data: data(o) }),
  }),
  answerProgressPrompt: (o) => ({ type: 'answerProgressPrompt', data: data(o) }),
  discardProgress: (o) => ({ type: 'discardProgress', card: progressCard(o) }),
};

const ACTION_TYPES = Object.keys(ACTIONS) as Action['type'][];

function action(raw: unknown): Action {
  const o = record(raw, 'action');
  return ACTIONS[oneOf(o.type, 'action type', ACTION_TYPES)](o);
}

type SettingsParsers = { [K in keyof Settings]: (raw: unknown) => Settings[K] };

const SETTINGS: SettingsParsers = {
  expansion: (raw) => oneOf(raw, 'expansion', ['base', 'ck'] as const),
  maxPlayers: (raw) => int(raw, 'maxPlayers', 3, 6) as Settings['maxPlayers'],
  vpToWin: (raw) => int(raw, 'vpToWin', 3, 30),
  turnTimer: (raw) => oneOf(raw, 'turnTimer', ['off', 'slow', 'normal', 'fast'] as const),
  discardLimit: (raw) => int(raw, 'discardLimit', 3, 30),
  friendlyRobber: (raw) => bool(raw, 'friendlyRobber'),
  hiddenBank: (raw) => bool(raw, 'hiddenBank'),
  dice: (raw) => oneOf(raw, 'dice', ['random', 'balanced'] as const),
};

const SETTING_KEYS = Object.keys(SETTINGS) as (keyof Settings)[];

function settingsPatch(raw: unknown): Partial<Settings> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record(raw, 'settings'))) {
    patch[key] = SETTINGS[oneOf(key, 'setting', SETTING_KEYS)](value);
  }
  return patch as Partial<Settings>;
}

const MESSAGE_TYPES = keysOf<ClientMessage['type']>({
  join: true, setName: true, pickColor: true, updateSettings: true, kick: true, start: true, action: true,
  chat: true, backToLobby: true,
});

function clientMessage(raw: unknown): ClientMessage {
  const o = record(raw, 'message');
  const type = oneOf(o.type, 'message type', MESSAGE_TYPES);
  switch (type) {
    case 'join':
      return {
        type,
        room: shortId(o.room, 'room') as RoomId,
        name: text(o.name, 'name', MAX_NAME),
        token: o.token === null || o.token === undefined ? null : (shortId(o.token, 'token') as SessionToken),
      };
    case 'setName':
      return { type, name: text(o.name, 'name', MAX_NAME) };
    case 'pickColor':
      return { type, color: oneOf<PlayerColor>(o.color, 'color', PLAYER_COLORS) };
    case 'updateSettings':
      return { type, settings: settingsPatch(o.settings) };
    case 'kick':
      return { type, player: playerId(o, 'player') };
    case 'start':
    case 'backToLobby':
      return { type };
    case 'action':
      return { type, action: action(o.action) };
    case 'chat':
      return { type, text: text(o.text, 'text', MAX_CHAT) };
  }
}
