/* global process, URL */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  assertImagePlatforms,
  ghcrImageName,
  imagetoolsCreateArgs,
  main,
  parseArgs,
  planRelease,
  publishManifest,
  publishTagNames,
  readDigestDirectory,
  REQUIRED_ARCHITECTURES,
  saveDigestFile,
} from './ghcr-publish.mjs';

const rootUrl = new URL('..', import.meta.url);
const script = fileURLToPath(new URL('./ghcr-publish.mjs', import.meta.url));
const sha = 'a'.repeat(40);
const otherSha = 'b'.repeat(40);

function read(path) {
  return readFileSync(new URL(path, rootUrl), 'utf8');
}

function event(overrides = {}) {
  return {
    eventName: 'push',
    ref: 'refs/heads/main',
    sha,
    defaultBranch: 'main',
    ...overrides,
  };
}

/**
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} env
 */
function capture(args, env) {
  let out = '';
  let err = '';
  const code = main(
    ['node', 'scripts/ghcr-publish.mjs', ...args],
    env,
    {
      write(chunk) {
        out += chunk;
      },
    },
    {
      write(chunk) {
        err += chunk;
      },
    },
  );
  return { code, out, err };
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'vita-ghcr-'));
}

test('main publishes latest, edge, and the full commit sha', () => {
  assert.deepEqual(publishTagNames(event()), ['latest', 'edge', `sha-${sha}`]);
  const upper = publishTagNames(event({ sha: sha.toUpperCase() }));
  assert.deepEqual(upper, ['latest', 'edge', `sha-${sha}`]);
  const manual = publishTagNames(
    event({ eventName: 'workflow_dispatch', ref: 'refs/heads/main' }),
  );
  assert.deepEqual(manual, ['latest', 'edge', `sha-${sha}`]);
});

test('stable version tags publish semver, major, minor, and the commit sha', () => {
  const tags = publishTagNames(
    event({ ref: 'refs/tags/v1.2.3', sha: otherSha }),
  );
  assert.deepEqual(tags, ['1.2.3', '1.2', '1', `sha-${otherSha}`]);
  assert.ok(!tags.includes('latest'));
  assert.ok(!tags.includes('edge'));
  assert.ok(!tags.includes('v1.2.3'));
  assert.deepEqual(publishTagNames(event({ ref: 'refs/tags/v0.1.0' })), [
    '0.1.0',
    '0.1',
    '0',
    `sha-${sha}`,
  ]);
  assert.deepEqual(publishTagNames(event({ ref: 'refs/tags/v10.20.30' })), [
    '10.20.30',
    '10.20',
    '10',
    `sha-${sha}`,
  ]);
});

test('pre-release tags do not move latest, edge, or floating semver tags', () => {
  const tags = publishTagNames(event({ ref: 'refs/tags/v1.2.3-rc.1' }));
  assert.deepEqual(tags, ['1.2.3-rc.1', `sha-${sha}`]);
  assert.deepEqual(publishTagNames(event({ ref: 'refs/tags/v1.2.3-0' })), [
    '1.2.3-0',
    `sha-${sha}`,
  ]);
});

test('a manual run from another branch publishes only the commit sha', () => {
  assert.deepEqual(
    publishTagNames(
      event({
        eventName: 'workflow_dispatch',
        ref: 'refs/heads/feature',
      }),
    ),
    [`sha-${sha}`],
  );
});

test('invalid refs and events fail before any tag is chosen', () => {
  const refusals = [
    event({ eventName: 'pull_request' }),
    event({ ref: 'refs/heads/feature' }),
    event({ ref: 'refs/tags/v1.2' }),
    event({ ref: 'refs/tags/1.2.3' }),
    event({ ref: 'refs/tags/v1.2.3+build' }),
    event({ ref: 'refs/tags/v01.2.3' }),
    event({ sha: 'abc' }),
    event({ sha: 'g'.repeat(40) }),
    event({ defaultBranch: '../main' }),
  ];
  for (const candidate of refusals) {
    assert.throws(
      () => publishTagNames(candidate),
      /Refusing|must|not semver|hex|branch/,
    );
  }
});

test('image names are lowercase ghcr.io paths for the api and the web app', () => {
  assert.equal(
    ghcrImageName('Android272', 'api'),
    'ghcr.io/android272/vita-api',
  );
  assert.equal(
    ghcrImageName('android272', 'web'),
    'ghcr.io/android272/vita-web',
  );
  assert.throws(() => ghcrImageName('android272-', 'api'), /GHCR owner/);
  assert.throws(() => ghcrImageName('android272', 'db'), /Unknown image/);
  const plan = planRelease('android272', event({ ref: 'refs/tags/v1.2.3' }));
  assert.deepEqual(plan.api.tags, [
    'ghcr.io/android272/vita-api:1.2.3',
    'ghcr.io/android272/vita-api:1.2',
    'ghcr.io/android272/vita-api:1',
    `ghcr.io/android272/vita-api:sha-${sha}`,
  ]);
  assert.equal(plan.web.name, 'ghcr.io/android272/vita-web');
});

test('the tags command writes GitHub outputs and refuses a bad tag', () => {
  const dir = tempDir();
  const output = join(dir, 'github-output.txt');
  try {
    const ok = capture([], {
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: sha,
      GITHUB_REPOSITORY_OWNER: 'android272',
      GITHUB_OUTPUT: output,
      VITA_DEFAULT_BRANCH: 'main',
    });
    assert.equal(ok.code, 0, ok.err);
    assert.match(
      ok.out,
      /ghcr\.io\/android272\/vita-api\n {2}latest\n {2}edge\n/,
    );
    const written = readFileSync(output, 'utf8');
    const lines = written.trim().split('\n');
    assert.deepEqual(
      lines.map((line) => line.split('=')[0]),
      ['api_image', 'api_tags', 'web_image', 'web_tags'],
    );
    assert.match(written, /^api_image=ghcr\.io\/android272\/vita-api$/m);
    assert.match(written, /"ghcr\.io\/android272\/vita-web:edge"/);
    const bad = capture([], {
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF: 'refs/tags/v1.2',
      GITHUB_SHA: sha,
      GITHUB_REPOSITORY_OWNER: 'android272',
      VITA_DEFAULT_BRANCH: 'main',
    });
    assert.equal(bad.code, 1);
    assert.match(bad.err, /not semver/);
    assert.equal(bad.out, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('digest files record amd64 and arm64 and reject anything else', () => {
  const dir = tempDir();
  try {
    const digest = `sha256:${'c'.repeat(64)}`;
    const arm = `sha256:${'d'.repeat(64)}`;
    saveDigestFile(dir, 'amd64', digest);
    saveDigestFile(dir, 'arm64', arm);
    assert.equal(readFileSync(join(dir, 'amd64'), 'utf8'), `${digest}\n`);
    const image = 'ghcr.io/android272/vita-api';
    assert.deepEqual(readDigestDirectory(image, dir), [
      `${image}@${digest}`,
      `${image}@${arm}`,
    ]);
    assert.throws(
      () => saveDigestFile(dir, 'amd64', digest),
      /linux\/amd64 is already recorded/,
    );
    assert.throws(
      () => saveDigestFile(dir, '386', digest),
      /linux\/amd64 or linux\/arm64/,
    );
    assert.throws(() => saveDigestFile(dir, 'amd64', 'sha256:nope'), /64 hex/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing amd64 digest stops the manifest before it is tagged', () => {
  const dir = tempDir();
  try {
    saveDigestFile(dir, 'arm64', `sha256:${'d'.repeat(64)}`);
    assert.throws(
      () => readDigestDirectory('ghcr.io/android272/vita-web', dir),
      /Missing linux\/amd64 digest/,
    );
    writeFileSync(join(dir, 'note.txt'), 'extra\n');
    assert.throws(
      () => readDigestDirectory('ghcr.io/android272/vita-web', dir),
      /Unexpected digest files: note\.txt/,
    );

    const nested = tempDir();
    const image = 'ghcr.io/android272/vita-web';
    const amd = `sha256:${'e'.repeat(64)}`;
    const arm = `sha256:${'f'.repeat(64)}`;
    mkdirSync(join(nested, 'digest-web-amd64'));
    mkdirSync(join(nested, 'digest-web-arm64'));
    writeFileSync(join(nested, 'digest-web-amd64', 'amd64'), `${amd}\n`);
    writeFileSync(join(nested, 'digest-web-arm64', 'arm64'), `${arm}\n`);
    assert.deepEqual(readDigestDirectory(image, nested), [
      `${image}@${amd}`,
      `${image}@${arm}`,
    ]);
    rmSync(nested, { recursive: true, force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('manifest publish checks both platforms and ignores unknown attestations', () => {
  const manifest = {
    manifests: [
      { platform: { os: 'linux', architecture: 'amd64' } },
      { platform: { os: 'linux', architecture: 'arm64' } },
      { platform: { os: 'unknown', architecture: 'unknown' } },
    ],
  };
  assert.deepEqual(assertImagePlatforms(manifest), { amd64: 1, arm64: 1 });
  assert.throws(
    () =>
      assertImagePlatforms({
        manifests: [{ platform: { os: 'linux', architecture: 'arm64' } }],
      }),
    /exactly one linux\/amd64/,
  );
  assert.throws(
    () =>
      assertImagePlatforms({
        manifests: [
          { platform: { os: 'linux', architecture: 'amd64' } },
          { platform: { os: 'linux', architecture: 'amd64' } },
          { platform: { os: 'linux', architecture: 'arm64' } },
        ],
      }),
    /exactly one linux\/amd64 image \(found 2\)/,
  );

  const dir = tempDir();
  try {
    const image = 'ghcr.io/android272/vita-api';
    saveDigestFile(dir, 'amd64', `sha256:${'1'.repeat(64)}`);
    saveDigestFile(dir, 'arm64', `sha256:${'2'.repeat(64)}`);
    const tags = [`${image}:latest`, `${image}:sha-${sha}`];
    /** @type {string[][]} */
    const calls = [];
    const published = publishManifest({
      imageName: image,
      tags,
      digestDir: dir,
      runDocker(args) {
        calls.push(args);
        if (args[2] === 'inspect') {
          return JSON.stringify(manifest);
        }
        return '';
      },
    });
    assert.deepEqual(calls[0].slice(0, 3), ['buildx', 'imagetools', 'create']);
    assert.ok(calls[0].includes('-t'));
    assert.ok(calls[0].includes(`${image}:latest`));
    assert.equal(calls[1][2], 'inspect');
    assert.equal(published.sources.length, 2);

    assert.throws(
      () =>
        publishManifest({
          imageName: image,
          tags,
          digestDir: dir,
          runDocker() {
            return JSON.stringify({
              manifests: [{ platform: { os: 'linux', architecture: 'arm64' } }],
            });
          },
        }),
      /linux\/amd64/,
    );
    assert.throws(
      () =>
        imagetoolsCreateArgs(
          image,
          [`${image}:latest`, `${image}:latest`],
          published.sources,
        ),
      /Duplicate tag/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the manifest command can print the imagetools arguments without docker', () => {
  const dir = tempDir();
  try {
    const image = 'ghcr.io/android272/vita-web';
    saveDigestFile(dir, 'amd64', `sha256:${'a'.repeat(64)}`);
    saveDigestFile(dir, 'arm64', `sha256:${'b'.repeat(64)}`);
    const tags = JSON.stringify([`${image}:1.2.3`, `${image}:sha-${sha}`]);
    const result = capture(
      [
        'manifest',
        '--print',
        '--image-name',
        image,
        '--tags',
        tags,
        '--dir',
        dir,
      ],
      {},
    );
    assert.equal(result.code, 0, result.err);
    const printed = JSON.parse(result.out);
    assert.deepEqual(printed.createArgs.slice(0, 3), [
      'buildx',
      'imagetools',
      'create',
    ]);
    assert.equal(printed.sources.length, REQUIRED_ARCHITECTURES.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the CLI process exits non-zero for an unknown command', () => {
  const result = spawnSync(process.execPath, [script, 'ship'], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown command "ship"/);
});

/**
 * Words after `node scripts/ghcr-publish.mjs` on each workflow line that
 * runs it. Quotes are removed. A `$VAR` inside quotes stays one argument.
 * @param {string} workflow
 * @returns {string[][]}
 */
function ghcrPublishInvocations(workflow) {
  const marker = 'node scripts/ghcr-publish.mjs';
  /** @type {string[][]} */
  const invocations = [];
  for (const line of workflow.split('\n')) {
    const start = line.indexOf(marker);
    if (start === -1) {
      continue;
    }
    invocations.push(shellWords(line.slice(start + marker.length).trim()));
  }
  return invocations;
}

/**
 * @param {string} input
 * @returns {string[]}
 */
function shellWords(input) {
  /** @type {string[]} */
  const words = [];
  let current = '';
  let quote = '';
  for (const char of input) {
    if (quote !== '') {
      if (char === quote) {
        quote = '';
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ' ' || char === '\t') {
      if (current !== '') {
        words.push(current);
        current = '';
      }
      continue;
    }
    current += char;
  }
  if (quote !== '') {
    throw new Error(`Unclosed quote in workflow command: ${input}`);
  }
  if (current !== '') {
    words.push(current);
  }
  return words;
}

test('workflow ghcr-publish commands use arguments the CLI accepts', () => {
  const workflow = read('.github/workflows/publish-images.yml');
  const invocations = ghcrPublishInvocations(workflow);
  assert.equal(invocations.length, 4);

  const commands = invocations.map((args) => {
    return parseArgs(['node', 'scripts/ghcr-publish.mjs', ...args]).command;
  });
  assert.deepEqual(commands.sort(), [
    'manifest',
    'save-digest',
    'tags',
    'tags',
  ]);

  const manifest = invocations.find((args) => args[0] === 'manifest');
  const saveDigest = invocations.find((args) => args[0] === 'save-digest');
  assert.ok(manifest);
  assert.ok(saveDigest);
  assert.deepEqual(
    manifest.filter((arg) => arg.startsWith('--')),
    ['--image-name', '--tags', '--dir'],
  );
  assert.deepEqual(
    saveDigest.filter((arg) => arg.startsWith('--')),
    ['--arch', '--digest', '--dir'],
  );
  assert.throws(
    () =>
      parseArgs([
        'node',
        'scripts/ghcr-publish.mjs',
        'manifest',
        '--digest-dir',
        '/tmp/digests',
      ]),
    /Unknown argument "--digest-dir"/,
  );
});

test('the publish workflow uses GITHUB_TOKEN, both platforms, and the production Dockerfiles', () => {
  const workflow = read('.github/workflows/publish-images.yml');
  const secrets = [...workflow.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map(
    (match) => match[1],
  );
  assert.deepEqual([...new Set(secrets)], ['GITHUB_TOKEN']);
  assert.equal([...workflow.matchAll(/packages: write/g)].length, 2);
  assert.equal([...workflow.matchAll(/actions: write/g)].length, 2);
  assert.match(workflow, /permissions:\n {2}contents: read\n/);
  assert.doesNotMatch(workflow, /pull_request:/);
  assert.doesNotMatch(workflow, /setup-qemu/);
  assert.match(workflow, /branches:\n {6}- main\n/);
  assert.match(workflow, /tags:\n {6}- 'v\*\.\*\.\*'\n/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /provenance: false/);
  assert.match(workflow, /push-by-digest=true/);
  assert.match(workflow, /node-version-file: \.nvmrc/);
  assert.match(workflow, /node scripts\/ghcr-publish\.mjs tags/);
  assert.match(workflow, /node scripts\/ghcr-publish\.mjs save-digest/);
  assert.match(workflow, /node scripts\/ghcr-publish\.mjs manifest/);
  for (const arch of REQUIRED_ARCHITECTURES) {
    assert.equal(
      [...workflow.matchAll(new RegExp(`platform: linux/${arch}\\n`, 'g'))]
        .length,
      2,
      `expected two linux/${arch} build legs`,
    );
  }
  assert.equal(
    [...workflow.matchAll(/runner: ubuntu-24\.04-arm\n/g)].length,
    2,
  );
  assert.equal([...workflow.matchAll(/runner: ubuntu-24\.04\n/g)].length, 2);
  assert.match(workflow, /dockerfile: docker\/Dockerfile\.api/);
  assert.match(workflow, /dockerfile: docker\/Dockerfile\.web/);
  assert.match(workflow, /org\.opencontainers\.image\.source=/);
  assert.match(workflow, /DOCKER_BUILD_RECORD_UPLOAD: 'false'/);
});

test('CI lints workflows and the image tests run with the other script tests', () => {
  const ci = read('.github/workflows/ci.yml');
  const manifest = JSON.parse(read('package.json'));
  assert.match(ci, /version=1\.7\.12/);
  assert.match(ci, /actionlint_\$\{version\}_linux_amd64\.tar\.gz/);
  assert.match(
    ci,
    /8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8/,
  );
  assert.match(ci, /sha256sum -c -/);
  assert.match(manifest.scripts.test, /scripts\/ghcr-publish\.test\.mjs/);
});

test('docs name the images, tags, platforms, public visibility, and docker login', () => {
  const production = read('docs/production.md');
  const design = read('DESIGN.md');
  const readme = read('README.md');
  const compose = read('docker-compose.prod.yml');
  for (const doc of [production, readme]) {
    assert.match(doc, /ghcr\.io\/android272\/vita-api/);
    assert.match(doc, /ghcr\.io\/android272\/vita-web/);
  }
  assert.match(production, /linux\/amd64/);
  assert.match(production, /linux\/arm64/);
  assert.match(production, /`latest`, `edge`, `sha-<commit>`/);
  assert.match(production, /`1\.2\.3`, `1\.2`, `1`, `sha-<commit>`/);
  assert.match(production, /docker login ghcr\.io/);
  assert.match(production, /read:packages/);
  assert.match(production, /Change visibility/);
  assert.match(production, /Making a package public is permanent/);
  assert.match(production, /vita-api:local/);
  assert.match(production, /vita-web:local/);
  assert.match(design, /ghcr\.io\/<username>\/vita-api/);
  assert.match(design, /ghcr\.io\/<username>\/vita-web/);
  assert.match(design, /linux\/amd64/);
  assert.match(design, /docker-compose\.prod\.yml/);
  assert.match(
    compose,
    /image: ghcr\.io\/android272\/vita-api:\$\{VITA_VERSION:-latest\}/,
  );
  assert.match(
    compose,
    /image: ghcr\.io\/android272\/vita-web:\$\{VITA_VERSION:-latest\}/,
  );
  assert.doesNotMatch(compose, /image: vita-api:local/);
  assert.doesNotMatch(compose, /image: vita-web:local/);
  const buildOverride = read('docker-compose.prod.build.yml');
  assert.match(buildOverride, /image: vita-api:local/);
  assert.match(buildOverride, /image: vita-web:local/);
  assert.match(buildOverride, /dockerfile: docker\/Dockerfile\.api/);
  assert.match(buildOverride, /dockerfile: docker\/Dockerfile\.web/);
});
