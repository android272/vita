import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const rootUrl = new URL('..', import.meta.url);
const root = fileURLToPath(rootUrl);

function read(path) {
  return readFileSync(new URL(path, rootUrl), 'utf8');
}

function workspacePackageDirs() {
  const dirs = [];
  for (const parent of ['apps', 'packages']) {
    for (const name of readdirSync(new URL(`${parent}/`, rootUrl))) {
      const dir = `${parent}/${name}`;
      const manifest = new URL(`${dir}/package.json`, rootUrl);
      if (existsSync(manifest) && statSync(manifest).isFile()) {
        dirs.push(dir);
      }
    }
  }
  return dirs;
}

function serviceBlock(compose, name) {
  const marker = `\n  ${name}:\n`;
  const start = compose.indexOf(marker);
  assert.notEqual(
    start,
    -1,
    `docker-compose.yml is missing the ${name} service`,
  );
  const after = compose.slice(start + marker.length);
  const next = after.search(/\n  [a-zA-Z0-9_]+:\n|\nvolumes:\n|\nnetworks:\n/);
  const body = next === -1 ? after : after.slice(0, next);
  return `${marker}${body}`;
}

function envKeys(example) {
  const keys = [];
  for (const line of example.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(trimmed);
    assert.ok(match, `Invalid .env.example line: ${line}`);
    keys.push({ key: match[1], value: match[2] });
  }
  return keys;
}

const requiredKeys = [
  'API_PORT',
  'WEB_PORT',
  'POSTGRES_PORT',
  'REDIS_PORT',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'POSTGRES_DB',
  'DATABASE_URL',
  'REDIS_URL',
  'SESSION_SECRET',
  'NODE_ENV',
  'NEXT_PUBLIC_API_URL',
  'WEB_ORIGIN',
  'USDA_IMPORT_ROOT',
  'UPLOADS_DIR',
  'DO_NOT_TRACK',
  'NEXT_TELEMETRY_DISABLED',
  'TURBO_TELEMETRY_DISABLED',
  'CHOKIDAR_USEPOLLING',
  'WATCHPACK_POLLING',
  'TSC_WATCHFILE',
  'TSC_WATCHDIRECTORY',
];

test('gitignore ignores the root env file and keeps the example', () => {
  const ignored = spawnSync(
    'git',
    ['check-ignore', '--no-index', '-v', '.env'],
    {
      cwd: root,
      encoding: 'utf8',
    },
  );
  assert.equal(ignored.status, 0, ignored.stderr);
  assert.match(ignored.stdout, /\/\.env/);

  for (const path of ['.env.example', 'apps/web/.env']) {
    const result = spawnSync(
      'git',
      ['check-ignore', '--no-index', '-q', path],
      {
        cwd: root,
        encoding: 'utf8',
      },
    );
    assert.notEqual(result.status, 0, `${path} should stay committable`);
  }
});

test('.env.example lists the dev stack variables and no live secrets', () => {
  const example = read('.env.example');
  const compose = read('docker-compose.yml');
  const entries = envKeys(example);
  const keys = entries.map((entry) => entry.key);

  assert.deepEqual(keys, requiredKeys);

  const values = Object.fromEntries(
    entries.map((entry) => [entry.key, entry.value]),
  );
  assert.equal(values.POSTGRES_USER, 'vita');
  assert.equal(values.POSTGRES_PASSWORD, 'vita');
  assert.equal(values.POSTGRES_DB, 'vita');
  assert.equal(
    values.DATABASE_URL,
    `postgresql://${values.POSTGRES_USER}:${values.POSTGRES_PASSWORD}@postgres:5432/${values.POSTGRES_DB}`,
  );
  assert.equal(values.REDIS_URL, 'redis://redis:6379');
  assert.equal(values.API_PORT, '3001');
  assert.equal(values.WEB_PORT, '3000');
  assert.equal(
    values.NEXT_PUBLIC_API_URL,
    `http://localhost:${values.API_PORT}`,
  );
  assert.equal(values.WEB_ORIGIN, `http://localhost:${values.WEB_PORT}`);
  assert.equal(values.UPLOADS_DIR, '/data/uploads');
  assert.equal(values.NODE_ENV, 'development');
  assert.equal(values.NEXT_TELEMETRY_DISABLED, '1');
  assert.equal(values.TURBO_TELEMETRY_DISABLED, '1');
  assert.equal(values.DO_NOT_TRACK, '1');
  assert.equal(values.SESSION_SECRET, '');
  assert.match(
    compose,
    /SESSION_SECRET: \$\{SESSION_SECRET:-dev-only-session-secret-not-for-production\}/,
  );

  assert.doesNotMatch(example, /AKIA[0-9A-Z]{16}/);
  assert.doesNotMatch(example, /-----BEGIN [A-Z ]+PRIVATE KEY-----/);
  assert.doesNotMatch(example, /\bsk-[A-Za-z0-9]/);

  const referenced = new Set();
  for (const match of compose.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) {
    referenced.add(match[1]);
  }
  for (const key of referenced) {
    assert.ok(keys.includes(key), `.env.example is missing ${key}`);
  }
  for (const key of keys) {
    assert.ok(
      referenced.has(key),
      `docker-compose.yml does not reference ${key}`,
    );
  }
});

test('compose defines postgres, redis, api, and web', () => {
  const compose = read('docker-compose.yml');
  const postgres = serviceBlock(compose, 'postgres');
  const redis = serviceBlock(compose, 'redis');
  const api = serviceBlock(compose, 'api');
  const web = serviceBlock(compose, 'web');

  assert.match(postgres, /image: postgres:17-alpine/);
  assert.match(postgres, /healthcheck:/);
  assert.match(postgres, /pg_isready/);
  assert.match(redis, /image: redis:7-alpine/);
  assert.match(redis, /maxmemory-policy/);
  assert.match(redis, /noeviction/);
  assert.match(redis, /healthcheck:/);
  assert.match(redis, /redis-cli', 'ping'|redis-cli", "ping"/);

  for (const block of [api, web]) {
    assert.match(block, /dockerfile: docker\/Dockerfile\.dev/);
    assert.match(block, /postgres:\n\s+condition: service_healthy/);
    assert.match(block, /redis:\n\s+condition: service_healthy/);
    assert.match(block, /^\s+- \.:\/app$/m);
    assert.match(block, /:\/app\/node_modules$/m);
    assert.match(block, /healthcheck:/);
  }

  assert.doesNotMatch(
    api,
    /:\/app\/apps\/api\/dist$/m,
    'Nest deletes apps/api/dist on startup, so it cannot be a volume mount',
  );
  assert.match(api, /\/health/);
  assert.match(api, /UPLOADS_DIR: \$\{UPLOADS_DIR:-\/data\/uploads\}/);
  assert.match(api, /uploads_data:\$\{UPLOADS_DIR:-\/data\/uploads\}/);
  assert.match(compose, /^  uploads_data:$/m);
  assert.match(web, /:\/app\/apps\/web\/\.next$/m);
  assert.doesNotMatch(compose, /image: \S+:latest/);
  assert.match(
    compose,
    /127\.0\.0\.1:\$\{API_PORT:-3001\}:\$\{API_PORT:-3001\}/,
  );
  assert.match(
    compose,
    /127\.0\.0\.1:\$\{WEB_PORT:-3000\}:\$\{WEB_PORT:-3000\}/,
  );
});

test('the dev image installs every workspace package', () => {
  const dockerfile = read('docker/Dockerfile.dev');
  const dirs = workspacePackageDirs();
  assert.ok(dirs.includes('apps/api'));
  assert.ok(dirs.includes('apps/web'));
  for (const dir of dirs) {
    assert.match(dockerfile, new RegExp(`${dir}/package\\.json`));
  }
  assert.match(dockerfile, /pnpm@10\.33\.4/);
  assert.match(dockerfile, /pnpm install --frozen-lockfile/);
});

test('the dev entrypoint is a valid shell script', () => {
  const result = spawnSync('sh', ['-n', 'docker/dev-entrypoint.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const script = read('docker/dev-entrypoint.sh');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.match(script, /set -eu/);
  assert.match(script, /pnpm install --frozen-lockfile/);
  const apiScript = read('docker/dev-api.sh');
  assert.match(apiScript, /node --watch dist\/main\.js/);
  assert.match(apiScript, /prisma generate/);
  assert.match(apiScript, /prisma migrate deploy/);
  const apiSyntax = spawnSync('sh', ['-n', 'docker/dev-api.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(apiSyntax.status, 0, apiSyntax.stderr);
});
