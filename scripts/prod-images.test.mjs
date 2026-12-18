import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const rootUrl = new URL('..', import.meta.url);
const root = fileURLToPath(rootUrl);

function read(path) {
  return readFileSync(new URL(path, rootUrl), 'utf8');
}

/** Directories under apps/api/prisma/migrations that contain migration.sql. */
function committedMigrationNames() {
  const dir = join(root, 'apps/api/prisma/migrations');
  return readdirSync(dir)
    .filter((name) => {
      try {
        return statSync(join(dir, name, 'migration.sql')).isFile();
      } catch {
        return false;
      }
    })
    .sort();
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
  assert.match(api, /mkdir -p \/app\/uploads/);
  assert.match(api, /chown node:node \/app\/uploads/);
  const uploads = api.indexOf('mkdir -p /app/uploads');
  const user = api.lastIndexOf('\nUSER node\n');
  assert.ok(uploads !== -1 && user !== -1 && uploads < user);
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
  assert.match(script, /PostgreSQL is not reachable yet/);
  assert.match(script, /P1001/);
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

test('production Compose pulls GHCR images and keeps data stores unpublished', () => {
  const compose = read('docker-compose.prod.yml');
  const postgres = serviceBlock(compose, 'postgres');
  const redis = serviceBlock(compose, 'redis');
  const api = serviceBlock(compose, 'api');
  const web = serviceBlock(compose, 'web');
  const override = read('docker-compose.prod.build.yml');

  assert.match(compose, /^name: vita-prod$/m);
  assert.match(postgres, /profiles:\n\s+- bundled/);
  assert.match(postgres, /image: postgres:17-alpine/);
  assert.match(postgres, /healthcheck:/);
  assert.match(postgres, /restart: unless-stopped/);
  assert.match(postgres, /postgres_data:\/var\/lib\/postgresql\/data/);
  assert.doesNotMatch(postgres, /\n\s+ports:/);
  assert.match(redis, /profiles:\n\s+- bundled/);
  assert.match(redis, /image: redis:7-alpine/);
  assert.match(redis, /noeviction/);
  assert.match(redis, /REDIS_PASSWORD is not set/);
  assert.match(redis, /healthcheck:/);
  assert.match(redis, /restart: unless-stopped/);
  assert.match(redis, /redis_data:\/data/);
  assert.doesNotMatch(redis, /\n\s+ports:/);

  assert.match(
    api,
    /image: ghcr\.io\/android272\/vita-api:\$\{VITA_VERSION:-latest\}/,
  );
  assert.match(api, /\/health/);
  assert.match(api, /DATABASE_URL: \$\{DATABASE_URL:\?/);
  assert.match(api, /REDIS_URL: \$\{REDIS_URL:\?/);
  assert.match(api, /WEB_ORIGIN: \$\{WEB_ORIGIN:\?/);
  assert.match(api, /SESSION_SECRET: \$\{SESSION_SECRET:\?/);
  assert.match(api, /UPLOADS_DIR: \/app\/uploads/);
  assert.match(api, /uploads_data:\/app\/uploads/);
  assert.match(api, /host\.docker\.internal:host-gateway/);
  assert.match(api, /restart: unless-stopped/);
  assert.doesNotMatch(api, /Dockerfile/);
  assert.doesNotMatch(api, /platform:/);
  assert.doesNotMatch(api, /postgres:\n\s+condition: service_healthy/);
  assert.doesNotMatch(api, /redis:\n\s+condition: service_healthy/);

  assert.match(
    web,
    /image: ghcr\.io\/android272\/vita-web:\$\{VITA_VERSION:-latest\}/,
  );
  assert.match(web, /NEXT_PUBLIC_API_URL: \$\{NEXT_PUBLIC_API_URL:\?/);
  assert.match(web, /api:\n\s+condition: service_healthy/);
  assert.match(web, /restart: unless-stopped/);
  assert.doesNotMatch(web, /Dockerfile/);
  assert.doesNotMatch(web, /platform:/);

  assert.match(
    compose,
    /traefik\.http\.routers\.vita-web\.rule=Host\(`vita\.example\.com`\)/,
  );
  assert.match(
    compose,
    /traefik\.http\.routers\.vita-api\.rule=Host\(`api\.example\.com`\)/,
  );
  assert.match(compose, /max-size: '10m'/);
  assert.match(compose, /^  postgres_data:$/m);
  assert.match(compose, /^  redis_data:$/m);
  assert.match(compose, /^  uploads_data:$/m);
  assert.match(compose, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:-\}/);
  assert.match(compose, /REDIS_PASSWORD: \$\{REDIS_PASSWORD:-\}/);
  assert.doesNotMatch(compose, /postgresql:\/\/vita:vita@/);
  assert.doesNotMatch(compose, /^image: \S+:latest$/m);

  assert.match(override, /image: vita-api:local/);
  assert.match(override, /image: vita-web:local/);
  assert.match(override, /platform: linux\/amd64/);
  assert.match(override, /dockerfile: docker\/Dockerfile\.api/);
  assert.match(override, /dockerfile: docker\/Dockerfile\.web/);

  assert.match(read('.dockerignore'), /^\.env$/m);
  assert.match(read('.dockerignore'), /^\*\*\/\.env$/m);
});

test('committed migration names come from directories that contain migration.sql', () => {
  const expected = committedMigrationNames();
  assert.ok(expected.length > 0);
  const listed = spawnSync('sh', ['scripts/committed-migrations.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(listed.status, 0, listed.stderr);
  const fromScript = listed.stdout.replace(/\r/g, '').trim().split('\n');
  assert.deepEqual(fromScript, expected);
  assert.deepEqual(fromScript, [...expected].sort());
  for (const name of fromScript) {
    assert.equal(
      statSync(
        join(root, 'apps/api/prisma/migrations', name, 'migration.sql'),
      ).isFile(),
      true,
    );
  }
  assert.equal(fromScript.includes('migration_lock.toml'), false);
});

test('the production smoke script is valid shell and covers a fresh database', () => {
  const script = read('scripts/prod-stack-smoke.sh');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.match(script, /set -eu/);
  assert.match(script, /docker-compose\.prod\.yml/);
  assert.match(script, /docker-compose\.prod\.build\.yml/);
  assert.match(script, /down -v/);
  assert.match(script, /_prisma_migrations/);
  assert.match(script, /scripts\/committed-migrations\.sh/);
  assert.doesNotMatch(script, /2026\d{10}_/);
  assert.match(script, /files\.example:3999/);
  assert.match(script, /id -u/);
  assert.match(script, /pg_dump/);
  assert.match(script, /--clean --if-exists --no-owner --no-privileges/);
  assert.match(script, /backup-marker/);
  assert.match(script, /\/app\/uploads\/marker\.txt/);
  assert.match(script, /superuser password is not specified/);
  assert.match(script, /REDIS_PASSWORD is not set/);
  const result = spawnSync('sh', ['-n', 'scripts/prod-stack-smoke.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
});

test('the external database smoke script targets PostgreSQL 13 and Redis 6.2', () => {
  const script = read('scripts/prod-external-smoke.sh');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.match(script, /set -eu/);
  assert.match(script, /COMPOSE_PROFILES=/);
  assert.match(script, /postgres:13-alpine/);
  assert.match(script, /redis:6\.2-alpine/);
  assert.match(script, /host\.docker\.internal:55432/);
  assert.match(script, /noeviction/);
  assert.match(script, /external\.example:3999/);
  assert.match(script, /docker-compose\.prod\.build\.yml/);
  assert.match(script, /scripts\/committed-migrations\.sh/);
  assert.doesNotMatch(script, /2026\d{10}_/);
  const syntax = spawnSync('sh', ['-n', 'scripts/prod-external-smoke.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(syntax.status, 0, syntax.stderr);
  const envScript = spawnSync('sh', ['-n', 'scripts/prod-test-env.sh'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(envScript.status, 0, envScript.stderr);
});

test('the production env example has no filled-in secrets', () => {
  const example = read('.env.production.example');
  const values = new Map();
  for (const line of example.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(trimmed);
    assert.ok(match, `Invalid .env.production.example line: ${line}`);
    values.set(match[1], match[2]);
  }

  for (const key of [
    'POSTGRES_PASSWORD',
    'DATABASE_URL',
    'REDIS_PASSWORD',
    'REDIS_URL',
    'SESSION_SECRET',
  ]) {
    assert.equal(values.get(key), '', `${key} must be blank`);
  }
  assert.equal(values.get('COMPOSE_PROFILES'), 'bundled');
  assert.equal(values.get('VITA_VERSION'), 'latest');
  assert.equal(values.get('POSTGRES_USER'), 'vita');
  assert.equal(values.get('NEXT_PUBLIC_API_URL'), 'http://localhost:3001');
  assert.equal(values.get('WEB_ORIGIN'), 'http://localhost:3000');
  assert.match(example, /openssl rand -hex 32/);
  assert.doesNotMatch(example, /postgresql:\/\/vita:vita@/);
  assert.doesNotMatch(example, /AKIA[0-9A-Z]{16}/);
  assert.doesNotMatch(example, /-----BEGIN [A-Z ]+PRIVATE KEY-----/);
  assert.doesNotMatch(example, /\bsk-[A-Za-z0-9]/);

  const ignored = spawnSync(
    'git',
    ['check-ignore', '--no-index', '-q', '.env.production'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(ignored.status, 0, '.env.production should be gitignored');
  const exampleIgnore = spawnSync(
    'git',
    ['check-ignore', '--no-index', '-q', '.env.production.example'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.notEqual(
    exampleIgnore.status,
    0,
    '.env.production.example should stay committable',
  );
});

test('production docs cover images, external servers, backup, and the proxy', () => {
  const production = read('docs/production.md');
  const readme = read('README.md');
  assert.match(production, /PostgreSQL 13/);
  assert.match(production, /Redis 6\.2/);
  assert.match(production, /postgres:17-alpine/);
  assert.match(production, /redis:7-alpine/);
  assert.match(production, /COMPOSE_PROFILES/);
  assert.match(production, /SESSION_SECRET/);
  assert.match(production, /openssl rand -hex 32/);
  assert.match(production, /pg_dump/);
  assert.match(production, /--clean --if-exists --no-owner --no-privileges/);
  assert.match(production, /uploads_data/);
  assert.match(production, /host\.docker\.internal/);
  assert.match(production, /VITA_VERSION/);
  assert.match(production, /\.env\.production\.example/);
  assert.match(production, /docker-compose\.prod\.build\.yml/);
  assert.match(production, /Traefik/);
  assert.match(production, /Nginx Proxy Manager/);
  assert.match(production, /Tailscale/);
  assert.match(production, /Container Manager/);
  assert.match(readme, /docker-compose\.prod\.yml/);
  assert.match(readme, /\.env\.production\.example/);
});
