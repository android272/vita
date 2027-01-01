import { describe, expect, it } from 'vitest';
import { parseLinkedFoodCli } from './linked-food-cli.js';

describe('parseLinkedFoodCli', () => {
  it('reads link, rebuild, priority, and source commands', () => {
    expect(
      parseLinkedFoodCli([
        'link',
        '--food',
        '11111111-1111-4111-8111-111111111111',
        '--food',
        '22222222-2222-4222-8222-222222222222',
      ]),
    ).toEqual({
      command: 'link',
      foodIds: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
    });
    expect(parseLinkedFoodCli(['rebuild'])).toEqual({
      command: 'rebuild',
      linkedFoodId: null,
    });
    expect(parseLinkedFoodCli(['priority'])).toEqual({
      command: 'priority',
      priority: null,
    });
    expect(
      parseLinkedFoodCli(['priority', '--set', 'CNF,USDA_FDC,OPEN_FOOD_FACTS']),
    ).toEqual({
      command: 'priority',
      priority: ['CNF', 'USDA_FDC', 'OPEN_FOOD_FACTS'],
    });
    expect(parseLinkedFoodCli(['remove-source', '--source', 'CNF'])).toEqual({
      command: 'remove-source',
      source: 'CNF',
    });
  });
});
