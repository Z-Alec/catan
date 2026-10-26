import { CARDS, RESOURCES } from '@hexlands/engine';
import { describe, expect, it } from 'vitest';
import { bundleEntries, CARD_DISPLAY_ORDER, RESOURCE_DISPLAY_ORDER } from './rules';

describe('card display order', () => {
  it('lists every resource and card exactly once, lumber first', () => {
    expect([...RESOURCE_DISPLAY_ORDER].sort()).toEqual([...RESOURCES].sort());
    expect([...CARD_DISPLAY_ORDER].sort()).toEqual([...CARDS].sort());
    expect(RESOURCE_DISPLAY_ORDER.slice(0, 2)).toEqual(['lumber', 'brick']);
  });

  it('orders bundle entries for display', () => {
    expect(bundleEntries({ ore: 1, coin: 2, brick: 3, lumber: 4 })).toEqual([
      ['lumber', 4],
      ['brick', 3],
      ['ore', 1],
      ['coin', 2],
    ]);
  });
});
