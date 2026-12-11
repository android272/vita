const CONNECTION_URL = /postgres(?:ql)?:\/\/\S+/gi;

export function databaseErrorMessage(error: unknown): string {
  const detail = redactConnectionUrls(describeError(error));
  return `Database is unreachable: ${detail}`;
}

function describeError(error: unknown): string {
  if (error instanceof AggregateError) {
    const parts = error.errors
      .map((cause) => describeError(cause))
      .filter((part) => part !== 'Unknown database error');
    if (parts.length > 0) {
      return parts.join('; ');
    }
  }

  if (error instanceof Error && error.message.trim() !== '') {
    return conciseDriverMessage(error.message.trim());
  }

  return 'Unknown database error';
}

function conciseDriverMessage(message: string): string {
  const unreachable = message.match(/Can't reach database server at [^\n`]+/);
  if (unreachable?.[0] !== undefined) {
    return unreachable[0].trim();
  }

  const refused = message.match(/connect ECONNREFUSED[^\n]*/);
  if (refused?.[0] !== undefined) {
    return refused[0].trim();
  }

  return message;
}

function redactConnectionUrls(message: string): string {
  const redacted = message.replace(CONNECTION_URL, 'postgresql://***').trim();
  return redacted === '' ? 'Unknown database error' : redacted;
}
