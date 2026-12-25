import { describe, expect, it } from 'vitest';
import {
  SensitivityChangeError,
  parseRecordSensitivity,
  sensitivityForChange,
  sensitivityForCreate,
} from './sensitivity-rule.js';

const kitchen = {
  defaultSensitivity: 'STANDARD' as const,
  mandatorySensitivity: 'STANDARD' as const,
};

const locked = {
  defaultSensitivity: 'SENSITIVE' as const,
  mandatorySensitivity: 'SENSITIVE' as const,
};

describe('record sensitivity rules', () => {
  it('starts a new record at the module default', () => {
    expect(sensitivityForCreate(kitchen)).toBe('STANDARD');
    expect(sensitivityForCreate(locked)).toBe('SENSITIVE');
  });

  it('lets a user raise a record from Standard to Sensitive', () => {
    expect(sensitivityForChange(kitchen, 'STANDARD', 'SENSITIVE')).toBe(
      'SENSITIVE',
    );
  });

  it('lets a user lower Sensitive to Standard when the module mandatory level is Standard', () => {
    expect(sensitivityForChange(kitchen, 'SENSITIVE', 'STANDARD')).toBe(
      'STANDARD',
    );
  });

  it('rejects lowering below the module mandatory sensitivity', () => {
    expect(() => sensitivityForChange(locked, 'SENSITIVE', 'STANDARD')).toThrow(
      SensitivityChangeError,
    );
    expect(() => sensitivityForCreate(locked, 'STANDARD')).toThrow(
      /mandatory|SENSITIVE|lower/,
    );
  });

  it('rejects a third sensitivity tier', () => {
    expect(() => parseRecordSensitivity('CONFIDENTIAL')).toThrow(
      SensitivityChangeError,
    );
  });
});
