import { pathToFileURL } from 'node:url';

const MIN_PORT = 1;
const MAX_PORT = 65535;

export async function checkLocalHttp(
  port,
  timeoutMs = 4000,
  requestPath = '/',
) {
  if (typeof port !== 'string' || !/^[0-9]+$/.test(port)) {
    throw new Error(
      `Invalid healthcheck port "${String(port)}". Expected an integer from ${MIN_PORT} to ${MAX_PORT}.`,
    );
  }

  const parsedPort = Number(port);
  if (parsedPort < MIN_PORT || parsedPort > MAX_PORT) {
    throw new Error(
      `Invalid healthcheck port "${port}". Expected an integer from ${MIN_PORT} to ${MAX_PORT}.`,
    );
  }

  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error(
      `Invalid healthcheck timeout "${String(timeoutMs)}". Expected a positive integer number of milliseconds.`,
    );
  }

  if (
    typeof requestPath !== 'string' ||
    !requestPath.startsWith('/') ||
    requestPath.includes('://') ||
    /\s/.test(requestPath)
  ) {
    throw new Error(
      `Invalid healthcheck path "${String(requestPath)}". Expected a path starting with /.`,
    );
  }

  const url = `http://127.0.0.1:${parsedPort}${requestPath}`;
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'request failed';
    throw new Error(`Healthcheck request to ${url} failed: ${message}`);
  }

  if (!response.ok) {
    throw new Error(
      `Healthcheck request to ${url} failed: HTTP ${response.status}.`,
    );
  }
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(entry).href;
}

if (isDirectRun()) {
  // argv: port [timeoutMs] [path]
  const port = process.argv[2];
  const timeoutArg = process.argv[3];
  const timeoutMs = timeoutArg === undefined ? 4000 : Number(timeoutArg);
  const requestPath = process.argv[4] ?? '/';
  try {
    await checkLocalHttp(port, timeoutMs, requestPath);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Healthcheck failed';
    console.error(message);
    process.exit(1);
  }
}
