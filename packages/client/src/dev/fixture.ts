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
  type PublicCkPlayer,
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

const CK_BASE_ROADS = [edgeOf(4, 3), edgeOf(4, 4), edgeOf(9, 1), edgeOf(9, 2)];
const roadCorners = (roads: EdgeId[], except: VertexId[]) => [...new Set(roads.flatMap((e) => topo.edgeVertices[e]!))].filter((v) => !except.includes(v));

const [KNIGHT_A, KNIGHT_B] = roadCorners(CK_BASE_ROADS, [corner(4, 4), corner(9, 1)]) as [VertexId, VertexId];
const MIRA_KNIGHT = roadCorners([edgeOf(13, 4), edgeOf(13, 5)], [corner(13, 5)])[0]!;
const basePieces = fixtureView().players;
const takenEdges = new Set<EdgeId>(basePieces.flatMap((p) => p.roads));
const occupied = new Set<VertexId>([...basePieces.flatMap((p) => [...p.settlements, ...p.cities]), KNIGHT_B]);
const KNIGHT_EXIT = topo.vertexEdges[KNIGHT_A]!.find((e) => !takenEdges.has(e) && topo.edgeVertices[e]!.every((v) => v === KNIGHT_A || !occupied.has(v)))!;
const CK_YOU_ROADS = [...CK_BASE_ROADS, KNIGHT_EXIT];

export const CK_VERTICES = { KNIGHT_A, KNIGHT_B, MIRA_KNIGHT, YOUR_CITY: corner(9, 1), TOBIAS_CITY: corner(16, 0) };

function ckPlayer(
  overrides: Partial<PublicCkPlayer>,
): PublicCkPlayer {
  return {
    improvements: { trade: 0, politics: 0, science: 0 },
    progressCardCount: overrides.progressCards?.length ?? 0,
    progressCards: null,
    vpCards: [],
    knights: [],
    walls: [],
    defenderPoints: 0,
    ...overrides,
  };
}

const CK_LOG: LogEntry[] = [
  at(1, { type: 'placed', player: YOU, piece: 'settlement', at: 0 }),
  at(1, { type: 'placed', player: YOU, piece: 'city', at: 0 }),
  at(5, { type: 'rolled', player: TOBIAS, roll: { red: 4, yellow: 2, event: 'barbarian' } }),
  at(5, { type: 'barbariansAdvanced', position: 1 }),
  at(5, { type: 'produced', gains: { [YOU]: { brick: 1, cloth: 1 }, [TOBIAS]: { brick: 1, grain: 1 } } }),
  at(6, { type: 'rolled', player: JUN, roll: { red: 2, yellow: 4, event: 'science' } }),
  at(6, { type: 'progressDrawn', player: YOU, track: 'science' }),
  at(7, { type: 'rolled', player: YOU, roll: { red: 5, yellow: 3, event: 'politics' } }),
  at(7, { type: 'knight', player: YOU, deed: 'built', at: vid(0) }),
  at(7, { type: 'improved', player: YOU, track: 'politics', level: 3 }),
  at(8, { type: 'rolled', player: MIRA, roll: { red: 6, yellow: 4, event: 'barbarian' } }),
  at(8, { type: 'barbariansAdvanced', position: 7 }),
  at(8, { type: 'barbarianAttack', strength: 3, defense: 4, won: true, losers: [], defender: YOU }),
  at(8, { type: 'metropolis', player: TOBIAS, track: 'trade', at: corner(16, 0), takenFrom: null }),
  at(9, { type: 'rolled', player: YOU, roll: { red: 3, yellow: 5, event: 'trade' } }),
  at(9, { type: 'produced', gains: { [YOU]: { grain: 1, coin: 1 }, [JUN]: { lumber: 2 } } }),
  at(9, { type: 'progressPlayed', player: YOU, card: 'merchant' }),
  at(9, { type: 'merchantPlaced', player: YOU, tile: tid(4) }),
];

export function ckFixtureView(phase: Phase = { kind: 'main' }, activeIndex = 0): GameView {
  const base = fixtureView(phase, activeIndex);
  const you = base.players[0]!;
  const mira = base.players[1]!;
  const tobias = base.players[2]!;
  const jun = base.players[3]!;
  return {
    ...base,
    settings: { ...base.settings, expansion: 'ck', vpToWin: 13 },
    players: [
      {
        ...you,
        roads: CK_YOU_ROADS,
        hand: { brick: 2, lumber: 3, wool: 4, grain: 2, ore: 3, cloth: 2, coin: 4, paper: 1 },
        cardCount: 21,
        devCards: [],
        devCardCount: 0,
        knightsPlayed: 0,
        vp: 7,
        publicVp: 7,
        ck: ckPlayer({
          improvements: { trade: 2, politics: 3, science: 1 },
          progressCards: ['alchemist', 'smith', 'spy', 'bishop', 'inventor'],
          progressCardCount: 5,
          vpCards: ['printer'],
          knights: [
            { vertex: KNIGHT_A, level: 2, active: true, activatedOnTurn: 7, promotedOnTurn: null },
            { vertex: KNIGHT_B, level: 1, active: false, activatedOnTurn: null, promotedOnTurn: null },
          ],
          walls: [corner(9, 1)],
          defenderPoints: 1,
        }),
      },
      {
        ...mira,
        hand: { brick: 1, lumber: 2, wool: 0, grain: 1, ore: 1, cloth: 1, coin: 0, paper: 0 },
        cardCount: 6,
        devCardCount: 0,
        knightsPlayed: 0,
        ck: ckPlayer({
          improvements: { trade: 1, politics: 0, science: 2 },
          progressCards: ['wedding', 'medicine'],
          progressCardCount: 2,
          knights: [{ vertex: MIRA_KNIGHT, level: 1, active: true, activatedOnTurn: 8, promotedOnTurn: null }],
        }),
      },
      {
        ...tobias,
        devCardCount: 0,
        publicVp: 6,
        ck: ckPlayer({ improvements: { trade: 4, politics: 1, science: 0 }, progressCardCount: 1 }),
      },
      { ...jun, devCardCount: 0, ck: ckPlayer({ improvements: { trade: 0, politics: 1, science: 3 }, progressCardCount: 3, walls: [] }) },
    ],
    bank: { brick: 14, lumber: 12, wool: 15, grain: 11, ore: 9, cloth: 9, coin: 10, paper: 8 },
    devDeckCount: 0,
    largestArmy: null,
    lastRoll: { red: 3, yellow: 5, event: 'trade' },
    ck: {
      barbarianPosition: 4,
      barbarianAttacks: 1,
      metropolises: { trade: { owner: TOBIAS, vertex: corner(16, 0) }, politics: null, science: null },
      merchant: { tile: tid(4), owner: YOU },
      progressDeckCounts: { trade: 14, politics: 15, science: 12 },
      thisTurn: { fleetGood: null, craneDiscount: false },
    },
    log: CK_LOG,
  };
}

const PIA = pid('p-pia');
const SAM = pid('p-sam');

export type EndFixtureSize = 3 | 4 | 5 | 6;

const EXTRA_PLAYERS: PublicPlayer[] = [
  player(PIA, 'Pia', 'green', { settlements: [corner(0, 0), corner(2, 1)], cities: [corner(5, 3)], roads: [edgeOf(0, 0), edgeOf(0, 1), edgeOf(2, 1), edgeOf(5, 3)] }, {
    knightsPlayed: 3,
    longestRoadLength: 4,
  }),
  player(SAM, 'Samantha', 'purple', { settlements: [corner(18, 3)], cities: [corner(14, 2), corner(12, 4)], roads: [edgeOf(18, 3), edgeOf(14, 2)] }, {
    knightsPlayed: 1,
  }),
];

const EXTRA_STATS = {
  resourcesGained: { [PIA]: { wool: 3, grain: 6, lumber: 2 }, [SAM]: { ore: 9, grain: 4 } },
  income: { [PIA]: { roll: 11, steal: 3, trade: 1, cards: 0 }, [SAM]: { roll: 13, steal: 0, trade: 5, cards: 3 } },
  tradesMade: { [PIA]: 1, [SAM]: 5 },
  devCardsBought: { [PIA]: 4, [SAM]: 1 },
  devCardsPlayed: { [PIA]: 3, [SAM]: 1 },
};

const END_VP: Record<'base' | 'ck', Record<PlayerId, number>> = {
  base: { [YOU]: 10, [MIRA]: 4, [TOBIAS]: 5, [JUN]: 3, [PIA]: 8, [SAM]: 8 },
  ck: { [YOU]: 13, [MIRA]: 4, [TOBIAS]: 8, [JUN]: 3, [PIA]: 9, [SAM]: 9 },
};

const CK_EXTRA: Record<PlayerId, PublicCkPlayer> = {
  [PIA]: ckPlayer({ improvements: { trade: 3, politics: 2, science: 1 }, defenderPoints: 2, knights: [{ vertex: corner(0, 2), level: 3, active: true, activatedOnTurn: 8, promotedOnTurn: null }] }),
  [SAM]: ckPlayer({ improvements: { trade: 1, politics: 4, science: 2 }, walls: [corner(14, 2)] }),
};

export function endFixtureView(expansion: 'base' | 'ck', size: EndFixtureSize): GameView {
  const winner: Phase = { kind: 'gameOver', winner: YOU };
  const base = expansion === 'ck' ? ckFixtureView(winner) : fixtureView(winner);
  const extras = EXTRA_PLAYERS.map((p) => (expansion === 'ck' ? { ...p, knightsPlayed: 0, ck: CK_EXTRA[p.id]! } : p));
  const players = [...base.players, ...extras].slice(0, size).map((p) => ({ ...p, vp: END_VP[expansion][p.id]! }));
  const stats = base.stats!;
  return {
    ...base,
    players,
    order: players.map((p) => p.id),
    stats: {
      ...stats,
      resourcesGained: { ...stats.resourcesGained, ...EXTRA_STATS.resourcesGained },
      income: { ...stats.income, ...EXTRA_STATS.income },
      tradesMade: { ...stats.tradesMade, ...EXTRA_STATS.tradesMade },
      devCardsBought: { ...stats.devCardsBought, ...EXTRA_STATS.devCardsBought },
      devCardsPlayed: { ...stats.devCardsPlayed, ...EXTRA_STATS.devCardsPlayed },
    },
  };
}
