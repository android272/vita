/* global process */
// Image names, tags, and manifest checks for the GHCR publish workflow.
//
// main            -> latest, edge, sha-<commit>
// v1.2.3          -> 1.2.3, 1.2, 1, sha-<commit>
// v1.2.3-rc.1     -> 1.2.3-rc.1, sha-<commit>
// manual, other   -> sha-<commit>
//
// linux/amd64 is required (Synology DS1522+). linux/arm64 is published
// beside it. A manifest is tagged only when both digests are present.

import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** @typedef {'api' | 'web'} ImageService */

/** @typedef {{
 *   eventName: string,
 *   ref: string,
 *   sha: string,
 *   defaultBranch?: string,
 * }} PublishEvent */

/** @typedef {{ name: string, tags: string[] }} ImagePlan */

export const IMAGE_SERVICES = /** @type {const} */ (['api', 'web']);

/** Synology DS1522+ is linux/amd64. arm64 is included for other hosts. */
export const REQUIRED_ARCHITECTURES = /** @type {const} */ (['amd64', 'arm64']);

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const DOCKER_TAG = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;

const DIGEST = /^sha256:[0-9a-f]{64}$/;

/**
 * @param {unknown} error
 * @param {string} message
 * @returns {never}
 */
function rethrow(error, message) {
  throw new Error(message, { cause: error });
}

/**
 * @param {string} tag
 */
export function assertDockerTag(tag) {
  if (!DOCKER_TAG.test(tag)) {
    throw new Error(`"${tag}" is not a valid Docker tag.`);
  }
}

/**
 * @param {string} owner
 * @returns {string}
 */
export function normalizeOwner(owner) {
  if (typeof owner !== 'string') {
    throw new Error('GHCR owner must be a string.');
  }
  const normalized = owner.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/.test(normalized)) {
    throw new Error(
      `GHCR owner "${owner}" cannot be used in an image name. Use the GitHub account name.`,
    );
  }
  return normalized;
}

/**
 * @param {string} service
 * @returns {asserts service is ImageService}
 */
export function assertService(service) {
  if (service !== 'api' && service !== 'web') {
    throw new Error(`Unknown image "${service}". Expected api or web.`);
  }
}

/**
 * @param {string} owner
 * @param {string} service
 * @returns {string}
 */
export function ghcrImageName(owner, service) {
  assertService(service);
  return `ghcr.io/${normalizeOwner(owner)}/vita-${service}`;
}

/**
 * @param {string} imageName
 * @returns {{ owner: string, repository: string }}
 */
export function assertImageName(imageName) {
  const match =
    /^ghcr\.io\/([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/(vita-(?:api|web))$/.exec(
      imageName,
    );
  if (!match) {
    throw new Error(`Refusing image name "${imageName}".`);
  }
  return { owner: match[1], repository: match[2] };
}

/**
 * @param {string} imageName
 * @param {string} fullTag
 */
export function assertImageTag(imageName, fullTag) {
  assertImageName(imageName);
  const prefix = `${imageName}:`;
  if (!fullTag.startsWith(prefix)) {
    throw new Error(`Tag "${fullTag}" is not for ${imageName}.`);
  }
  assertDockerTag(fullTag.slice(prefix.length));
}

/**
 * @param {string} digest
 * @returns {string}
 */
export function assertDigest(digest) {
  if (typeof digest !== 'string' || !DIGEST.test(digest)) {
    throw new Error(
      `Build digest must be sha256 and 64 hex characters. Received "${digest}".`,
    );
  }
  return digest;
}

/**
 * @param {string} arch
 */
export function assertArchitecture(arch) {
  if (arch !== 'amd64' && arch !== 'arm64') {
    throw new Error(
      `Unsupported architecture "${arch}". Expected linux/amd64 or linux/arm64.`,
    );
  }
}

/**
 * @param {string} name
 */
function assertBranchName(name) {
  if (
    typeof name !== 'string' ||
    name.length === 0 ||
    name.length > 255 ||
    name.startsWith('/') ||
    name.endsWith('/') ||
    name.includes('..') ||
    !/^[A-Za-z0-9._/-]+$/.test(name)
  ) {
    throw new Error(`Default branch "${name}" is not a usable branch name.`);
  }
}

/**
 * @param {string} rawTag
 * @param {string} shaTag
 * @returns {string[]}
 */
function tagsForVersion(rawTag, shaTag) {
  if (!rawTag.startsWith('v')) {
    throw new Error(
      `Version tag "${rawTag}" must start with v, for example v1.2.3.`,
    );
  }
  const version = rawTag.slice(1);
  const match = SEMVER.exec(version);
  if (!match) {
    throw new Error(
      `Version tag "${rawTag}" is not semver. Use v1.2.3 or v1.2.3-rc.1.`,
    );
  }
  for (const tag of [version, shaTag]) {
    assertDockerTag(tag);
  }
  const prerelease = match[4];
  if (prerelease) {
    return [version, shaTag];
  }
  const major = match[1];
  const minor = match[2];
  const patch = match[3];
  const tags = [
    `${major}.${minor}.${patch}`,
    `${major}.${minor}`,
    major,
    shaTag,
  ];
  for (const tag of tags) {
    assertDockerTag(tag);
  }
  return tags;
}

/**
 * Tag names for one publish, without the registry or image name.
 *
 * @param {PublishEvent} event
 * @returns {string[]}
 */
export function publishTagNames(event) {
  if (
    !event ||
    typeof event.eventName !== 'string' ||
    typeof event.ref !== 'string'
  ) {
    throw new Error('Publish event is missing eventName or ref.');
  }
  if (event.eventName !== 'push' && event.eventName !== 'workflow_dispatch') {
    throw new Error(
      `Refusing to publish images for event "${event.eventName}". Publishing runs on push and workflow_dispatch.`,
    );
  }
  if (typeof event.sha !== 'string') {
    throw new Error('Commit SHA must be a 40-character hex string.');
  }
  const sha = event.sha.toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('Commit SHA must be a 40-character hex string.');
  }
  const defaultBranch = event.defaultBranch ?? 'main';
  assertBranchName(defaultBranch);

  const shaTag = `sha-${sha}`;
  assertDockerTag(shaTag);

  if (event.ref === `refs/heads/${defaultBranch}`) {
    return ['latest', 'edge', shaTag];
  }
  if (event.ref.startsWith('refs/tags/')) {
    return tagsForVersion(event.ref.slice('refs/tags/'.length), shaTag);
  }
  if (
    event.eventName === 'workflow_dispatch' &&
    event.ref.startsWith('refs/heads/')
  ) {
    return [shaTag];
  }
  throw new Error(
    `Refusing to publish images for ${event.ref || 'an empty ref'}. Push to ${defaultBranch} or push a vX.Y.Z tag.`,
  );
}

/**
 * @param {string} owner
 * @param {PublishEvent} event
 * @returns {{ api: ImagePlan, web: ImagePlan }}
 */
export function planRelease(owner, event) {
  const tags = publishTagNames(event);
  /** @type {{ api: ImagePlan, web: ImagePlan }} */
  const images = {
    api: { name: '', tags: [] },
    web: { name: '', tags: [] },
  };
  for (const service of IMAGE_SERVICES) {
    const name = ghcrImageName(owner, service);
    images[service] = {
      name,
      tags: tags.map((tag) => {
        const full = `${name}:${tag}`;
        assertImageTag(name, full);
        return full;
      }),
    };
  }
  return images;
}

/**
 * @param {{ api: ImagePlan, web: ImagePlan }} plan
 * @param {ImageService | undefined} image
 * @returns {string}
 */
export function formatPlan(plan, image) {
  const entries = image ? [plan[image]] : [plan.api, plan.web];
  /** @type {string[]} */
  const lines = [];
  for (const entry of entries) {
    lines.push(entry.name);
    for (const full of entry.tags) {
      lines.push(`  ${full.slice(entry.name.length + 1)}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * @param {{ api: ImagePlan, web: ImagePlan }} plan
 * @param {ImageService | undefined} image
 * @returns {string[]}
 */
export function outputLinesFor(plan, image) {
  if (image) {
    const entry = plan[image];
    return [`image=${entry.name}`, `tags=${JSON.stringify(entry.tags)}`];
  }
  return [
    `api_image=${plan.api.name}`,
    `api_tags=${JSON.stringify(plan.api.tags)}`,
    `web_image=${plan.web.name}`,
    `web_tags=${JSON.stringify(plan.web.tags)}`,
  ];
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string[]} lines
 */
export function writeGithubOutput(env, lines) {
  const path = env.GITHUB_OUTPUT;
  if (!path) {
    return;
  }
  for (const line of lines) {
    if (line.includes('\n') || line.includes('\r')) {
      throw new Error('Refusing to write a multi-line GitHub Actions output.');
    }
  }
  appendFileSync(path, `${lines.join('\n')}\n`, 'utf8');
}

/**
 * @param {PublishEvent} event
 * @param {NodeJS.ProcessEnv} env
 * @returns {PublishEvent}
 */
function eventFromEnv(event, env) {
  return {
    eventName: event.eventName,
    ref: event.ref,
    sha: event.sha,
    defaultBranch: event.defaultBranch ?? env.VITA_DEFAULT_BRANCH ?? 'main',
  };
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @returns {PublishEvent}
 */
export function publishEventFromEnv(env) {
  const eventName = env.GITHUB_EVENT_NAME;
  const ref = env.GITHUB_REF;
  const sha = env.GITHUB_SHA;
  if (!eventName || !ref || !sha) {
    throw new Error(
      'GITHUB_EVENT_NAME, GITHUB_REF, and GITHUB_SHA are required to choose image tags.',
    );
  }
  return eventFromEnv({ eventName, ref, sha }, env);
}

/**
 * @param {string} digestDir
 * @param {string} arch
 * @param {string} digest
 * @returns {string}
 */
export function saveDigestFile(digestDir, arch, digest) {
  assertArchitecture(arch);
  assertDigest(digest);
  mkdirSync(digestDir, { recursive: true });
  const path = join(digestDir, arch);
  try {
    writeFileSync(path, `${digest}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error ? error.code : '';
    if (code === 'EEXIST') {
      rethrow(
        error,
        `Digest for linux/${arch} is already recorded at ${path}.`,
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    rethrow(error, `Could not record the linux/${arch} digest: ${message}`);
  }
  return path;
}

/**
 * @param {string} digestDir
 * @returns {{ amd64: string[], arm64: string[], unexpected: string[] }}
 */
function collectDigestFiles(digestDir) {
  /** @type {{ amd64: string[], arm64: string[], unexpected: string[] }} */
  const found = { amd64: [], arm64: [], unexpected: [] };
  /** @type {string[]} */
  let names;
  try {
    names = readdirSync(digestDir);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    rethrow(error, `Cannot read digest directory ${digestDir}: ${message}`);
  }
  /**
   * @param {string} path
   * @param {string} name
   */
  function consider(path, name) {
    if (name === 'amd64' || name === 'arm64') {
      found[name].push(path);
      return;
    }
    found.unexpected.push(name);
  }
  for (const name of names) {
    const path = join(digestDir, name);
    let stat;
    try {
      stat = statSync(path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      rethrow(error, `Cannot stat digest path ${path}: ${message}`);
    }
    if (stat.isFile()) {
      consider(path, name);
      continue;
    }
    if (!stat.isDirectory()) {
      throw new Error(`Digest path ${path} is not a file.`);
    }
    // download-artifact can wrap each artifact in its own directory.
    let children;
    try {
      children = readdirSync(path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      rethrow(error, `Cannot read digest directory ${path}: ${message}`);
    }
    for (const child of children) {
      const childPath = join(path, child);
      let childStat;
      try {
        childStat = statSync(childPath);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        rethrow(error, `Cannot stat digest path ${childPath}: ${message}`);
      }
      if (!childStat.isFile()) {
        throw new Error(`Digest path ${childPath} is not a file.`);
      }
      consider(childPath, child);
    }
  }
  found.unexpected.sort();
  return found;
}

/**
 * @param {string} imageName
 * @param {string} digestDir
 * @returns {string[]}
 */
export function readDigestDirectory(imageName, digestDir) {
  assertImageName(imageName);
  const found = collectDigestFiles(digestDir);
  if (found.unexpected.length > 0) {
    throw new Error(`Unexpected digest files: ${found.unexpected.join(', ')}.`);
  }
  /** @type {string[]} */
  const sources = [];
  for (const arch of REQUIRED_ARCHITECTURES) {
    const paths = found[arch];
    if (paths.length === 0) {
      throw new Error(
        `Missing linux/${arch} digest in ${digestDir}. The ${arch} image did not build, so the manifest was not published.`,
      );
    }
    if (paths.length !== 1) {
      throw new Error(
        `Found ${paths.length} linux/${arch} digests in ${digestDir}.`,
      );
    }
    const digest = readFileSync(paths[0], 'utf8').trim();
    try {
      assertDigest(digest);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      rethrow(error, `linux/${arch} digest is invalid: ${message}`);
    }
    sources.push(`${imageName}@${digest}`);
  }
  return sources;
}

/**
 * @param {unknown} manifest
 * @returns {{ amd64: number, arm64: number }}
 */
export function assertImagePlatforms(manifest) {
  if (
    manifest === null ||
    typeof manifest !== 'object' ||
    !('manifests' in manifest) ||
    !Array.isArray(manifest.manifests)
  ) {
    throw new Error('Image inspect did not return a manifest list.');
  }
  const counts = { amd64: 0, arm64: 0 };
  for (const entry of manifest.manifests) {
    if (!entry || typeof entry !== 'object' || !('platform' in entry)) {
      continue;
    }
    const platform = entry.platform;
    if (!platform || typeof platform !== 'object') {
      continue;
    }
    if (!('os' in platform) || platform.os !== 'linux') {
      continue;
    }
    if (!('architecture' in platform)) {
      continue;
    }
    if (
      platform.architecture === 'amd64' ||
      platform.architecture === 'arm64'
    ) {
      counts[platform.architecture] += 1;
    }
  }
  for (const arch of REQUIRED_ARCHITECTURES) {
    if (counts[arch] !== 1) {
      throw new Error(
        `Published manifest must contain exactly one linux/${arch} image (found ${counts[arch]}).`,
      );
    }
  }
  return counts;
}

/**
 * @param {string} imageName
 * @param {string[]} tags
 * @param {string[]} sources
 * @returns {string[]}
 */
export function imagetoolsCreateArgs(imageName, tags, sources) {
  if (!Array.isArray(tags) || tags.length === 0) {
    throw new Error(`No tags to publish for ${imageName}.`);
  }
  if (
    !Array.isArray(sources) ||
    sources.length !== REQUIRED_ARCHITECTURES.length
  ) {
    throw new Error(
      `Expected ${REQUIRED_ARCHITECTURES.length} image digests for ${imageName}.`,
    );
  }
  /** @type {string[]} */
  const args = ['buildx', 'imagetools', 'create'];
  const seen = new Set();
  for (const tag of tags) {
    assertImageTag(imageName, tag);
    if (seen.has(tag)) {
      throw new Error(`Duplicate tag ${tag}.`);
    }
    seen.add(tag);
    args.push('-t', tag);
  }
  for (const source of sources) {
    if (!source.startsWith(`${imageName}@sha256:`)) {
      throw new Error(`Refusing digest source "${source}".`);
    }
    args.push(source);
  }
  return args;
}

/**
 * @param {string} value
 * @param {string} imageName
 * @returns {string[]}
 */
export function parseTagList(value, imageName) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`No tags to publish for ${imageName}.`);
  }
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    rethrow(error, `Image tags are not JSON: ${message}`);
  }
  if (!Array.isArray(parsed) || parsed.some((tag) => typeof tag !== 'string')) {
    throw new Error('Image tags must be a JSON array of strings.');
  }
  /** @type {string[]} */
  const tags = [];
  for (const tag of parsed) {
    if (typeof tag !== 'string') {
      throw new Error('Image tags must be a JSON array of strings.');
    }
    assertImageTag(imageName, tag);
    tags.push(tag);
  }
  return tags;
}

/**
 * @param {string[]} args
 * @returns {string}
 */
export function runDocker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8' });
  if (result.error) {
    throw new Error(`Could not run docker: ${result.error.message}`);
  }
  if (result.signal) {
    throw new Error(`docker was killed by ${result.signal}.`);
  }
  if (result.status !== 0) {
    const detail = [result.stderr, result.stdout]
      .filter((part) => part && part.trim().length > 0)
      .join('\n')
      .trim();
    throw new Error(`docker exited ${result.status}: ${detail || 'no output'}`);
  }
  return result.stdout;
}

/**
 * @param {{
 *   imageName: string,
 *   tags: string[],
 *   digestDir: string,
 *   runDocker?: (args: string[]) => string,
 * }} options
 * @returns {{ createArgs: string[], sources: string[] }}
 */
export function publishManifest(options) {
  const sources = readDigestDirectory(options.imageName, options.digestDir);
  const createArgs = imagetoolsCreateArgs(
    options.imageName,
    options.tags,
    sources,
  );
  const run = options.runDocker ?? runDocker;
  run(createArgs);
  const raw = run([
    'buildx',
    'imagetools',
    'inspect',
    '--raw',
    options.tags[0],
  ]);
  /** @type {unknown} */
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    rethrow(error, `Image inspect was not JSON: ${message}`);
  }
  assertImagePlatforms(manifest);
  return { createArgs, sources };
}

/**
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const args = argv.slice(2);
  let command = 'tags';
  if (args[0] && !args[0].startsWith('--')) {
    command = /** @type {string} */ (args.shift());
  }
  if (
    command !== 'tags' &&
    command !== 'save-digest' &&
    command !== 'manifest'
  ) {
    throw new Error(
      `Unknown command "${command}". Expected tags, save-digest, or manifest.`,
    );
  }
  /** @type {{ image?: string, arch?: string, digest?: string, dir?: string, imageName?: string, tags?: string, print: boolean }} */
  const flags = { print: false };
  let index = 0;
  while (index < args.length) {
    const arg = args[index];
    index += 1;
    if (arg === '--print') {
      flags.print = true;
      continue;
    }
    const names = {
      '--image': 'image',
      '--arch': 'arch',
      '--digest': 'digest',
      '--dir': 'dir',
      '--image-name': 'imageName',
      '--tags': 'tags',
    };
    const key = names[/** @type {keyof typeof names} */ (arg)];
    if (!key) {
      throw new Error(`Unknown argument "${arg}".`);
    }
    const value = args[index];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Argument ${arg} requires a value.`);
    }
    index += 1;
    if (key === 'image') flags.image = value;
    else if (key === 'arch') flags.arch = value;
    else if (key === 'digest') flags.digest = value;
    else if (key === 'dir') flags.dir = value;
    else if (key === 'imageName') flags.imageName = value;
    else if (key === 'tags') flags.tags = value;
  }
  return { command, ...flags };
}

/**
 * @param {string | undefined} value
 * @param {string | undefined} fallback
 * @param {string} label
 * @returns {string}
 */
function requiredString(value, fallback, label) {
  const chosen = value ?? fallback;
  if (!chosen) {
    throw new Error(`${label} is required.`);
  }
  return chosen;
}

/**
 * @param {ReturnType<typeof parseArgs>} args
 * @param {NodeJS.ProcessEnv} env
 * @param {{ write: (chunk: string) => void }} stdout
 */
function execute(args, env, stdout) {
  if (args.command === 'tags') {
    const owner = env.GITHUB_REPOSITORY_OWNER;
    if (!owner) {
      throw new Error('GITHUB_REPOSITORY_OWNER is required to name images.');
    }
    if (args.image !== undefined) {
      assertService(args.image);
    }
    const plan = planRelease(owner, publishEventFromEnv(env));
    const image = args.image;
    stdout.write(formatPlan(plan, image));
    writeGithubOutput(env, outputLinesFor(plan, image));
    return;
  }

  if (args.command === 'save-digest') {
    const arch = requiredString(args.arch, env.ARCH, 'Architecture');
    const digest = requiredString(args.digest, env.DIGEST, 'Digest');
    const dir = requiredString(args.dir, env.DIGEST_DIR, 'Digest directory');
    const path = saveDigestFile(dir, arch, digest);
    stdout.write(`Recorded linux/${arch} digest at ${path}\n`);
    return;
  }

  const imageName = requiredString(
    args.imageName,
    env.IMAGE_NAME,
    'Image name',
  );
  const tagJson = requiredString(args.tags, env.IMAGE_TAGS, 'Image tags');
  const digestDir = requiredString(
    args.dir,
    env.DIGEST_DIR,
    'Digest directory',
  );
  const tags = parseTagList(tagJson, imageName);
  if (args.print) {
    const sources = readDigestDirectory(imageName, digestDir);
    const createArgs = imagetoolsCreateArgs(imageName, tags, sources);
    stdout.write(`${JSON.stringify({ createArgs, sources })}\n`);
    return;
  }
  publishManifest({ imageName, tags, digestDir });
  stdout.write(`Published ${tags.join(', ')}\n`);
  stdout.write(
    `Platforms: ${REQUIRED_ARCHITECTURES.map((arch) => `linux/${arch}`).join(', ')}\n`,
  );
}

/**
 * @param {string[]} argv
 * @param {NodeJS.ProcessEnv} env
 * @param {{ write: (chunk: string) => void }} stdout
 * @param {{ write: (chunk: string) => void }} stderr
 * @returns {number}
 */
export function main(argv, env, stdout, stderr) {
  try {
    execute(parseArgs(argv), env, stdout);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stderr.write(`${message}\n`);
    return 1;
  }
}

/**
 * @param {string[]} [argv]
 * @param {string} [url]
 */
export function isDirectRun(argv = process.argv, url = import.meta.url) {
  const entry = argv[1];
  if (!entry) {
    return false;
  }
  return url === pathToFileURL(entry).href;
}

if (isDirectRun()) {
  process.exitCode = main(
    process.argv,
    process.env,
    process.stdout,
    process.stderr,
  );
}
