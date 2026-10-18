import { randomInt, shuffleInPlace } from './rng.js';
import type { DiceMode, DiceRoll, Rng } from './types.js';

const FACES = 6;
const OUTCOMES = FACES * FACES;
const RESHUFFLE_AT = 4;

export function freshBalancedDeck(rng: Rng): number[] {
  return shuffleInPlace(rng, Array.from({ length: OUTCOMES }, (_, i) => i));
}

export function initialDiceDeck(mode: DiceMode, rng: Rng): number[] {
  return mode === 'balanced' ? freshBalancedDeck(rng) : [];
}

export function rollDice(mode: DiceMode, rng: Rng, deck: number[]): { roll: DiceRoll; deck: number[] } {
  if (mode === 'random') {
    return { roll: { red: randomInt(rng, FACES) + 1, yellow: randomInt(rng, FACES) + 1, event: null }, deck };
  }
  const source = deck.length <= RESHUFFLE_AT ? freshBalancedDeck(rng) : [...deck];
  const outcome = source.pop()!;
  return {
    roll: { red: Math.floor(outcome / FACES) + 1, yellow: (outcome % FACES) + 1, event: null },
    deck: source,
  };
}

export function rollTotal(roll: DiceRoll): number {
  return roll.red + roll.yellow;
}
