import { pick, randomInt, shuffleInPlace } from './rng.js';
import type { DiceMode, DiceRoll, EventDieFace, Rng } from './types.js';

const FACES = 6;
const OUTCOMES = FACES * FACES;
const RESHUFFLE_AT = 4;

const EVENT_DIE: readonly EventDieFace[] = ['barbarian', 'barbarian', 'barbarian', 'trade', 'politics', 'science'];

export function freshBalancedDeck(rng: Rng): number[] {
  return shuffleInPlace(rng, Array.from({ length: OUTCOMES }, (_, i) => i));
}

export function initialDiceDeck(mode: DiceMode, rng: Rng): number[] {
  return mode === 'balanced' ? freshBalancedDeck(rng) : [];
}

export function isDieFace(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= FACES;
}

export function rollEventDie(rng: Rng): EventDieFace {
  return pick(rng, EVENT_DIE);
}

function rollNumberDice(mode: DiceMode, rng: Rng, deck: number[]): { red: number; yellow: number; deck: number[] } {
  if (mode === 'random') return { red: randomInt(rng, FACES) + 1, yellow: randomInt(rng, FACES) + 1, deck };
  const source = deck.length <= RESHUFFLE_AT ? freshBalancedDeck(rng) : [...deck];
  const outcome = source.pop()!;
  return { red: Math.floor(outcome / FACES) + 1, yellow: (outcome % FACES) + 1, deck: source };
}

export function rollDice(mode: DiceMode, rng: Rng, deck: number[], withEvent: boolean): { roll: DiceRoll; deck: number[] } {
  const numbers = rollNumberDice(mode, rng, deck);
  const event = withEvent ? rollEventDie(rng) : null;
  return { roll: { red: numbers.red, yellow: numbers.yellow, event }, deck: numbers.deck };
}

export function rollTotal(roll: DiceRoll): number {
  return roll.red + roll.yellow;
}
