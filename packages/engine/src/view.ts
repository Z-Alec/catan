import { handSize } from './cards.js';
import { longestRoadLength, occupancy, publicVictoryPoints } from './rules.js';
import { victoryPoints } from './scoring.js';
import type { GameState, GameView, LogEntry, PlayerId, PublicCkGame, PublicCkPlayer, PublicPlayer } from './types.js';

function redactEntry(entry: LogEntry, viewer: PlayerId | null): LogEntry {
  const { event } = entry;
  if (event.type !== 'stole' || event.card === null) return entry;
  const involved = viewer === event.thief || viewer === event.victim;
  return involved ? entry : { ...entry, event: { ...event, card: null } };
}

function publicCk(state: GameState, viewer: PlayerId | null): PublicCkGame | null {
  if (!state.ck) return null;
  const { progressDecks, ...rest } = state.ck;
  return {
    ...structuredClone(rest),
    progressDeckCounts: {
      trade: progressDecks.trade.length,
      politics: progressDecks.politics.length,
      science: progressDecks.science.length,
    },
  };
}

function publicCkPlayer(p: GameState['players'][number], visible: boolean): PublicCkPlayer | null {
  if (!p.ck) return null;
  const { progressCards, ...rest } = p.ck;
  return {
    ...structuredClone(rest),
    progressCardCount: progressCards.length,
    progressCards: visible ? [...progressCards] : null,
  };
}

function seesHandOf(state: GameState, viewer: PlayerId | null, target: PlayerId): boolean {
  if (viewer === target) return true;
  const phase = state.phase;
  return phase.kind === 'ckMasterMerchant' && phase.victim === target && viewer === state.order[state.turnIndex];
}

function seesProgressOf(state: GameState, viewer: PlayerId | null, target: PlayerId): boolean {
  if (viewer === target) return true;
  const phase = state.phase;
  return phase.kind === 'ckSpy' && phase.victim === target && viewer === state.order[state.turnIndex];
}

export function viewFor(state: GameState, player: PlayerId | null): GameView {
  const gameOver = state.phase.kind === 'gameOver';
  const occ = occupancy(state);
  const players: PublicPlayer[] = state.players.map((p) => {
    const isYou = p.id === player;
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      cardCount: handSize(p.hand),
      hand: seesHandOf(state, player, p.id) ? structuredClone(p.hand) : null,
      devCardCount: p.devCards.length,
      devCards: isYou ? structuredClone(p.devCards) : null,
      knightsPlayed: p.knightsPlayed,
      settlements: [...p.settlements],
      cities: [...p.cities],
      roads: [...p.roads],
      publicVp: publicVictoryPoints(state, p.id),
      vp: isYou || gameOver ? victoryPoints(state, p.id) : null,
      longestRoadLength: longestRoadLength(occ, p.id),
      ck: publicCkPlayer(p, seesProgressOf(state, player, p.id)),
    };
  });

  return {
    you: player,
    settings: structuredClone(state.settings),
    board: structuredClone(state.board),
    players,
    order: [...state.order],
    turnIndex: state.turnIndex,
    turnNumber: state.turnNumber,
    phase: structuredClone(state.phase),
    lastRoll: state.lastRoll ? { ...state.lastRoll } : null,
    robber: state.robber,
    bank: state.settings.hiddenBank ? null : structuredClone(state.bank),
    bankCardCount: handSize(state.bank),
    devDeckCount: state.devDeck.length,
    devPlayedThisTurn: state.devPlayedThisTurn,
    longestRoad: state.longestRoad,
    largestArmy: state.largestArmy,
    trades: structuredClone(state.trades),
    ck: publicCk(state, player),
    stats: gameOver ? structuredClone(state.stats) : null,
    log: state.log.map((entry) => redactEntry(entry, player)),
  };
}
