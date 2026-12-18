import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const interpolationKeys = [
  'COMPOSE_PROFILES',
  'VITA_VERSION',
  'API_PORT',
  'WEB_PORT',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'POSTGRES_DB',
  'DATABASE_URL',
  'REDIS_PASSWORD',
  'REDIS_URL',
  'SESSION_SECRET',
  'NEXT_PUBLIC_API_URL',
  'WEB_ORIGIN',
  'UPLOADS_DIR',
];

const bundledEnv = `
COMPOSE_PROFILES=bundled
API_PORT=3001
WEB_PORT=3000
POSTGRES_USER=vita
POSTGRES_PASSWORD=ci-only-postgres-password
POSTGRES_DB=vita
DATABASE_URL=postgresql://vita:ci-only-postgres-password@postgres:5432/vita
REDIS_PASSWORD=ci-only-redis-password
REDIS_URL=redis://:ci-only-redis-password@redis:6379
SESSION_SECRET=ci-only-session-secret-0123456789abcd
NEXT_PUBLIC_API_URL=http://localhost:3001
WEB_ORIGIN=http://localhost:3000
`;

function writeEnv(contents) {
  const dir = mkdtempSync(join(tmpdir(), 'vita-compose-'));
  const path = join(dir, 'env');
  writeFileSync(path, contents.endsWith('\n') ? contents : `${contents}\n`);
  return { dir, path };
}

function spawnCompose(envPath, args) {
  const env = { ...process.env };
  for (const key of interpolationKeys) {
    delete env[key];
  }
  return spawnSync(
    'docker',
    [
      'compose',
      '--env-file',
      envPath,
      '-f',
      'docker-compose.prod.yml',
      ...args,
    ],
    { cwd: root, encoding: 'utf8', env },
  );
}

function config(envPath, extraArgs = []) {
  const result = spawnCompose(envPath, [
    ...extraArgs,
    'config',
    '--format',
    'json',
  ]);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function envValue(service, key) {
  const environment = service.environment;
  if (Array.isArray(environment)) {
    const prefix = `${key}=`;
    const line = environment.find((entry) => entry.startsWith(prefix));
    assert.ok(line, `missing ${key}`);
    return line.slice(prefix.length);
  }
  assert.equal(typeof environment?.[key], 'string', `missing ${key}`);
  return environment[key];
}

function withoutSecrets(service) {
  const copy = { ...service };
  delete copy.environment;
  return copy;
}

test('a filled production env resolves GHCR images, volumes, and no published data ports', () => {
  const env = writeEnv(bundledEnv);
  try {
    const model = config(env.path);
    assert.equal(model.name, 'vita-prod');
    assert.deepEqual(Object.keys(model.services).sort(), [
      'api',
      'postgres',
      'redis',
      'web',
    ]);
    assert.deepEqual(Object.keys(model.volumes).sort(), [
      'postgres_data',
      'redis_data',
      'uploads_data',
    ]);

    const api = model.services.api;
    const web = model.services.web;
    const postgres = model.services.postgres;
    const redis = model.services.redis;

    assert.equal(api.image, 'ghcr.io/android272/vita-api:latest');
    assert.equal(web.image, 'ghcr.io/android272/vita-web:latest');
    assert.equal(postgres.image, 'postgres:17-alpine');
    assert.equal(redis.image, 'redis:7-alpine');
    for (const service of [api, web, postgres, redis]) {
      assert.equal(service.restart, 'unless-stopped', withoutSecrets(service));
    }

    assert.equal(postgres.ports, undefined);
    assert.equal(redis.ports, undefined);
    assert.ok(api.ports?.length > 0);
    assert.ok(web.ports?.length > 0);

    assert.equal(
      envValue(api, 'DATABASE_URL'),
      'postgresql://vita:ci-only-postgres-password@postgres:5432/vita',
    );
    assert.equal(
      envValue(api, 'REDIS_URL'),
      'redis://:ci-only-redis-password@redis:6379',
    );
    assert.equal(
      envValue(api, 'SESSION_SECRET'),
      'ci-only-session-secret-0123456789abcd',
    );
    assert.equal(envValue(api, 'UPLOADS_DIR'), '/app/uploads');
    assert.equal(envValue(web, 'NEXT_PUBLIC_API_URL'), 'http://localhost:3001');
    assert.equal(
      envValue(postgres, 'POSTGRES_PASSWORD'),
      'ci-only-postgres-password',
    );
    assert.equal(envValue(redis, 'REDIS_PASSWORD'), 'ci-only-redis-password');

    const command = (redis.command ?? []).join(' ');
    assert.match(command, /\$REDIS_PASSWORD/);
    assert.match(command, /noeviction/);
    assert.doesNotMatch(command, /ci-only-redis-password/);

    const upload = (api.volumes ?? []).find(
      (volume) => volume.target === '/app/uploads',
    );
    assert.ok(upload, JSON.stringify(withoutSecrets(api)));
    assert.equal(web.depends_on?.api?.condition, 'service_healthy');
    assert.equal(api.depends_on, undefined);
    assert.ok(
      (api.extra_hosts ?? []).some((entry) =>
        entry.startsWith('host.docker.internal'),
      ),
      JSON.stringify(api.extra_hosts),
    );
  } finally {
    rmSync(env.dir, { recursive: true, force: true });
  }
});

test('VITA_VERSION selects the GHCR tag for both images', () => {
  const env = writeEnv(`${bundledEnv}\nVITA_VERSION=sha-abc\n`);
  try {
    const model = config(env.path);
    assert.equal(
      model.services.api.image,
      'ghcr.io/android272/vita-api:sha-abc',
    );
    assert.equal(
      model.services.web.image,
      'ghcr.io/android272/vita-web:sha-abc',
    );
  } finally {
    rmSync(env.dir, { recursive: true, force: true });
  }
});

test('an empty profile leaves PostgreSQL and Redis out of the project', () => {
  const env = writeEnv(`
COMPOSE_PROFILES=
API_PORT=3001
WEB_PORT=3000
DATABASE_URL=postgresql://vita:external-password@db.example:5432/vita
REDIS_URL=redis://:external-password@redis.example:6379
SESSION_SECRET=ci-only-session-secret-0123456789abcd
NEXT_PUBLIC_API_URL=http://external.example:3999
WEB_ORIGIN=http://external.example:3000
`);
  try {
    const model = config(env.path);
    assert.deepEqual(Object.keys(model.services).sort(), ['api', 'web']);
    assert.equal(
      envValue(model.services.api, 'DATABASE_URL'),
      'postgresql://vita:external-password@db.example:5432/vita',
    );
    assert.equal(
      envValue(model.services.web, 'NEXT_PUBLIC_API_URL'),
      'http://external.example:3999',
    );
  } finally {
    rmSync(env.dir, { recursive: true, force: true });
  }
});

test('the local build override replaces the GHCR image names', () => {
  const env = writeEnv(bundledEnv);
  try {
    const model = config(env.path, ['-f', 'docker-compose.prod.build.yml']);
    assert.equal(model.services.api.image, 'vita-api:local');
    assert.equal(model.services.web.image, 'vita-web:local');
    assert.equal(model.services.api.platform, 'linux/amd64');
    assert.equal(model.services.web.platform, 'linux/amd64');
    assert.equal(model.services.api.build?.dockerfile, 'docker/Dockerfile.api');
    assert.equal(model.services.web.build?.dockerfile, 'docker/Dockerfile.web');
    assert.equal(
      envValue(model.services.api, 'DATABASE_URL'),
      'postgresql://vita:ci-only-postgres-password@postgres:5432/vita',
    );
  } finally {
    rmSync(env.dir, { recursive: true, force: true });
  }
});

test('blank required settings and the development env file are refused', () => {
  const cases = [
    {
      name: 'production example',
      path: join(root, '.env.production.example'),
      pattern: /DATABASE_URL|REDIS_URL|SESSION_SECRET/,
    },
    {
      name: 'development example',
      path: join(root, '.env.example'),
      pattern: /SESSION_SECRET/,
    },
  ];
  for (const item of cases) {
    const result = spawnCompose(item.path, ['config', '--quiet']);
    assert.notEqual(result.status, 0, item.name);
    assert.match(result.stderr, item.pattern, result.stderr);
  }

  const missingSession = writeEnv(
    bundledEnv.replace(
      'SESSION_SECRET=ci-only-session-secret-0123456789abcd\n',
      '',
    ),
  );
  try {
    const result = spawnCompose(missingSession.path, ['config', '--quiet']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /SESSION_SECRET/);
  } finally {
    rmSync(missingSession.dir, { recursive: true, force: true });
  }
});
