import { describe, expect, it } from 'vitest';
import {
  moduleShownInShell,
  shellVisibility,
  type ShellModule,
} from './module-visibility.js';

const base: ShellModule = {
  id: 'recipes',
  name: 'Recipes',
  description: 'Cook.',
  icon: 'book-open',
  categories: ['kitchen'],
  aliases: ['cookbook'],
  enabled: true,
  hidden: false,
  locked: false,
  unlocked: false,
};

describe('shellVisibility', () => {
  it('keeps disabled, hidden, and locked as different states', () => {
    const disabled = shellVisibility({ ...base, enabled: false, hidden: true });
    const hidden = shellVisibility({ ...base, hidden: true });
    const locked = shellVisibility({ ...base, locked: true, unlocked: false });
    const unlocked = shellVisibility({ ...base, locked: true, unlocked: true });

    expect(disabled.kind).toBe('disabled');
    expect(hidden.kind).toBe('hidden');
    expect(locked.kind).toBe('locked');
    expect(unlocked.kind).toBe('shown');
    expect(disabled.copy).not.toBe(hidden.copy);
    expect(hidden.copy).not.toBe(locked.copy);
    expect(disabled.copy).toContain('turned off');
    expect(hidden.copy).toContain('not turned off');
    expect(locked.copy).toContain('not turned off');
    expect(moduleShownInShell({ ...base, enabled: false })).toBe(false);
    expect(moduleShownInShell({ ...base, hidden: true })).toBe(false);
    expect(moduleShownInShell({ ...base, locked: true })).toBe(false);
    expect(moduleShownInShell(base)).toBe(true);
  });
});
