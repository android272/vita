import { describe, expect, it } from 'vitest';
import { parseExampleJobResult, runExampleJob } from './example-job.js';

describe('runExampleJob', () => {
  it('trims and returns the message', () => {
    expect(runExampleJob({ message: '  hello  ' })).toEqual({
      message: 'hello',
    });
  });

  it('rejects an empty message', () => {
    expect(() => runExampleJob({ message: '   ' })).toThrow(
      /Example job message is empty/,
    );
  });

  it('rejects a payload that is not a string message', () => {
    expect(() => runExampleJob({ message: 1 })).toThrow(
      /Example job message must be a string/,
    );
    expect(() => runExampleJob(null)).toThrow(
      /Example job message must be a string/,
    );
  });
});

describe('parseExampleJobResult', () => {
  it('accepts a non-empty message', () => {
    expect(parseExampleJobResult({ message: 'hello' })).toEqual({
      message: 'hello',
    });
  });

  it('rejects an unexpected result', () => {
    expect(() => parseExampleJobResult({ message: '  ' })).toThrow(
      /unexpected result/,
    );
    expect(() => parseExampleJobResult('hello')).toThrow(/unexpected result/);
  });
});
