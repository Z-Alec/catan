import { COSTS, hasCards, moveCards, type Cost } from './cards.js';
import type { Action, CkGameState, CkPlayerState, GameEvent, GameState, Phase, Player, PlayerId } from './types.js';

export class RuleError extends Error {}

export function fail(message: string): never {
  throw new RuleError(message);
}

export interface Ctx {
  s: GameState;
  actor: PlayerId;
  auto: boolean;
  events: GameEvent[];
}

export type ActionOf<T extends Action['type']> = Extract<Action, { type: T }>;
export type PhaseKind = Phase['kind'];
export type RuleScope = 'base' | 'ck' | 'both';

export interface Rule<T extends Action['type']> {
  phases: readonly PhaseKind[];
  who: 'addressee' | 'anyone';
  scope: RuleScope;
  run: (ctx: Ctx, action: ActionOf<T>) => void;
}

export type RuleTable = { [T in Action['type']]: Rule<T> };

export function seat(s: GameState, id: PlayerId): Player {
  return s.players.find((p) => p.id === id) ?? fail('Unknown player');
}

export function ckOf(s: GameState): CkGameState {
  return s.ck ?? fail('Not a Cities & Knights game');
}

export function ckSeat(s: GameState, id: PlayerId): CkPlayerState {
  return seat(s, id).ck ?? fail('Not a Cities & Knights game');
}

export function pay(ctx: Ctx, cost: Cost): void {
  const hand = seat(ctx.s, ctx.actor).hand;
  if (!hasCards(hand, COSTS[cost])) fail('You cannot afford that');
  moveCards(hand, ctx.s.bank, COSTS[cost]);
}

export function requireIn<T>(items: readonly T[], item: T, message: string): void {
  if (!items.includes(item)) fail(message);
}

export function phaseIs<K extends PhaseKind>(s: GameState, kind: K): Extract<Phase, { kind: K }> {
  if (s.phase.kind !== kind) fail('You cannot do that right now');
  return s.phase as Extract<Phase, { kind: K }>;
}

export function isInteger(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}
