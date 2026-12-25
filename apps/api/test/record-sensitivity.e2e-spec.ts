import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the record sensitivity tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the record sensitivity tests.',
  );
}

const PASSWORD = 'record-sensitivity-password';
const run = crypto.randomUUID().slice(0, 8);
const SECRET_TITLE = `${run} saffron broth`;
const PRIVATE_TITLE = `${run} private cake`;

describe('record-level sensitivity and secondary surfaces', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let homeId = '';
  let cookId = '';
  let memberId = '';
  let cookCookie = '';
  let memberCookie = '';
  let recipeId = '';
  let privateRecipeId = '';
  let photoId = '';
  let uploadsDir = '';

  beforeAll(async () => {
    uploadsDir = mkdtempSync(join(tmpdir(), 'vita-record-sensitivity-'));
    process.env.UPLOADS_DIR = uploadsDir;
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Sensitivity ${run} Home`);
    homeId = home.id;

    const cook = await users.create({
      username: `sens-cook-${run}`,
      displayName: 'Cook',
      role: 'MEMBER',
      passwordHash,
    });
    const member = await users.create({
      username: `sens-member-${run}`,
      displayName: 'Member',
      role: 'MEMBER',
      passwordHash,
    });
    cookId = cook.id;
    memberId = member.id;
    await households.addMember({
      userId: cook.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: member.id,
      householdId: home.id,
      role: 'MEMBER',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    cookCookie = await login(app, `sens-cook-${run}`, PASSWORD);
    memberCookie = await login(app, `sens-member-${run}`, PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const ids = [cookId, memberId].filter((id) => id !== '');
      if (homeId !== '') {
        await prisma.recipe.deleteMany({ where: { householdId: homeId } });
        await prisma.foodLogEntry.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.fileAsset.deleteMany({ where: { householdId: homeId } });
        await prisma.recordPrivacyController.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.session.deleteMany({ where: { householdId: homeId } });
        await prisma.householdMember.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.household.deleteMany({ where: { id: homeId } });
      }
      if (ids.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: ids } } });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
    if (uploadsDir !== '') {
      rmSync(uploadsDir, { recursive: true, force: true });
    }
  });

  it('lets a user raise a recipe from Standard to Sensitive and audits the read', async () => {
    const created = await request(app.getHttpServer())
      .post('/recipes')
      .set('Cookie', cookCookie)
      .send({
        title: SECRET_TITLE,
        servings: '2',
        ingredients: [{ quantity: '1', unit: 'each', name: 'saffron' }],
        steps: [],
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    recipeId = created.body.id as string;
    const stored = await prisma.recipe.findUniqueOrThrow({
      where: { id: recipeId },
    });
    expect(stored.sensitivity).toBe('STANDARD');

    const raised = await request(app.getHttpServer())
      .post(`/recipes/${recipeId}/sensitivity`)
      .set('Cookie', cookCookie)
      .send({ sensitivity: 'SENSITIVE' });
    expect(raised.status, JSON.stringify(raised.body)).toBe(200);

    const third = await request(app.getHttpServer())
      .post(`/recipes/${recipeId}/sensitivity`)
      .set('Cookie', cookCookie)
      .send({ sensitivity: 'CONFIDENTIAL' });
    expect(third.status).toBe(400);

    const read = await request(app.getHttpServer())
      .get(`/recipes/${recipeId}`)
      .set('Cookie', cookCookie);
    expect(read.status).toBe(200);
    const audits = await prisma.auditEvent.findMany({
      where: {
        actorUserId: cookId,
        resourceId: recipeId,
        action: 'SENSITIVE_READ',
      },
    });
    expect(audits.length).toBeGreaterThan(0);
    expect(JSON.stringify(audits)).not.toContain(SECRET_TITLE);
  });

  it('hides a private recipe from search, widgets, export, and file download', async () => {
    const created = await request(app.getHttpServer())
      .post('/recipes')
      .set('Cookie', cookCookie)
      .send({
        title: PRIVATE_TITLE,
        servings: '4',
        ingredients: [{ quantity: '1', unit: 'each', name: 'flour' }],
        steps: [],
      });
    expect(created.status).toBe(201);
    privateRecipeId = created.body.id as string;
    const hidden = await request(app.getHttpServer())
      .post(`/recipes/${privateRecipeId}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });
    expect(hidden.status).toBe(200);

    const photo = await request(app.getHttpServer())
      .post(`/recipes/${privateRecipeId}/photo`)
      .set('Cookie', cookCookie)
      .attach('file', Buffer.from(PNG_1X1), {
        filename: 'cake.png',
        contentType: 'image/png',
      });
    expect(photo.status, JSON.stringify(photo.body)).toBe(200);
    photoId = photo.body.photo.id as string;

    const search = await request(app.getHttpServer())
      .get('/search')
      .query({ q: PRIVATE_TITLE })
      .set('Cookie', memberCookie);
    expect(search.status).toBe(200);
    expect(
      (search.body.hits as Array<{ title: string }>).map((hit) => hit.title),
    ).not.toContain(PRIVATE_TITLE);

    const widget = await request(app.getHttpServer())
      .post('/widgets/recipes.recent/data')
      .set('Cookie', memberCookie)
      .send({});
    expect(widget.status).toBe(201);
    expect(
      (widget.body.rows as Array<{ title: string }>).map((row) => row.title),
    ).not.toContain(PRIVATE_TITLE);

    const exported = await request(app.getHttpServer())
      .get(`/exports/recipes/recipe/${privateRecipeId}`)
      .set('Cookie', memberCookie);
    expect(exported.status).toBe(404);

    const download = await request(app.getHttpServer())
      .get(`/files/${photoId}/content`)
      .set('Cookie', memberCookie);
    expect(download.status).toBe(404);

    const ownerSearch = await request(app.getHttpServer())
      .get('/search')
      .query({ q: PRIVATE_TITLE })
      .set('Cookie', cookCookie);
    expect(ownerSearch.status).toBe(200);
    expect(
      (ownerSearch.body.hits as Array<{ title: string }>).map(
        (hit) => hit.title,
      ),
    ).toContain(PRIVATE_TITLE);
  });

  it('does not put a Sensitive shopping item name on the purchase event or pantry restock', async () => {
    const list = await request(app.getHttpServer())
      .post('/shopping/lists')
      .set('Cookie', cookCookie)
      .send({ name: `${run} list` });
    expect(list.status).toBe(201);
    const item = await request(app.getHttpServer())
      .post(`/shopping/lists/${list.body.id as string}/items`)
      .set('Cookie', cookCookie)
      .send({ name: `${run} sensitive tea` });
    expect(item.status, JSON.stringify(item.body)).toBe(201);
    await prisma.shoppingItem.update({
      where: { id: item.body.id as string },
      data: { sensitivity: 'SENSITIVE' },
    });
    const checked = await request(app.getHttpServer())
      .post(`/shopping/items/${item.body.id as string}/check`)
      .set('Cookie', cookCookie)
      .send({});
    expect(checked.status, JSON.stringify(checked.body)).toBe(200);
    const pantry = await prisma.pantryItem.findMany({
      where: { householdId: homeId, name: `${run} sensitive tea` },
    });
    expect(pantry).toEqual([]);
  });

  it('keeps GET /household/members to roster fields', async () => {
    const members = await request(app.getHttpServer())
      .get('/household/members')
      .set('Cookie', memberCookie);
    expect(members.status).toBe(200);
    const body = JSON.stringify(members.body);
    expect(body).not.toContain('@');
    expect(body).not.toContain(PRIVATE_TITLE);
    expect(body).not.toContain(SECRET_TITLE);
    expect(body).not.toContain('password');
    for (const member of members.body.members as Array<
      Record<string, unknown>
    >) {
      expect(Object.keys(member).sort()).toEqual(['displayName', 'id', 'role']);
    }
  });
});

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function login(
  app: INestApplication,
  username: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ identifier: username, password });
  expect(response.status).toBe(200);
  const cookie = response.headers['set-cookie'];
  const header = Array.isArray(cookie) ? cookie[0] : cookie;
  if (header === undefined) {
    throw new Error('Login did not set a session cookie.');
  }
  expect(header).toContain(SESSION_COOKIE_NAME);
  return header;
}
