import { describe, expect, it } from 'vitest';
import {
  moduleDisabledState,
  moduleHiddenState,
  moduleLockedState,
} from './module-state.js';

describe('module availability states', () => {
  it('does not collapse Disabled, Locked, and Hidden into one flag', () => {
    const disabled = moduleDisabledState('recipes', false);
    const privacy = {
      userId: 'user-1',
      householdId: 'household-1',
      moduleId: 'recipes',
      locked: true,
      hidden: true,
    };
    const locked = moduleLockedState(privacy);
    const hidden = moduleHiddenState(privacy);

    expect(disabled).toEqual({
      kind: 'disabled',
      moduleId: 'recipes',
      enabled: false,
    });
    expect(locked.kind).toBe('locked');
    expect(hidden.kind).toBe('hidden');
    expect(locked).not.toHaveProperty('enabled');
    expect(hidden).not.toHaveProperty('enabled');
    expect(disabled).not.toHaveProperty('locked');
    expect(disabled).not.toHaveProperty('hidden');
    expect(locked.locked).toBe(true);
    expect(hidden.hidden).toBe(true);
  });
});
