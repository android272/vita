import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const rootUrl = new URL('..', import.meta.url);
const root = fileURLToPath(rootUrl);

function read(path) {
  return readFileSync(new URL(path, rootUrl), 'utf8');
}

function serviceBlock(compose, name) {
  const marker = `\n  ${name}:\n`;
  const start = compose.indexOf(marker);
  assert.notEqual(
    start,
    -1,
    `docker-compose.prod.yml is missing the ${name} service`,
  );
  const after = compose.slice(start + marker.length);
  const next = after.search(/\n  [a-zA-Z0-9_]+:\n|\nvolumes:\n|\nnetworks:\n/);
  const body = next === -1 ? after : after.slice(0, next);
  return `${marker}${body}`;
}

function fromStages(dockerfile) {
  return dockerfile
    .split('\n')
    .filter((line) => /^FROM\s+\S+/.test(line.trim()));
}

function lastUser(dockerfile) {
  const matches = [...dockerfile.matchAll(/^USER\s+(\S+)\s*$/gm)];
  assert.ok(matches.length > 0, 'Dockerfile does not set USER');
  return matches[matches.length - 1][1];
}

test('production Dockerfiles are multi-stage, non-root, and have healthchecks', () => {
  const api = read('docker/Dockerfile.api');
  const web = read('docker/Dockerfile.web');

  for (const dockerfile of [api, web]) {
    assert.ok(fromStages(dockerfile).length >= 3);
    assert.equal(lastUser(dockerfile), 'node');
    assert.match(dockerfile, /^HEALTHCHECK /m);
    assert.match(dockerfile, /healthcheck\.mjs/);
    assert.match(dockerfile, /turbo prune @vita\/(api|web) --docker/);
    assert.match(dockerfile, /--platform linux\/amd64/);
    assert.doesNotMatch(dockerfile, /DATABASE_URL=/);
    assert.doesNotMatch(dockerfile, /POSTGRES_PASSWORD/);
    assert.doesNotMatch(dockerfile, /REDIS_URL=/);
    assert.doesNotMatch(dockerfile, /NEXT_PUBLIC_API_URL=/);
    assert.doesNotMatch(dockerfile, /AKIA[0-9A-Z]{16}/);
    assert.doesNotMatch(dockerfile, /-----BEGIN [A-Z ]+PRIVATE KEY-----/);
  }

  assert.match(api, /prisma migrate deploy/);
  assert.match(api, /docker\/api-entrypoint\.sh/);
  assert.match(api, /pnpm install --frozen-lockfile --prod/);
  assert.match(web, /docker\/web-entrypoint\.sh/);
  assert.match(web, /apps\/web\/\.next\/standalone/);
  assert.match(web, /Refusing to build the web image with an env file/);
});

test('the API entrypoint migrates before it listens', () => {
  const script = read('docker/api-entrypoint.sh');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.match(script, /set -eu/);
  assert.match(script, /cd \/app\/apps\/api/);
  assert.match(script, /prisma migrate deploy/);
  assert.match(script, /Database migration failed/);
  assert.match(script, /exec node dist\/main\.js/);
  const migrate = script.indexOf('prisma migrate deploy');
  const listen = script.indexOf('exec node dist/main.js');
  assert.ok(migrate !== -1 && listen !== -1 && migrate < listen);
  const result = spawnSync('sh', ['-n', 'docker/api-entrypoint.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
});

test('the web entrypoint binds every interface and does not set the API URL', () => {
  const script = read('docker/web-entrypoint.sh');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.match(script, /set -eu/);
  assert.match(script, /export HOSTNAME=0\.0\.0\.0/);
  assert.match(script, /exec node apps\/web\/server\.js/);
  assert.doesNotMatch(script, /NEXT_PUBLIC_API_URL=/);
  const result = spawnSync('sh', ['-n', 'docker/web-entrypoint.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
});

test('the web build stays standalone and traces the monorepo root', () => {
  const config = read('apps/web/next.config.ts');
  assert.match(config, /output:\s*'standalone'/);
  assert.match(config, /outputFileTracingRoot:/);
});

test('prisma is a runtime dependency so migrate deploy can run in the image', () => {
  const manifest = JSON.parse(read('apps/api/package.json'));
  assert.equal(manifest.dependencies.prisma, '7.10.1');
  assert.equal(manifest.dependencies.dotenv, '18.0.1');
  assert.equal(manifest.devDependencies.prisma, undefined);
  assert.equal(manifest.devDependencies.dotenv, undefined);
});

test('production Compose builds both images for linux/amd64 and does not publish data stores', () => {
  const compose = read('docker-compose.prod.yml');
  const postgres = serviceBlock(compose, 'postgres');
  const redis = serviceBlock(compose, 'redis');
  const api = serviceBlock(compose, 'api');
  const web = serviceBlock(compose, 'web');

  assert.match(compose, /^name: vita-prod$/m);
  assert.match(postgres, /image: postgres:17-alpine/);
  assert.match(postgres, /healthcheck:/);
  assert.doesNotMatch(postgres, /\n\s+ports:/);
  assert.match(redis, /image: redis:7-alpine/);
  assert.match(redis, /noeviction/);
  assert.match(redis, /healthcheck:/);
  assert.doesNotMatch(redis, /\n\s+ports:/);

  assert.match(api, /dockerfile: docker\/Dockerfile\.api/);
  assert.match(api, /platform: linux\/amd64/);
  assert.match(api, /image: vita-api:local/);
  assert.match(api, /\/health/);
  assert.match(api, /DATABASE_URL:/);
  assert.match(api, /REDIS_URL:/);
  assert.match(api, /WEB_ORIGIN:/);
  assert.match(api, /postgres:\n\s+condition: service_healthy/);
  assert.match(api, /redis:\n\s+condition: service_healthy/);
  assert.doesNotMatch(api, /Dockerfile\.dev/);

  assert.match(web, /dockerfile: docker\/Dockerfile\.web/);
  assert.match(web, /platform: linux\/amd64/);
  assert.match(web, /image: vita-web:local/);
  assert.match(web, /NEXT_PUBLIC_API_URL:/);
  assert.match(web, /api:\n\s+condition: service_healthy/);
  assert.doesNotMatch(web, /Dockerfile\.dev/);

  assert.doesNotMatch(compose, /image: \S+:latest/);
  assert.doesNotMatch(compose, /ghcr\.io/);
  assert.match(read('.dockerignore'), /^\.env$/m);
  assert.match(read('.dockerignore'), /^\*\*\/\.env$/m);
});

test('the production smoke script is valid shell and covers a fresh database', () => {
  const script = read('scripts/prod-stack-smoke.sh');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.match(script, /set -eu/);
  assert.match(script, /docker-compose\.prod\.yml/);
  assert.match(script, /down -v/);
  assert.match(script, /_prisma_migrations/);
  assert.match(script, /20261211054311_init/);
  assert.match(script, /20261211223000_add_instance_module/);
  assert.match(script, /files\.example:3999/);
  assert.match(script, /id -u/);
  const result = spawnSync('sh', ['-n', 'scripts/prod-stack-smoke.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
});
