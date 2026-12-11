const MIN_PORT = 1;
const MAX_PORT = 65535;

export function readPort(value: string | undefined, fallback: number): number {
  if (
    !Number.isInteger(fallback) ||
    fallback < MIN_PORT ||
    fallback > MAX_PORT
  ) {
    throw new Error(
      `Invalid fallback port ${fallback}. Expected an integer from ${MIN_PORT} to ${MAX_PORT}.`,
    );
  }

  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const port = Number(value);
  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new Error(
      `Invalid PORT "${value}". Expected an integer from ${MIN_PORT} to ${MAX_PORT}.`,
    );
  }

  return port;
}
