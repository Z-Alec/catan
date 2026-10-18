export type Brand<T, B extends string> = T & { readonly __brand: B };

export type PlayerId = Brand<string, 'PlayerId'>;
export type TileId = Brand<number, 'TileId'>;
export type VertexId = Brand<number, 'VertexId'>;
export type EdgeId = Brand<number, 'EdgeId'>;
export type TradeId = Brand<number, 'TradeId'>;

export const RESOURCES = ['brick', 'lumber', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];

export const COMMODITIES = ['cloth', 'coin', 'paper'] as const;
export type Commodity = (typeof COMMODITIES)[number];

export const CARDS = [...RESOURCES, ...COMMODITIES] as const;
export type Card = Resource | Commodity;
export type Hand = Record<Card, number>;
export type CardBundle = Partial<Hand>;

export type Terrain = 'hills' | 'forest' | 'pasture' | 'fields' | 'mountains' | 'desert';

export const PLAYER_COLORS = ['red', 'blue', 'orange', 'white', 'green', 'purple'] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

export type Expansion = 'base' | 'ck';
export const TURN_TIMERS = ['off', 15, 30, 60, 120] as const;
export type TurnTimer = (typeof TURN_TIMERS)[number];
export type DiceMode = 'random' | 'balanced';

export interface Settings {
  expansion: Expansion;
  maxPlayers: 3 | 4 | 5 | 6;
  vpToWin: number;
  turnTimer: TurnTimer;
  discardLimit: number;
  friendlyRobber: boolean;
  hiddenBank: boolean;
  dice: DiceMode;
}

export interface Tile {
  id: TileId;
  q: number;
  r: number;
  terrain: Terrain;
  token: number | null;
}

export type PortKind = Resource | 'any';

export interface Port {
  edge: EdgeId;
  kind: PortKind;
}

export interface Board {
  layout: 'standard' | 'extended';
  tiles: Tile[];
  ports: Port[];
}

export type DevCard = 'knight' | 'victoryPoint' | 'roadBuilding' | 'yearOfPlenty' | 'monopoly';

export interface OwnedDevCard {
  card: DevCard;
  boughtOnTurn: number;
}

export const TRACKS = ['trade', 'politics', 'science'] as const;
export type ImprovementTrack = (typeof TRACKS)[number];
export const TRACK_COMMODITY: Record<ImprovementTrack, Commodity> = {
  trade: 'cloth',
  politics: 'coin',
  science: 'paper',
};

export type VpProgressCard = 'printer' | 'constitution';

export type PlayableProgressCard =
  | 'alchemist' | 'crane' | 'engineer' | 'inventor' | 'irrigation' | 'medicine' | 'mining' | 'roadBuildingProgress' | 'smith'
  | 'bishop' | 'deserter' | 'diplomat' | 'intrigue' | 'saboteur' | 'spy' | 'warlord' | 'wedding'
  | 'commercialHarbor' | 'masterMerchant' | 'merchant' | 'merchantFleet' | 'resourceMonopoly' | 'tradeMonopoly';

export type ProgressCard = PlayableProgressCard | VpProgressCard;

export type ProgressPlay =
  | { card: 'alchemist'; red: number; yellow: number }
  | { card: 'crane' }
  | { card: 'engineer'; city: VertexId }
  | { card: 'inventor'; tiles: [TileId, TileId] }
  | { card: 'irrigation' }
  | { card: 'medicine'; settlement: VertexId }
  | { card: 'mining' }
  | { card: 'roadBuildingProgress' }
  | { card: 'smith'; knights: VertexId[] }
  | { card: 'bishop'; tile: TileId }
  | { card: 'deserter'; victim: PlayerId }
  | { card: 'diplomat'; road: EdgeId }
  | { card: 'intrigue'; knight: VertexId }
  | { card: 'saboteur' }
  | { card: 'spy'; victim: PlayerId }
  | { card: 'warlord' }
  | { card: 'wedding' }
  | { card: 'commercialHarbor' }
  | { card: 'masterMerchant'; victim: PlayerId }
  | { card: 'merchant'; tile: TileId }
  | { card: 'merchantFleet'; good: Card }
  | { card: 'resourceMonopoly'; resource: Resource }
  | { card: 'tradeMonopoly'; commodity: Commodity };

type SameMembers<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const everyPlayableCardHasAPlay: SameMembers<PlayableProgressCard, ProgressPlay['card']> = true;
void everyPlayableCardHasAPlay;

export type KnightLevel = 1 | 2 | 3;

export interface KnightStatus {
  level: KnightLevel;
  active: boolean;
  activatedOnTurn: number | null;
  promotedOnTurn: number | null;
}

export interface Knight extends KnightStatus {
  vertex: VertexId;
}

export interface CkPlayerState {
  improvements: Record<ImprovementTrack, number>;
  progressCards: PlayableProgressCard[];
  vpCards: VpProgressCard[];
  knights: Knight[];
  walls: VertexId[];
  defenderPoints: number;
}

export interface Player {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  hand: Hand;
  settlements: VertexId[];
  cities: VertexId[];
  roads: EdgeId[];
  devCards: OwnedDevCard[];
  knightsPlayed: number;
  ck: CkPlayerState | null;
}

export interface TradeOffer {
  id: TradeId;
  from: PlayerId;
  to: PlayerId | 'anyone';
  give: CardBundle;
  want: CardBundle;
  responses: Partial<Record<PlayerId, 'accept' | 'decline'>>;
  counterOf: TradeId | null;
}

export type SetupStep = 'settlement' | 'city' | 'road';

export type Phase =
  | { kind: 'setup'; round: 1 | 2; step: SetupStep; lastVertex: VertexId | null }
  | { kind: 'preRoll' }
  | { kind: 'discard'; pending: Partial<Record<PlayerId, number>>; then: Phase }
  | { kind: 'moveRobber'; then: Phase }
  | { kind: 'steal'; candidates: PlayerId[]; then: Phase }
  | { kind: 'main' }
  | { kind: 'roadBuilding'; remaining: number; then: Phase }
  | { kind: 'specialBuild'; builder: PlayerId; remaining: PlayerId[] }
  | { kind: 'ckDiscardProgress'; pending: PlayerId[]; then: Phase }
  | { kind: 'ckChooseProgress'; pending: PlayerId[]; then: Phase }
  | { kind: 'ckLoseCity'; pending: PlayerId[]; then: Phase }
  | { kind: 'ckChooseAqueduct'; pending: PlayerId[]; then: Phase }
  | { kind: 'ckPlaceMetropolis'; player: PlayerId; track: ImprovementTrack; then: Phase }
  | { kind: 'ckDisplacedKnight'; owner: PlayerId; from: VertexId; knight: KnightStatus; then: Phase }
  | { kind: 'ckSpy'; victim: PlayerId; then: Phase }
  | { kind: 'ckMasterMerchant'; victim: PlayerId; count: number; then: Phase }
  | { kind: 'ckGiveCards'; to: PlayerId; pending: Partial<Record<PlayerId, number>>; then: Phase }
  | { kind: 'ckHarborOffer'; target: PlayerId; remaining: PlayerId[]; then: Phase }
  | { kind: 'ckHarborAnswer'; target: PlayerId; resource: Resource; remaining: PlayerId[]; then: Phase }
  | { kind: 'ckDeserter'; victim: PlayerId; then: Phase }
  | { kind: 'ckPlaceKnight'; level: KnightLevel; then: Phase }
  | { kind: 'ckReplaceRoad'; then: Phase }
  | { kind: 'gameOver'; winner: PlayerId };

export type EventDieFace = 'barbarian' | ImprovementTrack;

export interface DiceRoll {
  red: number;
  yellow: number;
  event: EventDieFace | null;
}

export interface Metropolis {
  owner: PlayerId;
  vertex: VertexId;
}

export interface TurnBonuses {
  fleetGood: Card | null;
  craneDiscount: boolean;
}

export interface CkGameState {
  barbarianPosition: number;
  barbarianAttacks: number;
  metropolises: Record<ImprovementTrack, Metropolis | null>;
  merchant: { tile: TileId; owner: PlayerId } | null;
  progressDecks: Record<ImprovementTrack, ProgressCard[]>;
  thisTurn: TurnBonuses;
}

export interface Rng {
  seed: number;
}

export const INCOME_SOURCES = ['roll', 'steal', 'trade', 'cards'] as const;
export type IncomeSource = (typeof INCOME_SOURCES)[number];
export type Income = Record<IncomeSource, number>;

export interface Stats {
  rolls: Record<number, number>;
  resourcesGained: Record<PlayerId, Partial<Hand>>;
  income: Record<PlayerId, Income>;
  tradesMade: Record<PlayerId, number>;
  devCardsBought: Record<PlayerId, number>;
  devCardsPlayed: Record<PlayerId, number>;
}

export interface GameState {
  settings: Settings;
  board: Board;
  players: Player[];
  order: PlayerId[];
  turnIndex: number;
  turnNumber: number;
  phase: Phase;
  lastRoll: DiceRoll | null;
  robber: TileId;
  bank: Hand;
  devDeck: DevCard[];
  devPlayedThisTurn: boolean;
  balancedDiceDeck: number[];
  longestRoad: PlayerId | null;
  largestArmy: PlayerId | null;
  trades: TradeOffer[];
  nextTradeId: number;
  ck: CkGameState | null;
  rng: Rng;
  stats: Stats;
  log: LogEntry[];
}

export type LogEntry = { turn: number; at: number; event: GameEvent };

export type KnightDeed = 'built' | 'activated' | 'promoted' | 'moved' | 'displaced' | 'chasedRobber' | 'removed';

export type GameEvent =
  | { type: 'placed'; player: PlayerId; piece: 'road' | 'settlement' | 'city' | 'knight' | 'wall'; at: number }
  | { type: 'rolled'; player: PlayerId; roll: DiceRoll }
  | { type: 'produced'; gains: Partial<Record<PlayerId, CardBundle>> }
  | { type: 'bankShort'; card: Card }
  | { type: 'discarded'; player: PlayerId; cards: CardBundle }
  | { type: 'robberMoved'; player: PlayerId; tile: TileId }
  | { type: 'stole'; thief: PlayerId; victim: PlayerId; card: Card | null }
  | { type: 'boughtDev'; player: PlayerId }
  | { type: 'playedDev'; player: PlayerId; card: DevCard }
  | { type: 'monopoly'; player: PlayerId; card: Card; total: number }
  | { type: 'yearOfPlenty'; player: PlayerId; cards: CardBundle }
  | { type: 'bankTrade'; player: PlayerId; give: CardBundle; get: CardBundle }
  | { type: 'playerTrade'; from: PlayerId; to: PlayerId; give: CardBundle; get: CardBundle }
  | { type: 'tradeOffered'; trade: TradeId; from: PlayerId; to: PlayerId | 'anyone'; give: CardBundle; want: CardBundle }
  | { type: 'longestRoad'; player: PlayerId | null }
  | { type: 'largestArmy'; player: PlayerId | null }
  | { type: 'turnEnded'; player: PlayerId; auto: boolean }
  | { type: 'buildPassed'; player: PlayerId; auto: boolean }
  | { type: 'improved'; player: PlayerId; track: ImprovementTrack; level: number }
  | { type: 'metropolis'; player: PlayerId; track: ImprovementTrack; at: VertexId; takenFrom: PlayerId | null }
  | { type: 'barbariansAdvanced'; position: number }
  | { type: 'barbarianAttack'; strength: number; defense: number; won: boolean; losers: PlayerId[]; defender: PlayerId | null }
  | { type: 'cityLost'; player: PlayerId; at: VertexId; destroyed: boolean }
  | { type: 'progressDrawn'; player: PlayerId; track: ImprovementTrack }
  | { type: 'vpCardRevealed'; player: PlayerId; card: VpProgressCard }
  | { type: 'progressDiscarded'; player: PlayerId; track: ImprovementTrack }
  | { type: 'progressPlayed'; player: PlayerId; card: PlayableProgressCard }
  | { type: 'progressTaken'; thief: PlayerId; victim: PlayerId }
  | { type: 'cardsGiven'; from: PlayerId; to: PlayerId; count: number }
  | { type: 'aqueduct'; player: PlayerId; card: Resource }
  | { type: 'merchantPlaced'; player: PlayerId; tile: TileId }
  | { type: 'tokensSwapped'; tiles: [TileId, TileId] }
  | { type: 'roadRemoved'; player: PlayerId; at: EdgeId }
  | { type: 'knight'; player: PlayerId; deed: KnightDeed; at: VertexId }
  | { type: 'gameOver'; winner: PlayerId };

export type Action =
  | { type: 'placeSettlement'; vertex: VertexId }
  | { type: 'placeRoad'; edge: EdgeId }
  | { type: 'placeCity'; vertex: VertexId }
  | { type: 'roll' }
  | { type: 'discard'; cards: CardBundle }
  | { type: 'moveRobber'; tile: TileId }
  | { type: 'steal'; victim: PlayerId }
  | { type: 'buyDev' }
  | { type: 'playKnight' }
  | { type: 'playRoadBuilding' }
  | { type: 'playYearOfPlenty'; cards: CardBundle }
  | { type: 'playMonopoly'; card: Resource }
  | { type: 'bankTrade'; give: CardBundle; get: CardBundle }
  | { type: 'offerTrade'; to: PlayerId | 'anyone'; give: CardBundle; want: CardBundle; counterOf?: TradeId }
  | { type: 'respondTrade'; trade: TradeId; response: 'accept' | 'decline' }
  | { type: 'confirmTrade'; trade: TradeId; with: PlayerId }
  | { type: 'cancelTrade'; trade: TradeId }
  | { type: 'endTurn' }
  | { type: 'skip' }
  | { type: 'buildWall'; vertex: VertexId }
  | { type: 'improve'; track: ImprovementTrack }
  | { type: 'placeMetropolis'; vertex: VertexId }
  | { type: 'buildKnight'; vertex: VertexId }
  | { type: 'activateKnight'; vertex: VertexId }
  | { type: 'promoteKnight'; vertex: VertexId }
  | { type: 'moveKnight'; from: VertexId; to: VertexId }
  | { type: 'chaseRobber'; knight: VertexId }
  | { type: 'relocateKnight'; to: VertexId }
  | { type: 'removeKnight'; vertex: VertexId }
  | { type: 'chooseProgressTrack'; track: ImprovementTrack }
  | { type: 'chooseAqueduct'; card: Resource }
  | { type: 'loseCity'; vertex: VertexId }
  | { type: 'playProgress'; play: ProgressPlay }
  | { type: 'discardProgress'; card: PlayableProgressCard }
  | { type: 'stealProgress'; card: PlayableProgressCard }
  | { type: 'takeCards'; cards: CardBundle }
  | { type: 'giveCards'; cards: CardBundle }
  | { type: 'offerHarbor'; resource: Resource }
  | { type: 'answerHarbor'; commodity: Commodity };

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };

export type PublicCkPlayer = Omit<CkPlayerState, 'progressCards'> & {
  progressCardCount: number;
  progressCards: PlayableProgressCard[] | null;
};

export interface PublicPlayer {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  cardCount: number;
  hand: Hand | null;
  devCardCount: number;
  devCards: OwnedDevCard[] | null;
  knightsPlayed: number;
  settlements: VertexId[];
  cities: VertexId[];
  roads: EdgeId[];
  publicVp: number;
  vp: number | null;
  longestRoadLength: number;
  ck: PublicCkPlayer | null;
}

export type PublicCkGame = Omit<CkGameState, 'progressDecks'> & { progressDeckCounts: Record<ImprovementTrack, number> };

export interface GameView {
  you: PlayerId | null;
  settings: Settings;
  board: Board;
  players: PublicPlayer[];
  order: PlayerId[];
  turnIndex: number;
  turnNumber: number;
  phase: Phase;
  lastRoll: DiceRoll | null;
  robber: TileId;
  bank: Hand | null;
  bankCardCount: number;
  devDeckCount: number;
  devPlayedThisTurn: boolean;
  longestRoad: PlayerId | null;
  largestArmy: PlayerId | null;
  trades: TradeOffer[];
  ck: PublicCkGame | null;
  stats: Stats | null;
  log: LogEntry[];
}
