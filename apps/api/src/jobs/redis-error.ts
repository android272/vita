const CONNECTION_URL = /rediss?:\/\/\S+/gi;

export function redisErrorMessage(error: unknown): string {
  const detail = redactConnectionUrls(describeError(error));
  return `Redis is unreachable: ${detail}`;
}

function describeError(error: unknown): string {
  if (error instanceof AggregateError) {
    const parts = error.errors
      .map((cause) => describeError(cause))
      .filter((part) => part !== 'Unknown Redis error');
    if (parts.length > 0) {
      return parts.join('; ');
    }
  }

  if (error instanceof Error && error.message.trim() !== '') {
    return error.message.trim();
  }

  return 'Unknown Redis error';
}

function redactConnectionUrls(message: string): string {
  const redacted = message.replace(CONNECTION_URL, 'redis://***').trim();
  return redacted === '' ? 'Unknown Redis error' : redacted;
}
