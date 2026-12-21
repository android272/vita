import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { FileAssetRecord } from '@vita/types';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { MAX_FILE_ASSET_BYTES } from '../src/files/file-asset-limits.js';
import { fileStorageKey } from '../src/files/file-storage.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the file storage database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the file storage database tests.',
  );
}

const PASSWORD = 'file-member-password';

describe('file assets', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let uploadsDir = '';
  const run = crypto.randomUUID().slice(0, 8);
  let homeId = '';
  let otherId = '';
  let memberId = '';
  let housemateId = '';
  let neighborId = '';
  let outsiderId = '';
  let adminId = '';
  let memberCookie = '';
  let housemateCookie = '';
  let neighborCookie = '';
  let outsiderCookie = '';
  let adminCookie = '';

  beforeAll(async () => {
    uploadsDir = mkdtempSync(join(tmpdir(), 'vita-file-assets-'));
    process.env.UPLOADS_DIR = uploadsDir;

    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);

    const home = await households.create(`Files ${run} Home`);
    const other = await households.create(`Files ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `file-a-${run}`,
      displayName: 'File member',
      role: 'MEMBER',
      passwordHash,
    });
    const housemate = await users.create({
      username: `file-h-${run}`,
      displayName: 'File housemate',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `file-b-${run}`,
      displayName: 'File neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `file-o-${run}`,
      displayName: 'File outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `file-admin-${run}`,
      displayName: 'File admin',
      role: 'ADMIN',
      passwordHash,
    });
    memberId = member.id;
    housemateId = housemate.id;
    neighborId = neighbor.id;
    outsiderId = outsider.id;
    adminId = admin.id;
    await households.addMember({
      userId: member.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: housemate.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: neighbor.id,
      householdId: other.id,
      role: 'MEMBER',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    memberCookie = await login(app, member.username ?? '', PASSWORD);
    housemateCookie = await login(app, housemate.username ?? '', PASSWORD);
    neighborCookie = await login(app, neighbor.username ?? '', PASSWORD);
    outsiderCookie = await login(app, outsider.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.fileAsset.deleteMany({
          where: { householdId: { in: householdIds } },
        });
      }
      const userIds = [
        memberId,
        housemateId,
        neighborId,
        outsiderId,
        adminId,
      ].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      if (householdIds.length > 0) {
        await prisma.household.deleteMany({
          where: { id: { in: householdIds } },
        });
      }
      await prisma.instanceModule.updateMany({
        where: { moduleId: 'recipes' },
        data: { enabled: true },
      });
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
    if (uploadsDir !== '') {
      rmSync(uploadsDir, { recursive: true, force: true });
    }
  });

  it('stores JPEG, PNG, and WebP with a checksum and a thumbnail', async () => {
    const jpeg = await sample('jpeg');
    const png = await sample('png');
    const webp = await sample('webp');
    const jpegAsset = await upload(app, memberCookie, jpeg, 'image/jpeg');
    const pngAsset = await upload(app, memberCookie, png, 'image/png');
    const webpAsset = await upload(app, memberCookie, webp, 'image/webp');

    expect(jpegAsset).toMatchObject({
      householdId: homeId,
      userId: null,
      mimeType: 'image/jpeg',
      byteSize: jpeg.length,
      checksum: sha256(jpeg),
      status: 'READY',
      hasThumbnail: true,
      createdById: memberId,
    });
    expect(jpegAsset).not.toHaveProperty('storageKey');
    expect(pngAsset.checksum).toBe(sha256(png));
    expect(webpAsset.mimeType).toBe('image/webp');

    const downloaded = await download(
      app,
      memberCookie,
      `/files/${jpegAsset.id}/content`,
    );
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers['content-type']).toMatch(/image\/jpeg/);
    expect(downloaded.headers['cache-control']).toBe('private, no-store');
    const downloadedBytes = bodyBuffer(downloaded.body);
    expect(downloadedBytes.equals(jpeg)).toBe(true);
    expect(sha256(downloadedBytes)).toBe(jpegAsset.checksum);

    const stored = readFileSync(
      join(uploadsDir, fileStorageKey(homeId, jpegAsset.id, 'original')),
    );
    expect(stored.equals(jpeg)).toBe(true);
    expect(sha256(stored)).toBe(jpegAsset.checksum);

    const thumbnail = await download(
      app,
      memberCookie,
      `/files/${jpegAsset.id}/thumbnail`,
    );
    expect(thumbnail.status).toBe(200);
    expect(thumbnail.headers['content-type']).toMatch(/image\/webp/);
    const meta = await sharp(bodyBuffer(thumbnail.body)).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBeGreaterThan(0);

    const shared = await request(app.getHttpServer())
      .get(`/files/${jpegAsset.id}/content`)
      .set('Cookie', housemateCookie);
    expect(shared.status).toBe(200);
  });

  it('completes a two-step upload', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/files/uploads')
      .set('Cookie', memberCookie)
      .send({ personal: false, householdId: homeId });
    expect(created.status).toBe(201);
    const pending = created.body as FileAssetRecord;
    expect(pending).toMatchObject({
      status: 'PENDING',
      mimeType: null,
      byteSize: null,
      checksum: null,
      hasThumbnail: false,
      userId: null,
    });

    const png = await sample('png');
    const completed = await request(server)
      .post(`/files/${pending.id}/content`)
      .set('Cookie', memberCookie)
      .attach('file', png, { filename: 'photo.png', contentType: 'image/png' });
    expect(completed.status).toBe(200);
    expect(completed.body).toMatchObject({
      id: pending.id,
      status: 'READY',
      checksum: sha256(png),
      mimeType: 'image/png',
    });

    const again = await request(server)
      .post(`/files/${pending.id}/content`)
      .set('Cookie', memberCookie)
      .attach('file', png, { filename: 'photo.png', contentType: 'image/png' });
    expect(again.status).toBe(409);
    expect(again.body.message).toBe('This upload is already complete.');
  });

  it('rejects files outside the type and size limits, including a spoofed type', async () => {
    const server = app.getHttpServer();
    const png = await sample('png');
    const spoofed = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .attach('file', png, {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      });
    expect(spoofed.status).toBe(400);
    expect(spoofed.body.message).toBe(
      'The file is a PNG image, but the declared type is image/jpeg.',
    );

    const text = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .attach('file', Buffer.from('hello'), {
        filename: 'notes.jpg',
        contentType: 'image/jpeg',
      });
    expect(text.status).toBe(400);
    expect(text.body.message).toBe('The file is not a JPEG image.');

    const gif = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .attach('file', Buffer.from('GIF89a'), {
        filename: 'anim.gif',
        contentType: 'image/gif',
      });
    expect(gif.status).toBe(400);
    expect(gif.body.message).toBe(
      'Only JPEG, PNG, and WebP images are allowed.',
    );

    const oversized = Buffer.alloc(MAX_FILE_ASSET_BYTES + 1, 0);
    const tooBig = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .attach('file', oversized, {
        filename: 'big.jpg',
        contentType: 'image/jpeg',
      });
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.message).toBe('File is larger than the 10 MiB limit.');

    const missing = await request(server)
      .post('/files')
      .set('Cookie', memberCookie);
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe('Choose a JPEG, PNG, or WebP image.');
  });

  it('rejects unauthenticated upload, read, and delete', async () => {
    const jpeg = await sample('jpeg');
    const asset = await upload(app, memberCookie, jpeg, 'image/jpeg');
    const server = app.getHttpServer();

    const uploadDenied = await request(server)
      .post('/files')
      .attach('file', jpeg, {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      });
    expect(uploadDenied.status).toBe(401);

    const readDenied = await request(server).get(`/files/${asset.id}/content`);
    expect(readDenied.status).toBe(401);

    const thumbDenied = await request(server).get(
      `/files/${asset.id}/thumbnail`,
    );
    expect(thumbDenied.status).toBe(401);

    const deleteDenied = await request(server).delete(`/files/${asset.id}`);
    expect(deleteDenied.status).toBe(401);
    expect(uploadDenied.body.message).toBe('Authentication is required.');
  });

  it('denies another household and another user on a personal file', async () => {
    const server = app.getHttpServer();
    const jpeg = await sample('jpeg');
    const shared = await upload(app, memberCookie, jpeg, 'image/jpeg');
    const personalResponse = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .field('personal', 'true')
      .attach('file', jpeg, {
        filename: 'mine.jpg',
        contentType: 'image/jpeg',
      });
    expect(personalResponse.status).toBe(201);
    const personal = personalResponse.body as FileAssetRecord;
    expect(personal.userId).toBe(memberId);

    const neighborRead = await request(server)
      .get(`/files/${shared.id}/content`)
      .set('Cookie', neighborCookie);
    expect(neighborRead.status).toBe(404);
    expect(neighborRead.body.message).toBe('File was not found.');

    const neighborDelete = await request(server)
      .delete(`/files/${shared.id}`)
      .set('Cookie', neighborCookie);
    expect(neighborDelete.status).toBe(404);
    expect(neighborDelete.body.message).toBe('File was not found.');

    const housematePersonal = await request(server)
      .get(`/files/${personal.id}/content`)
      .set('Cookie', housemateCookie);
    expect(housematePersonal.status).toBe(404);
    expect(housematePersonal.body.message).toBe('File was not found.');

    const housemateDelete = await request(server)
      .delete(`/files/${personal.id}`)
      .set('Cookie', housemateCookie);
    expect(housemateDelete.status).toBe(404);

    const owner = await request(server)
      .get(`/files/${personal.id}/thumbnail`)
      .set('Cookie', memberCookie);
    expect(owner.status).toBe(200);

    const mismatch = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .field('householdId', otherId)
      .attach('file', jpeg, {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      });
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );

    const outsider = await request(server)
      .post('/files')
      .set('Cookie', outsiderCookie)
      .attach('file', jpeg, {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      });
    expect(outsider.status).toBe(403);
    expect(outsider.body.message).toBe(
      'An active household membership is required.',
    );

    const removed = await request(server)
      .delete(`/files/${personal.id}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(200);
    const gone = await request(server)
      .get(`/files/${personal.id}/content`)
      .set('Cookie', memberCookie);
    expect(gone.status).toBe(404);
    const row = await prisma.fileAsset.findUniqueOrThrow({
      where: { id: personal.id },
    });
    expect(row.deletedAt).toBeInstanceOf(Date);

    await request(server)
      .patch('/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    const still = await prisma.fileAsset.findUniqueOrThrow({
      where: { id: shared.id },
    });
    expect(still.deletedAt).toBeNull();
    const afterDisable = await request(server)
      .get(`/files/${shared.id}/content`)
      .set('Cookie', memberCookie);
    expect(afterDisable.status).toBe(200);
    await request(server)
      .patch('/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ enabled: true });
  });
});

async function upload(
  app: INestApplication,
  cookie: string,
  bytes: Buffer,
  contentType: string,
): Promise<FileAssetRecord> {
  const response = await request(app.getHttpServer())
    .post('/files')
    .set('Cookie', cookie)
    .attach('file', bytes, { filename: 'photo.bin', contentType });
  expect(response.status).toBe(201);
  return response.body as FileAssetRecord;
}

async function sample(format: 'jpeg' | 'png' | 'webp'): Promise<Buffer> {
  const image = sharp({
    create: {
      width: 6,
      height: 4,
      channels: 3,
      background: { r: 1, g: 2, b: 3 },
    },
  });
  if (format === 'jpeg') {
    return image.jpeg().toBuffer();
  }
  if (format === 'png') {
    return image.png().toBuffer();
  }
  return image.webp().toBuffer();
}

async function download(
  app: INestApplication,
  cookie: string,
  path: string,
): Promise<request.Response> {
  return request(app.getHttpServer())
    .get(path)
    .set('Cookie', cookie)
    .buffer(true)
    .parse(binaryParser);
}

function binaryParser(
  res: unknown,
  callback?: (error: Error | null, body: Buffer) => void,
): void {
  if (
    callback === undefined ||
    typeof res !== 'object' ||
    res === null ||
    !('on' in res)
  ) {
    return;
  }
  const stream = res as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer | string) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  });
  stream.on('end', () => {
    callback(null, Buffer.concat(chunks));
  });
}

function bodyBuffer(body: unknown): Buffer {
  if (Buffer.isBuffer(body)) {
    return body;
  }
  throw new Error('Download body was not a buffer.');
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function login(
  app: INestApplication,
  username: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ identifier: username, password });
  expect(response.status).toBe(200);
  return sessionCookie(response.headers['set-cookie']);
}

function sessionCookie(setCookie: string | string[] | undefined): string {
  const headers = Array.isArray(setCookie)
    ? setCookie
    : setCookie === undefined
      ? []
      : [setCookie];
  const match = headers.find((value) =>
    value.startsWith(`${SESSION_COOKIE_NAME}=`),
  );
  if (match === undefined) {
    throw new Error('Login did not set a session cookie.');
  }
  const separator = match.indexOf(';');
  return separator === -1 ? match : match.slice(0, separator);
}
