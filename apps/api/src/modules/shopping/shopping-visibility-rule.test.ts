import { describe, expect, it } from 'vitest';
import { canSeeShoppingItem } from './shopping-visibility-rule.js';

describe('canSeeShoppingItem', () => {
  it('lets every household member see a HOUSEHOLD item', () => {
    expect(
      canSeeShoppingItem(
        {
          visibility: 'HOUSEHOLD',
          createdBy: 'creator',
          visibleUserIds: [],
        },
        'other',
      ),
    ).toBe(true);
  });

  it('limits PRIVATE items to the creator', () => {
    const item = {
      visibility: 'PRIVATE' as const,
      createdBy: 'creator',
      visibleUserIds: [],
    };
    expect(canSeeShoppingItem(item, 'creator')).toBe(true);
    expect(canSeeShoppingItem(item, 'other')).toBe(false);
  });

  it('lets the creator and selected members see SELECTED_USERS items', () => {
    const item = {
      visibility: 'SELECTED_USERS' as const,
      createdBy: 'creator',
      visibleUserIds: ['cook'],
    };
    expect(canSeeShoppingItem(item, 'creator')).toBe(true);
    expect(canSeeShoppingItem(item, 'cook')).toBe(true);
    expect(canSeeShoppingItem(item, 'other')).toBe(false);
  });
});
