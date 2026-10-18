import { generateBoard } from './boardgen.js';
import { emptyHand, handOf } from './cards.js';
import { initialDiceDeck } from './dice.js';
import { shuffledProgressDecks } from './progressDeck.js';
import { shuffleInPlace } from './rng.js';
import type {
  Board,
  CkGameState,
  CkPlayerState,
  DevCard,
  Expansion,
  GameState,
  Player,
  PlayerColor,
  PlayerId,
  Rng,
  Settings,
  Stats,
} from './types.js';

export interface NewPlayer {
  id: PlayerId;
  name: string;
  color: PlayerColor;
}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
const EXTENDED_FROM = 5;

const BANK_SIZE: Record<Board['layout'], { resources: number; commodities: number }> = {
  standard: { resources: 19, commodities: 12 },
  extended: { resources: 24, commodities: 15 },
};

const DEV_DECK: Record<Board['layout'], Record<DevCard, number>> = {
  standard: { knight: 14, victoryPoint: 5, roadBuilding: 2, yearOfPlenty: 2, monopoly: 2 },
  extended: { knight: 20, victoryPoint: 5, roadBuilding: 3, yearOfPlenty: 3, monopoly: 3 },
};

const VP_TO_WIN: Record<Expansion, number> = { base: 10, ck: 13 };

export function defaultSettings(expansion: Expansion = 'base'): Settings {
  return {
    expansion,
    maxPlayers: 4,
    vpToWin: VP_TO_WIN[expansion],
    turnTimer: 'normal',
    discardLimit: 7,
    friendlyRobber: false,
    hiddenBank: false,
    dice: 'random',
  };
}

function newCkPlayer(): CkPlayerState {
  return {
    improvements: { trade: 0, politics: 0, science: 0 },
    progressCards: [],
    vpCards: [],
    knights: [],
    walls: [],
    defenderPoints: 0,
  };
}

function newPlayer({ id, name, color }: NewPlayer, expansion: Expansion): Player {
  return {
    id,
    name,
    color,
    hand: emptyHand(),
    settlements: [],
    cities: [],
    roads: [],
    devCards: [],
    knightsPlayed: 0,
    ck: expansion === 'ck' ? newCkPlayer() : null,
  };
}

function newCkGame(rng: Rng): CkGameState {
  return {
    barbarianPosition: 0,
    barbarianAttacks: 0,
    metropolises: { trade: null, politics: null, science: null },
    merchant: null,
    progressDecks: shuffledProgressDecks(rng),
    thisTurn: { fleetGood: null, craneDiscount: false },
  };
}

function emptyStats(players: NewPlayer[]): Stats {
  const perPlayer = <T>(value: () => T) => Object.fromEntries(players.map((p) => [p.id, value()]));
  return {
    rolls: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 2, 0])),
    resourcesGained: perPlayer(() => ({})),
    resourcesStolen: perPlayer(() => 0),
    tradesMade: perPlayer(() => 0),
    devCardsBought: perPlayer(() => 0),
  };
}

export function createGame(settings: Settings, players: NewPlayer[], seed: number): GameState {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`A game needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error('Player ids must be unique');

  const ck = settings.expansion === 'ck';
  const rng: Rng = { seed: seed | 0 };
  const layout: Board['layout'] = players.length >= EXTENDED_FROM ? 'extended' : 'standard';
  const { board, robber } = generateBoard(layout, rng);
  const devDeck = ck
    ? []
    : shuffleInPlace(
        rng,
        Object.entries(DEV_DECK[layout]).flatMap(([card, n]) => Array.from({ length: n }, () => card as DevCard)),
      );
  const order = shuffleInPlace(rng, players.map((p) => p.id));
  const balancedDiceDeck = initialDiceDeck(settings.dice, rng);
  const bankSize = BANK_SIZE[layout];

  return {
    settings,
    board,
    players: players.map((p) => newPlayer(p, settings.expansion)),
    order,
    turnIndex: 0,
    turnNumber: 0,
    phase: { kind: 'setup', round: 1, step: 'settlement', lastVertex: null },
    lastRoll: null,
    robber,
    bank: handOf(bankSize.resources, ck ? bankSize.commodities : 0),
    devDeck,
    devPlayedThisTurn: false,
    balancedDiceDeck,
    longestRoad: null,
    largestArmy: null,
    trades: [],
    nextTradeId: 1,
    ck: ck ? newCkGame(rng) : null,
    rng,
    stats: emptyStats(players),
    log: [],
  };
}
