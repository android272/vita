import { describe, expect, it } from 'vitest';
import { ReferenceDataRegistry } from './reference-data.registry.js';
import { UnregisteredReferenceValueError } from './reference-data.errors.js';
import {
  parseAmountRange,
  wouldCreateClassificationCycle,
} from './reference-data.validation.js';
import { parseReferenceSearchParams } from './reference-search.js';
import { requireActor } from './reference-data.actor.js';
import { ReferenceDataActorRequiredError } from './reference-data.errors.js';

describe('ReferenceDataRegistry', () => {
  it('rejects an unregistered entity kind', () => {
    const registry = new ReferenceDataRegistry();
    registry.registerDomain({
      domain: 'materia-medica',
      entityKinds: ['plant'],
      identifierSchemes: ['latin'],
      relationshipTypes: ['derived_from'],
      claimTypes: ['safety'],
    });
    expect(() =>
      registry.requireEntityKind('materia-medica', 'essential_oil'),
    ).toThrow(UnregisteredReferenceValueError);
    expect(registry.requireEntityKind('materia-medica', 'plant')).toBe('plant');
  });
});

describe('reference-data validation', () => {
  it('rejects an inverted amount range', () => {
    expect(() =>
      parseAmountRange({
        amountMin: '10',
        amountMax: '1',
        amountUnit: '%',
      }),
    ).toThrow(/minimum cannot be greater/);
  });

  it('detects a classification cycle', () => {
    const parents = new Map<string, string | null>([
      ['a', 'b'],
      ['b', 'a'],
    ]);
    expect(
      wouldCreateClassificationCycle('a', 'b', (id) => parents.get(id) ?? null),
    ).toBe(true);
  });
});

describe('reference search params', () => {
  it('bounds pagination', () => {
    expect(() =>
      parseReferenceSearchParams({ q: 'lavender', limit: 500 }),
    ).toThrow(/Limit/);
    expect(parseReferenceSearchParams({ q: 'lavender' }).limit).toBe(20);
  });
});

describe('reference-data actor', () => {
  it('requires an actor', () => {
    expect(() => requireActor(undefined)).toThrow(
      ReferenceDataActorRequiredError,
    );
  });
});
