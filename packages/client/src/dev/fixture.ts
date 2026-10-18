import {
  layoutCoords,
  topology,
  type DevCard,
  type EdgeId,
  type GameEvent,
  type GameView,
  type Hand,
  type LogEntry,
  type Phase,
  type PlacementHints,
  type PlayerColor,
  type PlayerId,
  type PortKind,
  type PublicPlayer,
  type RoomView,
  type RoomId,
  type Seat,
  type Terrain,
  type TileId,
  type TradeId,
  type VertexId,
} from '@hexlands/engine';

const topo = topology('standard');

const TERRAINS: Terrain[] = [
  'mountains', 'pasture', 'forest',
  'fields', 'hills', 'pasture', 'hills',
  'fields', 'forest', 'desert', 'forest', 'mountains',
  'forest', 'mountains', 'fields', 'pasture',
  'hills', 'fields', 'pasture',
];
const TOKENS = [10, 2, 9, 12, 6, 4, 10, 9, 11, 3, 8, 8, 3, 4, 5, 5, 6, 11];
const PORT_SLOTS = [1, 4, 7, 11, 14, 17, 21, 24, 27];
const PORT_KINDS: PortKind[] = ['any', 'wool', 'any', 'ore', 'grain', 'any', 'brick', 'lumber', 'any'];

const pid = (s: string) => s as PlayerId;
const vid = (n: number) => n as VertexId;
const eid = (n: number) => n as EdgeId;
const tid = (n: number) => n as TileId;

export const YOU = pid('p-alec');
const MIRA = pid('p-mira');
const TOBIAS = pid('p-tobias');
const JUN = pid('p-jun');

const corner = (tile: number, c: number): VertexId => topo.tileVertices[tile]![c]!;
const edgeOf = (tile: number, side: number): EdgeId => topo.tileEdges[tile]![side]!;

function tiles() {
  let token = 0;
  return layoutCoords('standard').map((coord, i) => {
    const terrain = TERRAINS[i]!;
    return { id: tid(i), ...coord, terrain, token: terrain === 'desert' ? null : TOKENS[token++]! };
  });
}

const EMPTY_HAND: Hand = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0, cloth: 0, coin: 0, paper: 0 };

function player(
  id: PlayerId,
  name: string,
  color: PlayerColor,
  build: { settlements: VertexId[]; cities: VertexId[]; roads: EdgeId[] },
  extra: Partial<PublicPlayer>,
): PublicPlayer {
  return {
    id,
    name,
    color,
    cardCount: 0,
    hand: null,
    devCardCount: 0,
    devCards: null,
    knightsPlayed: 0,
    publicVp: build.settlements.length + build.cities.length * 2,
    vp: null,
    longestRoadLength: build.roads.length,
    ck: null,
    ...build,
    ...extra,
  };
}

const at = (turn: number, event: GameEvent): LogEntry => ({ turn, at: 0, event });

const LOG: LogEntry[] = [
  at(1, { type: 'placed', player: YOU, piece: 'settlement', at: 0 }),
  at(1, { type: 'placed', player: MIRA, piece: 'settlement', at: 0 }),
  at(5, { type: 'rolled', player: TOBIAS, roll: { red: 4, yellow: 2, event: null } }),
  at(5, { type: 'produced', gains: { [YOU]: { brick: 1 }, [TOBIAS]: { brick: 1, grain: 1 } } }),
  at(5, { type: 'playerTrade', from: TOBIAS, to: JUN, give: { grain: 1 }, get: { ore: 1 } }),
  at(5, { type: 'placed', player: TOBIAS, piece: 'road', at: 0 }),
  at(6, { type: 'rolled', player: JUN, roll: { red: 3, yellow: 4, event: null } }),
  at(6, { type: 'discarded', player: MIRA, cards: { wool: 2, lumber: 2 } }),
  at(6, { type: 'robberMoved', player: JUN, tile: tid(4) }),
  at(6, { type: 'stole', thief: JUN, victim: YOU, card: 'ore' }),
  at(7, { type: 'rolled', player: YOU, roll: { red: 5, yellow: 3, event: null } }),
  at(7, { type: 'produced', gains: { [YOU]: { ore: 2 }, [MIRA]: { wool: 1 } } }),
  at(7, { type: 'bankTrade', player: YOU, give: { wool: 4 }, get: { brick: 1 } }),
  at(7, { type: 'boughtDev', player: YOU }),
  at(7, { type: 'longestRoad', player: TOBIAS }),
  at(8, { type: 'playedDev', player: MIRA, card: 'knight' }),
  at(8, { type: 'rolled', player: MIRA, roll: { red: 6, yellow: 4, event: null } }),
  at(8, { type: 'produced', gains: { [MIRA]: { ore: 1, lumber: 1 } } }),
  at(8, { type: 'tradeOffered', trade: 1 as TradeId, from: MIRA, to: 'anyone', give: { ore: 1, wool: 1 }, want: { brick: 1 } }),
  at(8, { type: 'turnEnded', player: MIRA, auto: true }),
  at(9, { type: 'rolled', player: YOU, roll: { red: 3, yellow: 5, event: null } }),
  at(9, { type: 'produced', gains: { [YOU]: { grain: 1, ore: 1 }, [JUN]: { lumber: 2 } } }),
];

const dev = (card: DevCard, boughtOnTurn: number) => ({ card, boughtOnTurn });

export function fixtureView(phase: Phase = { kind: 'main' }, activeIndex = 0): GameView {
  const order = [YOU, MIRA, TOBIAS, JUN];
  return {
    you: YOU,
    settings: {
      expansion: 'base',
      maxPlayers: 4,
      vpToWin: 10,
      turnTimer: 60,
      discardLimit: 7,
      friendlyRobber: true,
      hiddenBank: false,
      dice: 'balanced',
    },
    board: {
      layout: 'standard',
      tiles: tiles(),
      ports: PORT_SLOTS.map((slot, i) => ({ edge: topo.coastalEdges[slot]!, kind: PORT_KINDS[i]! })),
    },
    players: [
      player(
        YOU,
        'Alec',
        'red',
        { settlements: [corner(4, 4)], cities: [corner(9, 1)], roads: [edgeOf(4, 3), edgeOf(4, 4), edgeOf(9, 1)] },
        {
          cardCount: 14,
          hand: { ...EMPTY_HAND, brick: 2, lumber: 3, wool: 4, grain: 2, ore: 3 },
          devCardCount: 4,
          devCards: [dev('knight', 3), dev('knight', 9), dev('monopoly', 4), dev('victoryPoint', 5)],
          vp: 5,
          knightsPlayed: 1,
        },
      ),
      player(MIRA, 'Mira', 'blue', { settlements: [corner(1, 2), corner(13, 5)], cities: [], roads: [edgeOf(1, 1), edgeOf(13, 4), edgeOf(13, 5)] }, {
        cardCount: 6,
        devCardCount: 1,
        knightsPlayed: 3,
      }),
      player(
        TOBIAS,
        'Tobias',
        'orange',
        { settlements: [corner(7, 0)], cities: [corner(16, 0)], roads: [edgeOf(7, 0), edgeOf(7, 5), edgeOf(3, 3), edgeOf(3, 2), edgeOf(16, 5)] },
        { cardCount: 3, devCardCount: 0, longestRoadLength: 5 },
      ),
      player(JUN, 'Jun', 'white', { settlements: [corner(11, 3), corner(17, 5)], cities: [], roads: [edgeOf(11, 2), edgeOf(17, 5)] }, {
        cardCount: 9,
        devCardCount: 2,
      }),
    ],
    order,
    turnIndex: activeIndex,
    turnNumber: 9,
    phase,
    lastRoll: { red: 3, yellow: 5, event: null },
    robber: tid(4),
    bank: { ...EMPTY_HAND, brick: 14, lumber: 12, wool: 15, grain: 11, ore: 9 },
    bankCardCount: 61,
    devDeckCount: 17,
    devPlayedThisTurn: false,
    longestRoad: TOBIAS,
    largestArmy: MIRA,
    trades: [
      {
        id: 1 as TradeId,
        from: MIRA,
        to: 'anyone',
        give: { ore: 1, wool: 1 },
        want: { brick: 1 },
        responses: {},
        counterOf: null,
      },
    ],
    ck: null,
    stats: {
      rolls: { 2: 1, 3: 2, 4: 3, 5: 4, 6: 6, 7: 5, 8: 7, 9: 4, 10: 3, 11: 2, 12: 1 },
      resourcesGained: { [YOU]: { brick: 4, ore: 6, grain: 5 }, [MIRA]: { wool: 7, lumber: 4 }, [TOBIAS]: { brick: 5, grain: 3 }, [JUN]: { lumber: 8, ore: 2 } },
      income: {
        [YOU]: { roll: 15, steal: 1, trade: 3, cards: 2 },
        [MIRA]: { roll: 11, steal: 0, trade: 4, cards: 0 },
        [TOBIAS]: { roll: 8, steal: 2, trade: 2, cards: 0 },
        [JUN]: { roll: 10, steal: 3, trade: 5, cards: 4 },
      },
      tradesMade: { [YOU]: 3, [MIRA]: 4, [TOBIAS]: 2, [JUN]: 5 },
      devCardsBought: { [YOU]: 4, [MIRA]: 2, [TOBIAS]: 0, [JUN]: 2 },
      devCardsPlayed: { [YOU]: 3, [MIRA]: 2, [TOBIAS]: 0, [JUN]: 1 },
    },
    log: LOG,
  };
}

export function fixtureHints(view: GameView, playerId: PlayerId): PlacementHints {
  const self = view.players.find((p) => p.id === playerId);
  const buildings = view.players.flatMap((p) => [...p.settlements, ...p.cities]);
  const blocked = new Set<number>(buildings.flatMap((v) => [v, ...topo.vertexNeighbors[v]!]));
  const roadsTaken = new Set<number>(view.players.flatMap((p) => p.roads));
  const mine = new Set<number>([
    ...(self?.settlements ?? []),
    ...(self?.cities ?? []),
    ...(self?.roads ?? []).flatMap((e) => topo.edgeVertices[e]!),
  ]);
  const setup = view.phase.kind === 'setup';
  return {
    settlements: topo.vertexPositions.flatMap((_, v) => (!blocked.has(v) && (setup || mine.has(v)) ? [vid(v)] : [])),
    cities: self?.settlements ?? [],
    roads: topo.edgeVertices.flatMap(([a, b], e) => (!roadsTaken.has(e) && (mine.has(a) || mine.has(b)) ? [eid(e)] : [])),
    robberTiles: view.board.tiles.filter((t) => t.id !== view.robber).map((t) => t.id),
    walls: [],
    knights: [],
    knight: { activate: [], promote: [], moves: {}, displace: {}, chaseRobber: [] },
    improve: [],
    metropolis: [],
    loseCity: [],
    relocate: [],
  };
}

export function fixtureRoom(host: PlayerId): RoomView {
  const seats: Seat[] = [
    { id: YOU, name: 'Alec', color: 'red', connected: true },
    { id: MIRA, name: 'Mira', color: 'blue', connected: true },
    { id: TOBIAS, name: 'Tobias', color: 'orange', connected: false },
  ];
  return {
    id: 'k7q2mx' as RoomId,
    host,
    seats,
    settings: fixtureView().settings,
    status: 'lobby',
  };
}

export const FIXTURE_PEOPLE = { YOU, MIRA, TOBIAS, JUN };
