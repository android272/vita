import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkLocalHttp } from './healthcheck.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error(
      'Expected the healthcheck fixture to listen on a TCP port.',
    );
  }
  return address.port;
}

test('checkLocalHttp rejects ports and timeouts it cannot use', async () => {
  await assert.rejects(
    () => checkLocalHttp(undefined),
    /Invalid healthcheck port/,
  );
  await assert.rejects(() => checkLocalHttp('0'), /Invalid healthcheck port/);
  await assert.rejects(
    () => checkLocalHttp('65536'),
    /Invalid healthcheck port/,
  );
  await assert.rejects(() => checkLocalHttp('abc'), /Invalid healthcheck port/);
  await assert.rejects(
    () => checkLocalHttp('3001', 0),
    /Invalid healthcheck timeout/,
  );
  await assert.rejects(
    () => checkLocalHttp('3001', 1.5),
    /Invalid healthcheck timeout/,
  );
  await assert.rejects(
    () => checkLocalHttp('3001', 2000, 'health'),
    /Invalid healthcheck path/,
  );
  await assert.rejects(
    () => checkLocalHttp('3001', 2000, 'http://127.0.0.1/health'),
    /Invalid healthcheck path/,
  );
});

test('checkLocalHttp requests the given path', async () => {
  const server = createServer((request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"status":"ok"}');
      return;
    }
    response.writeHead(404);
    response.end('missing');
  });

  try {
    const port = await listen(server);
    await checkLocalHttp(String(port), 2000, '/health');
    await assert.rejects(
      () => checkLocalHttp(String(port), 2000, '/missing'),
      /HTTP 404/,
    );
  } finally {
    server.close();
  }
});

test('checkLocalHttp accepts HTTP 200 and rejects other responses', async () => {
  const okServer = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('ok');
  });
  const failingServer = createServer((_request, response) => {
    response.writeHead(500);
    response.end('nope');
  });

  try {
    const okPort = await listen(okServer);
    await checkLocalHttp(String(okPort), 2000);

    const failingPort = await listen(failingServer);
    await assert.rejects(
      () => checkLocalHttp(String(failingPort), 2000),
      /HTTP 500/,
    );
  } finally {
    okServer.close();
    failingServer.close();
  }
});

test('checkLocalHttp reports a closed port', async () => {
  const server = createServer();
  const port = await listen(server);
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });

  await assert.rejects(
    () => checkLocalHttp(String(port), 2000),
    /Healthcheck request to http:\/\/127\.0\.0\.1:/,
  );
});

test('the healthcheck cli exits non-zero for a bad port', () => {
  const result = spawnSync(
    process.execPath,
    ['docker/healthcheck.mjs', 'nope'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid healthcheck port "nope"/);
});
