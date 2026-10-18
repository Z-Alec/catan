import { hasCards, moveCards, PIECE_LIMITS } from './cards.js';
import { ckOf, ckSeat, fail, pay, phaseIs, requireIn, seat, type ActionOf, type Ctx } from './ctx.js';
import { legalPlacements } from './hints.js';
import { displaceTargets, improvementPrice, knightMoveTargets, knightPlacementVertices, occupancy } from './rules.js';
import { awardLongestRoad } from './scoring.js';
import { downgradeCity, drawProgress, losableCities, withProgressDiscards } from './production.js';
import { trackOf } from './progressDeck.js';
import {
  RESOURCES,
  TRACKS,
  type ImprovementTrack,
  type Knight,
  type KnightLevel,
  type KnightStatus,
  type Phase,
  type PlayerId,
  type VertexId,
} from './types.js';

const METROPOLIS_LEVEL = 4;
export const POLITICS_PROMOTE_LEVEL = 3;
const MAX_BASIC_KNIGHT_LEVEL = 2;

export function knightAt(ctx: Ctx, owner: PlayerId, vertex: VertexId): Knight {
  return ckSeat(ctx.s, owner).knights.find((k) => k.vertex === vertex) ?? fail('You have no knight there');
}

export function knightsAtLevel(ctx: Ctx, owner: PlayerId, level: KnightLevel): number {
  return ckSeat(ctx.s, owner).knights.filter((k) => k.level === level).length;
}

function newKnight(vertex: VertexId, level: KnightLevel, turn: number | null): Knight {
  return { vertex, level, active: false, activatedOnTurn: null, promotedOnTurn: turn };
}

function maxKnightLevel(ctx: Ctx, owner: PlayerId): KnightLevel {
  return ckSeat(ctx.s, owner).improvements.politics >= POLITICS_PROMOTE_LEVEL ? 3 : MAX_BASIC_KNIGHT_LEVEL;
}

export function canPromote(ctx: Ctx, owner: PlayerId, knight: KnightStatus): KnightLevel | null {
  if (knight.level >= maxKnightLevel(ctx, owner)) return null;
  const next = (knight.level + 1) as KnightLevel;
  return knightsAtLevel(ctx, owner, next) < PIECE_LIMITS.knightsPerLevel ? next : null;
}

export function buildWall(ctx: Ctx, { vertex }: ActionOf<'buildWall'>): void {
  requireIn(legalPlacements(ctx.s, ctx.actor).walls, vertex, 'You cannot build a wall there');
  pay(ctx, 'wall');
  ckSeat(ctx.s, ctx.actor).walls.push(vertex);
  ctx.events.push({ type: 'placed', player: ctx.actor, piece: 'wall', at: vertex });
}

export function placeKnight(ctx: Ctx, vertex: VertexId, level: KnightLevel): void {
  requireIn(knightPlacementVertices(occupancy(ctx.s), ctx.actor), vertex, 'You cannot place a knight there');
  if (knightsAtLevel(ctx, ctx.actor, level) >= PIECE_LIMITS.knightsPerLevel) fail('You have no knight of that rank left');
  ckSeat(ctx.s, ctx.actor).knights.push(newKnight(vertex, level, null));
  ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'built', at: vertex });
  ctx.events.push(...awardLongestRoad(ctx.s));
}

export function buildKnight(ctx: Ctx, { vertex }: ActionOf<'buildKnight'>): void {
  if (knightsAtLevel(ctx, ctx.actor, 1) >= PIECE_LIMITS.knightsPerLevel) fail('You have no basic knight left');
  requireIn(knightPlacementVertices(occupancy(ctx.s), ctx.actor), vertex, 'You cannot place a knight there');
  pay(ctx, 'knight');
  placeKnight(ctx, vertex, 1);
}

export function activateKnight(ctx: Ctx, { vertex }: ActionOf<'activateKnight'>): void {
  const knight = knightAt(ctx, ctx.actor, vertex);
  if (knight.active) fail('That knight is already active');
  pay(ctx, 'activateKnight');
  knight.active = true;
  knight.activatedOnTurn = ctx.s.turnNumber;
  ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'activated', at: vertex });
}

export function promoteFree(ctx: Ctx, knight: Knight): void {
  const next = canPromote(ctx, ctx.actor, knight);
  if (next === null) fail('That knight cannot be promoted');
  knight.level = next;
  knight.promotedOnTurn = ctx.s.turnNumber;
  ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'promoted', at: knight.vertex });
}

export function promoteKnight(ctx: Ctx, { vertex }: ActionOf<'promoteKnight'>): void {
  const knight = knightAt(ctx, ctx.actor, vertex);
  if (knight.promotedOnTurn === ctx.s.turnNumber) fail('You already promoted that knight this turn');
  if (canPromote(ctx, ctx.actor, knight) === null) fail('That knight cannot be promoted');
  pay(ctx, 'promoteKnight');
  promoteFree(ctx, knight);
}

function readyKnight(ctx: Ctx, vertex: VertexId): Knight {
  const knight = knightAt(ctx, ctx.actor, vertex);
  if (!knight.active) fail('That knight is not active');
  if (knight.activatedOnTurn === ctx.s.turnNumber) fail('A knight cannot act on the turn it was activated');
  return knight;
}

function spend(knight: Knight): void {
  knight.active = false;
}

export function displaceKnightAt(ctx: Ctx, target: VertexId, then: Phase): Phase {
  const occ = occupancy(ctx.s);
  const foe = occ.knightAt[target] ?? fail('No knight there');
  const owner = ckSeat(ctx.s, foe.owner);
  owner.knights = owner.knights.filter((k) => k.vertex !== target);
  const { vertex: _vertex, owner: _owner, ...status } = foe;
  ctx.events.push({ type: 'knight', player: foe.owner, deed: 'displaced', at: target });
  const after = occupancy(ctx.s);
  const canStay = knightMoveTargets(after, foe.owner, target).length > 0;
  return canStay ? { kind: 'ckDisplacedKnight', owner: foe.owner, from: target, knight: status, then } : then;
}

export function moveKnight(ctx: Ctx, { from, to }: ActionOf<'moveKnight'>): void {
  const knight = readyKnight(ctx, from);
  const occ = occupancy(ctx.s);
  const canMove = knightMoveTargets(occ, ctx.actor, from).includes(to);
  const canDisplace = displaceTargets(occ, ctx.actor, from, knight.level).includes(to);
  if (!canMove && !canDisplace) fail('Your knight cannot reach that spot');
  const then: Phase = ctx.s.phase;
  const next = canDisplace ? displaceKnightAt(ctx, to, then) : then;
  knight.vertex = to;
  spend(knight);
  ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'moved', at: to });
  ctx.events.push(...awardLongestRoad(ctx.s));
  ctx.s.phase = next;
}

export function relocateKnight(ctx: Ctx, { to }: ActionOf<'relocateKnight'>): void {
  const phase = phaseIs(ctx.s, 'ckDisplacedKnight');
  if (phase.owner !== ctx.actor) fail('That is not your knight');
  requireIn(knightMoveTargets(occupancy(ctx.s), ctx.actor, phase.from), to, 'Your knight cannot reach that spot');
  ckSeat(ctx.s, ctx.actor).knights.push({ ...phase.knight, vertex: to });
  ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'moved', at: to });
  ctx.events.push(...awardLongestRoad(ctx.s));
  ctx.s.phase = phase.then;
}

export function removeKnight(ctx: Ctx, { vertex }: ActionOf<'removeKnight'>): void {
  const { s } = ctx;
  if (s.phase.kind === 'ckDisplacedKnight') {
    if (s.phase.owner !== ctx.actor || s.phase.from !== vertex) fail('That is not your displaced knight');
    ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'removed', at: vertex });
    s.phase = s.phase.then;
    return;
  }
  const phase = phaseIs(s, 'ckDeserter');
  if (phase.victim !== ctx.actor) fail('You were not asked to remove a knight');
  const me = ckSeat(s, ctx.actor);
  const knight = knightAt(ctx, ctx.actor, vertex);
  me.knights = me.knights.filter((k) => k !== knight);
  ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'removed', at: vertex });
  ctx.events.push(...awardLongestRoad(s));
  const beneficiary = s.order[s.turnIndex]!;
  const spare = knightsAtLevel(ctx, beneficiary, knight.level) < PIECE_LIMITS.knightsPerLevel;
  const spots = knightPlacementVertices(occupancy(s), beneficiary).length > 0;
  s.phase = spare && spots ? { kind: 'ckPlaceKnight', level: knight.level, then: phase.then } : phase.then;
}

export function chaseRobber(ctx: Ctx, { knight: vertex }: ActionOf<'chaseRobber'>): void {
  const { s } = ctx;
  const knight = readyKnight(ctx, vertex);
  const topo = occupancy(s).topo;
  if (!topo.vertexTiles[vertex]!.includes(s.robber)) fail('That knight is not next to the robber');
  if (s.ck && s.ck.barbarianAttacks === 0) fail('The robber stays put until the first barbarian attack');
  spend(knight);
  ctx.events.push({ type: 'knight', player: ctx.actor, deed: 'chasedRobber', at: vertex });
  s.phase = { kind: 'moveRobber', then: s.phase };
}

export function improve(ctx: Ctx, { track }: ActionOf<'improve'>): void {
  const { s } = ctx;
  const me = seat(s, ctx.actor);
  const ck = me.ck ?? fail('Not a Cities & Knights game');
  requireIn(TRACKS, track, 'Pick a track');
  const price = improvementPrice(s, ctx.actor, track) ?? fail('You cannot improve that track now');
  if (!hasCards(me.hand, price)) fail('You cannot afford that');
  moveCards(me.hand, s.bank, price);
  ckOf(s).thisTurn.craneDiscount = false;
  const level = ck.improvements[track] + 1;
  ck.improvements[track] = level;
  ctx.events.push({ type: 'improved', player: ctx.actor, track, level });
  if (level >= METROPOLIS_LEVEL) offerMetropolis(ctx, track);
}

function offerMetropolis(ctx: Ctx, track: ImprovementTrack): void {
  const { s } = ctx;
  const holder = ckOf(s).metropolises[track];
  const myLevel = ckSeat(s, ctx.actor).improvements[track];
  if (holder?.owner === ctx.actor) return;
  if (holder && ckSeat(s, holder.owner).improvements[track] >= myLevel) return;
  const free = seat(s, ctx.actor).cities.filter((v) => !isMetropolisVertex(ctx, v));
  if (free.length === 0) return;
  s.phase = { kind: 'ckPlaceMetropolis', player: ctx.actor, track, then: s.phase };
}

function isMetropolisVertex(ctx: Ctx, v: VertexId): boolean {
  const m = ckOf(ctx.s).metropolises;
  return Object.values(m).some((x) => x?.vertex === v);
}

export function placeMetropolis(ctx: Ctx, { vertex }: ActionOf<'placeMetropolis'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckPlaceMetropolis');
  if (phase.player !== ctx.actor) fail('Not your metropolis to place');
  const cities = seat(s, ctx.actor).cities.filter((v) => !isMetropolisVertex(ctx, v));
  requireIn(cities, vertex, 'Pick one of your plain cities');
  const previous = ckOf(s).metropolises[phase.track];
  ckOf(s).metropolises[phase.track] = { owner: ctx.actor, vertex };
  ctx.events.push({ type: 'metropolis', player: ctx.actor, track: phase.track, at: vertex, takenFrom: previous?.owner ?? null });
  s.phase = phase.then;
}

export function loseCity(ctx: Ctx, { vertex }: ActionOf<'loseCity'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckLoseCity');
  if (!phase.pending.includes(ctx.actor)) fail('You do not lose a city');
  requireIn(losableCities(s, ctx.actor), vertex, 'That is not one of your cities');
  downgradeCity(ctx, ctx.actor, vertex);
  const pending = phase.pending.filter((id) => id !== ctx.actor);
  s.phase = pending.length > 0 ? { ...phase, pending } : phase.then;
}

export function chooseAqueduct(ctx: Ctx, { card }: ActionOf<'chooseAqueduct'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckChooseAqueduct');
  if (!phase.pending.includes(ctx.actor)) fail('You have no aqueduct draw');
  requireIn(RESOURCES, card, 'Pick a resource');
  if (s.bank[card] === 0) fail('The bank has none of that');
  moveCards(s.bank, seat(s, ctx.actor).hand, { [card]: 1 });
  ctx.events.push({ type: 'aqueduct', player: ctx.actor, card });
  const pending = phase.pending.filter((id) => id !== ctx.actor);
  s.phase = pending.length > 0 ? { ...phase, pending } : phase.then;
}

export function chooseProgressTrack(ctx: Ctx, { track }: ActionOf<'chooseProgressTrack'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckChooseProgress');
  if (!phase.pending.includes(ctx.actor)) fail('You have no progress card to draw');
  requireIn(TRACKS, track, 'Pick a track');
  drawProgress(ctx, ctx.actor, track);
  const pending = phase.pending.filter((id) => id !== ctx.actor);
  s.phase = pending.length > 0 ? { ...phase, pending } : withProgressDiscards(s, phase.then);
}

export function discardProgress(ctx: Ctx, { card }: ActionOf<'discardProgress'>): void {
  const { s } = ctx;
  const phase = phaseIs(s, 'ckDiscardProgress');
  if (!phase.pending.includes(ctx.actor)) fail('You do not need to discard');
  const me = ckSeat(s, ctx.actor);
  const index = me.progressCards.indexOf(card);
  if (index === -1) fail('You do not have that card');
  me.progressCards.splice(index, 1);
  const track = trackOf(card);
  ckOf(s).progressDecks[track].unshift(card);
  ctx.events.push({ type: 'progressDiscarded', player: ctx.actor, track });
  s.phase = withProgressDiscards(s, phase.then);
}
