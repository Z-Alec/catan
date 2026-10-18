import { bundleSize, handSize, moveCards, PIECE_LIMITS } from './cards.js';
import { ckOf, ckSeat, seat, type Ctx } from './ctx.js';
import { occupancy, robberLocked, TILE_RESOURCE } from './rules.js';
import { awardLongestRoad } from './scoring.js';
import {
  COMMODITIES,
  RESOURCES,
  TRACKS,
  type Card,
  type CardBundle,
  type Commodity,
  type DiceRoll,
  type EventDieFace,
  type ImprovementTrack,
  type Phase,
  type PlayerId,
  type ProgressCard,
  type Terrain,
  type VertexId,
  type VpProgressCard,
} from './types.js';

const ROBBER_ROLL = 7;
const BARBARIAN_TRACK_LENGTH = 7;
const PROGRESS_HAND_LIMIT = 4;
const AQUEDUCT_LEVEL = 3;
const WALL_HAND_BONUS = 2;

const CITY_COMMODITY: Partial<Record<Terrain, Commodity>> = { forest: 'paper', pasture: 'cloth', mountains: 'coin' };
const VP_CARDS: readonly ProgressCard[] = ['printer', 'constitution'];

function isVpCard(card: ProgressCard): card is VpProgressCard {
  return VP_CARDS.includes(card);
}

function handLimit(s: Ctx['s'], player: PlayerId): number {
  const walls = seat(s, player).ck?.walls.length ?? 0;
  return s.settings.discardLimit + WALL_HAND_BONUS * walls;
}

function overfullProgressPlayers(s: Ctx['s']): PlayerId[] {
  return s.players.filter((p) => (p.ck?.progressCards.length ?? 0) > PROGRESS_HAND_LIMIT).map((p) => p.id);
}

export function withProgressDiscards(s: Ctx['s'], then: Phase): Phase {
  const pending = overfullProgressPlayers(s);
  return pending.length > 0 ? { kind: 'ckDiscardProgress', pending, then } : then;
}

export function drawProgress(ctx: Ctx, player: PlayerId, track: ImprovementTrack): void {
  const deck = ckOf(ctx.s).progressDecks[track];
  const card = deck.pop();
  if (card === undefined) return;
  ctx.events.push({ type: 'progressDrawn', player, track });
  const me = ckSeat(ctx.s, player);
  if (isVpCard(card)) {
    me.vpCards.push(card);
    ctx.events.push({ type: 'vpCardRevealed', player, card });
  } else {
    me.progressCards.push(card);
  }
}

export function downgradeCity(ctx: Ctx, player: PlayerId, vertex: VertexId): void {
  const me = seat(ctx.s, player);
  me.cities = me.cities.filter((v) => v !== vertex);
  const destroyed = me.settlements.length >= PIECE_LIMITS.settlements;
  if (!destroyed) me.settlements.push(vertex);
  if (me.ck) me.ck.walls = me.ck.walls.filter((v) => v !== vertex);
  ctx.events.push({ type: 'cityLost', player, at: vertex, destroyed });
  ctx.events.push(...awardLongestRoad(ctx.s));
}

function cityIsMetropolis(s: Ctx['s'], vertex: VertexId): boolean {
  return s.ck !== null && TRACKS.some((t) => s.ck!.metropolises[t]?.vertex === vertex);
}

export function losableCities(s: Ctx['s'], player: PlayerId): VertexId[] {
  return seat(s, player).cities.filter((v) => !cityIsMetropolis(s, v));
}

function knightStrength(s: Ctx['s'], player: PlayerId): number {
  return ckSeat(s, player).knights.reduce((sum, k) => sum + (k.active ? k.level : 0), 0);
}

function barbarianAttack(ctx: Ctx, then: Phase): Phase {
  const { s } = ctx;
  const ck = ckOf(s);
  const strength = s.players.reduce((sum, p) => sum + p.cities.length, 0);
  const contribution = new Map(s.players.map((p) => [p.id, knightStrength(s, p.id)]));
  const defense = [...contribution.values()].reduce((a, b) => a + b, 0);
  const victory = defense >= strength;
  let next = then;
  let defender: PlayerId | null = null;
  let losers: PlayerId[] = [];

  if (victory) {
    const best = Math.max(0, ...contribution.values());
    const top = s.order.filter((id) => best > 0 && contribution.get(id) === best);
    if (top.length === 1) {
      defender = top[0]!;
      ckSeat(s, defender).defenderPoints += 1;
    } else if (top.length > 1) {
      next = { kind: 'ckChooseProgress', pending: top, then };
    }
  } else {
    const exposed = s.order.filter((id) => losableCities(s, id).length > 0);
    const weakest = Math.min(...exposed.map((id) => contribution.get(id)!));
    losers = exposed.filter((id) => contribution.get(id) === weakest);
  }

  ctx.events.push({ type: 'barbarianAttack', strength, defense, won: victory, losers, defender });
  const choosing: PlayerId[] = [];
  for (const id of losers) {
    const cities = losableCities(s, id);
    if (cities.length === 1) downgradeCity(ctx, id, cities[0]!);
    else choosing.push(id);
  }
  if (choosing.length > 0) next = { kind: 'ckLoseCity', pending: choosing, then: next };

  for (const p of s.players) for (const k of p.ck!.knights) k.active = false;
  ck.barbarianPosition = 0;
  ck.barbarianAttacks += 1;
  return next;
}

function mayDrawOnGate(level: number, red: number): boolean {
  return level >= 1 && red <= level + 1;
}

function resolveEventDie(ctx: Ctx, face: EventDieFace, red: number, then: Phase): Phase {
  const { s } = ctx;
  const ck = ckOf(s);
  if (face === 'barbarian') {
    ck.barbarianPosition += 1;
    ctx.events.push({ type: 'barbariansAdvanced', position: ck.barbarianPosition });
    return ck.barbarianPosition >= BARBARIAN_TRACK_LENGTH ? barbarianAttack(ctx, then) : then;
  }
  for (const id of s.order) {
    if (mayDrawOnGate(ckSeat(s, id).improvements[face], red)) drawProgress(ctx, id, face);
  }
  return withProgressDiscards(s, then);
}

function produce(ctx: Ctx, total: number): Set<PlayerId> {
  const { s } = ctx;
  const owed = new Map<Card, Map<PlayerId, number>>([...RESOURCES, ...COMMODITIES].map((c) => [c, new Map()]));
  const topo = occupancy(s).topo;
  const buildingAt = new Map<number, { owner: PlayerId; city: boolean }>();
  for (const p of s.players) {
    for (const v of p.settlements) buildingAt.set(v, { owner: p.id, city: false });
    for (const v of p.cities) buildingAt.set(v, { owner: p.id, city: true });
  }
  const owe = (card: Card, owner: PlayerId, n: number) => {
    const perPlayer = owed.get(card)!;
    perPlayer.set(owner, (perPlayer.get(owner) ?? 0) + n);
  };
  for (const tile of s.board.tiles) {
    const resource = TILE_RESOURCE[tile.terrain];
    if (tile.token !== total || tile.id === s.robber || !resource) continue;
    for (const v of topo.tileVertices[tile.id]!) {
      const b = buildingAt.get(v);
      if (!b) continue;
      if (!b.city) {
        owe(resource, b.owner, 1);
        continue;
      }
      const commodity = s.ck ? CITY_COMMODITY[tile.terrain] : undefined;
      if (commodity) {
        owe(resource, b.owner, 1);
        owe(commodity, b.owner, 1);
      } else {
        owe(resource, b.owner, 2);
      }
    }
  }

  const gains: Partial<Record<PlayerId, CardBundle>> = {};
  for (const [card, perPlayer] of owed) {
    if (perPlayer.size === 0) continue;
    const totalOwed = [...perPlayer.values()].reduce((a, b) => a + b, 0);
    const available = s.bank[card];
    let payout: [PlayerId, number][] = [...perPlayer];
    if (totalOwed > available) {
      ctx.events.push({ type: 'bankShort', card });
      payout = perPlayer.size === 1 ? payout.map(([id, n]) => [id, Math.min(n, available)]) : [];
    }
    for (const [id, n] of payout) {
      if (n === 0) continue;
      moveCards(s.bank, seat(s, id).hand, { [card]: n });
      const bundle = (gains[id] ??= {});
      bundle[card] = (bundle[card] ?? 0) + n;
      const stat = (s.stats.resourcesGained[id] ??= {});
      stat[card] = (stat[card] ?? 0) + n;
    }
  }
  if (Object.keys(gains).length > 0) ctx.events.push({ type: 'produced', gains });
  return new Set(Object.keys(gains) as PlayerId[]);
}

function aqueductPending(s: Ctx['s'], gained: Set<PlayerId>): PlayerId[] {
  if (!s.ck || bundleSize(Object.fromEntries(RESOURCES.map((r) => [r, s.bank[r]]))) === 0) return [];
  return s.order.filter((id) => !gained.has(id) && ckSeat(s, id).improvements.science >= AQUEDUCT_LEVEL);
}

export function resolveRoll(ctx: Ctx, roll: DiceRoll): void {
  const { s } = ctx;
  s.lastRoll = roll;
  const total = roll.red + roll.yellow;
  s.stats.rolls[total] = (s.stats.rolls[total] ?? 0) + 1;
  ctx.events.push({ type: 'rolled', player: ctx.actor, roll });

  let next: Phase = { kind: 'main' };
  if (total === ROBBER_ROLL) {
    if (!robberLocked(s)) next = { kind: 'moveRobber', then: next };
    const pending: Partial<Record<PlayerId, number>> = {};
    for (const p of s.players) {
      const size = handSize(p.hand);
      if (size > handLimit(s, p.id)) pending[p.id] = Math.floor(size / 2);
    }
    if (Object.keys(pending).length > 0) next = { kind: 'discard', pending, then: next };
  } else {
    const gained = produce(ctx, total);
    const thirsty = aqueductPending(s, gained);
    if (thirsty.length > 0) next = { kind: 'ckChooseAqueduct', pending: thirsty, then: next };
  }
  if (s.ck && roll.event) next = resolveEventDie(ctx, roll.event, roll.red, next);
  s.phase = next;
}
