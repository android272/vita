import { describe, expect, it } from 'vitest';
import { redisErrorMessage } from './redis-error.js';

describe('redisErrorMessage', () => {
  it('prefixes the client error and hides connection URLs', () => {
    const error = new Error(
      'connect ECONNREFUSED redis://:secret@127.0.0.1:6379/0',
    );

    expect(redisErrorMessage(error)).toBe(
      'Redis is unreachable: connect ECONNREFUSED redis://***',
    );
  });

  it('joins aggregate errors', () => {
    const error = new AggregateError([
      new Error('connect ECONNREFUSED 127.0.0.1:6379'),
      new Error('timeout'),
    ]);

    expect(redisErrorMessage(error)).toBe(
      'Redis is unreachable: connect ECONNREFUSED 127.0.0.1:6379; timeout',
    );
  });

  it('uses a fallback when the error has no message', () => {
    expect(redisErrorMessage('down')).toBe(
      'Redis is unreachable: Unknown Redis error',
    );
  });
});
