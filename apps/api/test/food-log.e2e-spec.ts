import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  FoodLogEntryResponse,
  FoodLogListResponse,
  FoodLogTotalsResponse,
} from '@vita/types';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the food log database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the food log database tests.',
  );
}

const PASSWORD = 'food-log-member-password';

describe('food log', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let uploadsDir = '';
  const run = crypto.randomUUID().slice(0, 8);
  let homeId = '';
  let otherId = '';
  let memberId = '';
  let cookId = '';
  let neighborId = '';
  let outsiderId = '';
  let adminId = '';
  let memberCookie = '';
  let cookCookie = '';
  let neighborCookie = '';
  let outsiderCookie = '';
  let adminCookie = '';

  beforeAll(async () => {
    uploadsDir = mkdtempSync(join(tmpdir(), 'vita-food-log-'));
    process.env.UPLOADS_DIR = uploadsDir;

    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Food log ${run} Home`);
    const other = await households.create(`Food log ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `flog-a-${run}`,
      displayName: 'Food log member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `flog-b-${run}`,
      displayName: 'Food log cook',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `flog-n-${run}`,
      displayName: 'Food log neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `flog-o-${run}`,
      displayName: 'Food log outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `flog-admin-${run}`,
      displayName: 'Food log admin',
      role: 'ADMIN',
      passwordHash,
    });
    memberId = member.id;
    cookId = cook.id;
    neighborId = neighbor.id;
    outsiderId = outsider.id;
    adminId = admin.id;
    await households.addMember({
      userId: member.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: cook.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: admin.id,
      householdId: home.id,
      role: 'ADMIN',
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
    await prisma.instanceModule.updateMany({
      where: { moduleId: 'food-log' },
      data: { enabled: true },
    });
    memberCookie = await login(app, member.username ?? '', PASSWORD);
    cookCookie = await login(app, cook.username ?? '', PASSWORD);
    neighborCookie = await login(app, neighbor.username ?? '', PASSWORD);
    outsiderCookie = await login(app, outsider.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (app !== undefined && adminCookie !== '') {
      await request(app.getHttpServer())
        .patch('/modules/food-log')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
    }
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.foodLogEntry.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.recipe.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await deleteCatalogFoods(prisma, {
          where: { householdId: { in: householdIds } },
        });
        await prisma.fileAsset.deleteMany({
          where: { householdId: { in: householdIds } },
        });
      }
      const userIds = [
        memberId,
        cookId,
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
        where: { moduleId: 'food-log' },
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

  it('lists food log in GET /modules and keeps routes off while disabled', async () => {
    const server = app.getHttpServer();
    const listed = await request(server).get('/modules');
    expect(listed.status).toBe(200);
    const module = (
      listed.body as Array<{
        id: string;
        enabled: boolean;
        permissions: string[];
        routes?: Array<{ path: string }>;
      }>
    ).find((item) => item.id === 'food-log');
    expect(module).toMatchObject({
      enabled: true,
      permissions: ['food_log:read', 'food_log:write'],
    });
    expect(module?.routes?.map((route) => route.path)).toEqual([
      '/food-log',
      '/food-log/:id',
    ]);

    const created = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-20T12:00:00.000Z',
      title: `${run} kept while disabled`,
    });
    const disable = await request(server)
      .patch('/modules/food-log')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disable.status).toBe(200);
    try {
      const closed = await request(server)
        .get('/food-log')
        .set('Cookie', memberCookie);
      expect(closed.status).toBe(404);
      expect(closed.body.message).toBe('Module food-log is disabled.');
      const stored = await prisma.foodLogEntry.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(stored.deletedAt).toBeNull();
      expect(stored.title).toBe(`${run} kept while disabled`);
    } finally {
      const enable = await request(server)
        .patch('/modules/food-log')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(enable.status).toBe(200);
    }
    const open = await request(server)
      .get('/food-log')
      .set('Cookie', memberCookie);
    expect(open.status).toBe(200);
    expect(
      (open.body as FoodLogListResponse).entries.map((entry) => entry.id),
    ).toContain(created.id);
  });

  it('creates recipe, food, and free-text entries and attaches a photo', async () => {
    const server = app.getHttpServer();
    const flour = await createEnergyFood(
      server,
      memberCookie,
      `${run} flour`,
      `E${run.toUpperCase()}`,
    );
    const recipe = await createRecipe(server, memberCookie, {
      title: `${run} loaf`,
      servings: '4',
      ingredients: [
        { quantity: '200', unit: 'g', name: 'flour', foodId: flour },
      ],
    });
    const loggedRecipe = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-21T08:00:00.000Z',
      recipeId: recipe.id,
      servings: '2',
    });
    expect(loggedRecipe).toMatchObject({
      householdId: homeId,
      userId: memberId,
      recipeId: recipe.id,
      title: `${run} loaf`,
      servings: '2',
      nutrition: { status: 'complete', source: 'recipe' },
    });
    expect(loggedRecipe.nutrition.nutrients[0]?.amount).toBe(100);

    const loggedFood = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-21T12:00:00.000Z',
      foodId: flour,
      quantity: '50',
      unit: 'g',
    });
    expect(loggedFood).toMatchObject({
      foodId: flour,
      title: `${run} flour`,
      quantity: '50',
      unit: 'g',
      nutrition: { status: 'complete', source: 'food' },
    });
    expect(loggedFood.nutrition.nutrients[0]?.amount).toBe(50);

    const freeText = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-21T18:00:00.000Z',
      title: `${run} leftovers`,
      note: 'From last night',
    });
    expect(freeText).toMatchObject({
      recipeId: null,
      foodId: null,
      title: `${run} leftovers`,
      note: 'From last night',
      nutrition: { status: 'missing', source: 'free-text' },
    });

    const png = await samplePng();
    const attached = await request(server)
      .post(`/food-log/${freeText.id}/photo`)
      .set('Cookie', memberCookie)
      .attach('file', png, { filename: 'meal.png', contentType: 'image/png' });
    expect(attached.status, JSON.stringify(attached.body)).toBe(200);
    const withPhoto = attached.body as FoodLogEntryResponse;
    expect(withPhoto.photo).toMatchObject({
      mimeType: 'image/png',
      status: 'READY',
      hasThumbnail: true,
    });
    const photoId = withPhoto.photo?.id;
    if (photoId === undefined) {
      throw new Error('Food log photo id was not returned.');
    }
    const stored = await prisma.foodLogEntry.findUniqueOrThrow({
      where: { id: freeText.id },
    });
    expect(stored.photoAssetId).toBe(photoId);
    const asset = await prisma.fileAsset.findUniqueOrThrow({
      where: { id: photoId },
    });
    expect(asset.userId).toBe(memberId);

    const ownerDownload = await request(server)
      .get(`/files/${photoId}/content`)
      .set('Cookie', memberCookie);
    expect(ownerDownload.status).toBe(200);

    const cookDownload = await request(server)
      .get(`/files/${photoId}/content`)
      .set('Cookie', cookCookie);
    expect(cookDownload.status).toBe(404);

    const cookEntry = await request(server)
      .get(`/food-log/${freeText.id}`)
      .set('Cookie', cookCookie);
    expect(cookEntry.status).toBe(404);
  });

  it('corrects an existing household-readable food log photo so other members cannot read it', async () => {
    const server = app.getHttpServer();
    const entry = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-21T20:00:00.000Z',
      title: `${run} migrated photo`,
    });
    const png = await samplePng();
    const uploaded = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .field('personal', 'false')
      .attach('file', png, {
        filename: 'legacy.png',
        contentType: 'image/png',
      });
    expect(uploaded.status, JSON.stringify(uploaded.body)).toBe(201);
    const photoId = uploaded.body.id as string;
    await prisma.foodLogEntry.update({
      where: { id: entry.id },
      data: { photoAssetId: photoId },
    });
    const householdReadable = await request(server)
      .get(`/files/${photoId}/content`)
      .set('Cookie', cookCookie);
    expect(householdReadable.status).toBe(200);

    await prisma.$executeRaw`
      UPDATE "FileAsset" AS asset
      SET "userId" = entry."userId"
      FROM "FoodLogEntry" AS entry
      WHERE entry."photoAssetId" = asset.id
        AND asset."deletedAt" IS NULL
        AND (asset."userId" IS DISTINCT FROM entry."userId")
    `;

    const corrected = await prisma.fileAsset.findUniqueOrThrow({
      where: { id: photoId },
    });
    expect(corrected.userId).toBe(memberId);
    const cookDenied = await request(server)
      .get(`/files/${photoId}/content`)
      .set('Cookie', cookCookie);
    expect(cookDenied.status).toBe(404);
    const ownerAllowed = await request(server)
      .get(`/files/${photoId}/content`)
      .set('Cookie', memberCookie);
    expect(ownerAllowed.status).toBe(200);
  });

  it('lists by user and date range', async () => {
    const server = app.getHttpServer();
    const mine = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-22T09:00:00.000Z',
      title: `${run} member breakfast`,
    });
    const theirs = await addEntry(server, cookCookie, {
      eatenAt: '2026-12-22T19:00:00.000Z',
      title: `${run} cook dinner`,
      userId: cookId,
    });
    const earlier = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-19T09:00:00.000Z',
      title: `${run} earlier`,
    });

    const byUser = await request(server)
      .get('/food-log')
      .query({ userId: cookId })
      .set('Cookie', memberCookie);
    expect(byUser.status).toBe(200);
    const cookEntries = (byUser.body as FoodLogListResponse).entries;
    expect(cookEntries.map((entry) => entry.id)).not.toContain(theirs.id);

    const cookList = await request(server)
      .get('/food-log')
      .query({ userId: cookId })
      .set('Cookie', cookCookie);
    expect(cookList.status).toBe(200);
    expect(
      (cookList.body as FoodLogListResponse).entries.map((entry) => entry.id),
    ).toContain(theirs.id);

    const ranged = await request(server)
      .get('/food-log')
      .query({ start: '2026-12-22', end: '2026-12-22' })
      .set('Cookie', memberCookie);
    expect(ranged.status).toBe(200);
    const ids = (ranged.body as FoodLogListResponse).entries.map(
      (entry) => entry.id,
    );
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);
    expect(ids).not.toContain(earlier.id);
  });

  it('computes daily totals and flags partial or missing nutrition', async () => {
    const server = app.getHttpServer();
    const flour = await createEnergyFood(
      server,
      memberCookie,
      `${run} oats flour`,
      `E${run.toUpperCase()}`,
    );
    const bare = await createBareFood(server, memberCookie, `${run} salt`);
    await addEntry(server, memberCookie, {
      eatenAt: '2026-12-23T08:00:00.000Z',
      foodId: flour,
      quantity: '100',
      unit: 'g',
    });
    const partialFood = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-23T12:00:00.000Z',
      foodId: bare,
      quantity: '5',
      unit: 'g',
    });
    const freeText = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-23T18:00:00.000Z',
      title: `${run} mystery snack`,
    });

    const totals = await request(server)
      .get('/food-log/totals')
      .query({ date: '2026-12-23' })
      .set('Cookie', memberCookie);
    expect(totals.status, JSON.stringify(totals.body)).toBe(200);
    const body = totals.body as FoodLogTotalsResponse;
    expect(body.date).toBe('2026-12-23');
    expect(body.userId).toBe(memberId);
    expect(body.status).toBe('partial');
    expect(body.nutrients[0]?.amount).toBe(100);
    expect(body.missingEntryIds).toEqual(
      expect.arrayContaining([partialFood.id, freeText.id]),
    );

    const cookTotals = await request(server)
      .get('/food-log/totals')
      .query({ date: '2026-12-23', userId: cookId })
      .set('Cookie', memberCookie);
    expect(cookTotals.status).toBe(404);

    const ownCookTotals = await request(server)
      .get('/food-log/totals')
      .query({ date: '2026-12-23', userId: cookId })
      .set('Cookie', cookCookie);
    expect(ownCookTotals.status).toBe(200);
    expect((ownCookTotals.body as FoodLogTotalsResponse).userId).toBe(cookId);
  });

  it('keeps a personal food log entry hidden from other household members', async () => {
    const server = app.getHttpServer();
    const created = await addEntry(server, memberCookie, {
      eatenAt: '2026-12-24T10:00:00.000Z',
      title: `${run} shared plate`,
    });

    const viewed = await request(server)
      .get(`/food-log/${created.id}`)
      .set('Cookie', cookCookie);
    expect(viewed.status).toBe(404);

    const edited = await request(server)
      .patch(`/food-log/${created.id}`)
      .set('Cookie', cookCookie)
      .send({ title: `${run} cook edited`, note: 'Phase 1 any member' });
    expect(edited.status).toBe(404);

    const ownerEdit = await request(server)
      .patch(`/food-log/${created.id}`)
      .set('Cookie', memberCookie)
      .send({ title: `${run} owner edited`, note: 'Personal owner' });
    expect(ownerEdit.status, JSON.stringify(ownerEdit.body)).toBe(200);
    expect(ownerEdit.body).toMatchObject({
      id: created.id,
      userId: memberId,
      title: `${run} owner edited`,
      note: 'Personal owner',
    });

    const hidden = await request(server)
      .get(`/food-log/${created.id}`)
      .set('Cookie', neighborCookie);
    expect(hidden.status).toBe(404);
    expect(hidden.body.message).toBe('Food log entry was not found.');
    const blockedPatch = await request(server)
      .patch(`/food-log/${created.id}`)
      .set('Cookie', neighborCookie)
      .send({ title: `${run} taken over` });
    expect(blockedPatch.status).toBe(404);
    const blockedDelete = await request(server)
      .delete(`/food-log/${created.id}`)
      .set('Cookie', neighborCookie);
    expect(blockedDelete.status).toBe(404);

    const blockedCookDelete = await request(server)
      .delete(`/food-log/${created.id}`)
      .set('Cookie', cookCookie);
    expect(blockedCookDelete.status).toBe(404);
    const removed = await request(server)
      .delete(`/food-log/${created.id}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(204);
    const gone = await request(server)
      .get(`/food-log/${created.id}`)
      .set('Cookie', memberCookie);
    expect(gone.status).toBe(404);
    const stored = await prisma.foodLogEntry.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(stored.deletedAt).toBeInstanceOf(Date);

    const outsider = await request(server)
      .get('/food-log')
      .set('Cookie', outsiderCookie);
    expect(outsider.status).toBe(403);
  });
});

async function addEntry(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<FoodLogEntryResponse> {
  const response = await request(server)
    .post('/food-log')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as FoodLogEntryResponse;
}

async function createEnergyFood(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  name: string,
  nutrientCode: string,
): Promise<string> {
  const response = await request(server)
    .post('/foods')
    .set('Cookie', cookie)
    .send({
      name,
      nutrients: [
        {
          code: nutrientCode,
          name: 'Energy',
          unit: 'kcal',
          amountPer100g: '100',
        },
      ],
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body as { id: string }).id;
}

async function createBareFood(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  name: string,
): Promise<string> {
  const response = await request(server)
    .post('/foods')
    .set('Cookie', cookie)
    .send({ name });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body as { id: string }).id;
}

async function createRecipe(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<{ id: string }> {
  const response = await request(server)
    .post('/recipes')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as { id: string };
}

async function samplePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 8,
      height: 6,
      channels: 3,
      background: { r: 20, g: 40, b: 60 },
    },
  })
    .png()
    .toBuffer();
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
