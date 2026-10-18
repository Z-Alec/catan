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
export type TurnTimer = 'off' | 'slow' | 'normal' | 'fast';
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

export type ImprovementTrack = 'trade' | 'politics' | 'science';
export const TRACK_COMMODITY: Record<ImprovementTrack, Commodity> = {
  trade: 'cloth',
  politics: 'coin',
  science: 'paper',
};

export type ProgressCard =
  | 'alchemist' | 'crane' | 'engineer' | 'inventor' | 'irrigation' | 'medicine' | 'mining' | 'printer' | 'roadBuildingProgress' | 'smith'
  | 'bishop' | 'constitution' | 'deserter' | 'diplomat' | 'intrigue' | 'saboteur' | 'spy' | 'warlord' | 'wedding'
  | 'commercialHarbor' | 'masterMerchant' | 'merchant' | 'merchantFleet' | 'resourceMonopoly' | 'tradeMonopoly';

export type KnightLevel = 1 | 2 | 3;

export interface Knight {
  vertex: VertexId;
  level: KnightLevel;
  active: boolean;
  activatedOnTurn: number | null;
  actedOnTurn: number | null;
}

export interface CkPlayerState {
  improvements: Record<ImprovementTrack, number>;
  progressCards: ProgressCard[];
  knights: Knight[];
  walls: VertexId[];
  metropolises: Partial<Record<ImprovementTrack, VertexId>>;
  defenderPoints: number;
  printerPoints: number;
  constitutionPoints: number;
  merchantFleet: Resource | Commodity | null;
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

export type Phase =
  | { kind: 'setup'; round: 1 | 2; step: 'settlement' | 'road'; lastVertex: VertexId | null }
  | { kind: 'preRoll' }
  | { kind: 'discard'; pending: Partial<Record<PlayerId, number>>; then: Phase }
  | { kind: 'moveRobber'; then: Phase }
  | { kind: 'steal'; candidates: PlayerId[]; then: Phase }
  | { kind: 'main' }
  | { kind: 'roadBuilding'; remaining: number; then: Phase }
  | { kind: 'ckChooseProgress'; pending: PlayerId[]; track: ImprovementTrack; then: Phase }
  | { kind: 'ckLoseCity'; pending: PlayerId[]; then: Phase }
  | { kind: 'ckChooseAqueduct'; pending: PlayerId[]; then: Phase }
  | { kind: 'ckDisplacedKnight'; owner: PlayerId; knight: Knight; then: Phase }
  | { kind: 'ckProgressPrompt'; card: ProgressCard; actor: PlayerId; data: Record<string, unknown>; then: Phase }
  | { kind: 'gameOver'; winner: PlayerId };

export type EventDieFace = 'barbarian' | ImprovementTrack;

export interface DiceRoll {
  red: number;
  yellow: number;
  event: EventDieFace | null;
}

export interface CkGameState {
  barbarianPosition: number;
  barbarianAttacks: number;
  robberActive: boolean;
  merchant: { tile: TileId; owner: PlayerId } | null;
  progressDecks: Record<ImprovementTrack, ProgressCard[]>;
}

export interface Rng {
  seed: number;
}

export interface Stats {
  rolls: Record<number, number>;
  resourcesGained: Record<PlayerId, Partial<Hand>>;
  resourcesStolen: Record<PlayerId, number>;
  tradesMade: Record<PlayerId, number>;
  devCardsBought: Record<PlayerId, number>;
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
  | { type: 'tradeOffered'; trade: TradeId; from: PlayerId }
  | { type: 'longestRoad'; player: PlayerId | null }
  | { type: 'largestArmy'; player: PlayerId | null }
  | { type: 'turnEnded'; player: PlayerId; auto: boolean }
  | { type: 'improved'; player: PlayerId; track: ImprovementTrack; level: number }
  | { type: 'metropolis'; player: PlayerId; track: ImprovementTrack }
  | { type: 'barbariansAdvanced'; position: number }
  | { type: 'barbarianAttack'; strength: number; defense: number; won: boolean; losers: PlayerId[]; defender: PlayerId | null }
  | { type: 'progressDrawn'; player: PlayerId; track: ImprovementTrack }
  | { type: 'progressPlayed'; player: PlayerId; card: ProgressCard }
  | { type: 'knight'; player: PlayerId; action: 'built' | 'activated' | 'promoted' | 'moved' | 'displaced' | 'chasedRobber'; at: VertexId }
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
  | { type: 'buildWall'; vertex: VertexId }
  | { type: 'improve'; track: ImprovementTrack }
  | { type: 'buildKnight'; vertex: VertexId }
  | { type: 'activateKnight'; vertex: VertexId }
  | { type: 'promoteKnight'; vertex: VertexId }
  | { type: 'moveKnight'; from: VertexId; to: VertexId }
  | { type: 'chaseRobber'; knight: VertexId; tile: TileId }
  | { type: 'relocateKnight'; to: VertexId | null }
  | { type: 'chooseProgressCard'; card: ProgressCard }
  | { type: 'chooseAqueduct'; card: Resource }
  | { type: 'loseCity'; vertex: VertexId }
  | { type: 'playProgress'; card: ProgressCard; data?: Record<string, unknown> }
  | { type: 'answerProgressPrompt'; data: Record<string, unknown> }
  | { type: 'discardProgress'; card: ProgressCard };

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };

export interface PublicPlayer {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  cardCount: number;
  hand: Hand | null;
  devCardCount: number;
  devCards: OwnedDevCard[] | null;
  progressCardCount: number;
  progressCards: ProgressCard[] | null;
  knightsPlayed: number;
  settlements: VertexId[];
  cities: VertexId[];
  roads: EdgeId[];
  publicVp: number;
  vp: number | null;
  longestRoadLength: number;
  ck: Omit<CkPlayerState, 'progressCards'> | null;
}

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
  ck: Omit<CkGameState, 'progressDecks'> & { progressDeckCounts: Record<ImprovementTrack, number> } | null;
  stats: Stats | null;
  log: LogEntry[];
}
