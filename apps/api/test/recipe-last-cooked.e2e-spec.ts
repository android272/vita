import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { RecipeResponse } from '@vita/types';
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
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the recipe last-cooked database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the recipe last-cooked database tests.',
  );
}

const PASSWORD = 'recipe-last-cooked-password';

describe('recipe last cooked', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
  let homeId = '';
  let otherId = '';
  let cookId = '';
  let memberId = '';
  let neighborId = '';
  let cookCookie = '';
  let memberCookie = '';
  let neighborCookie = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Last cooked ${run} Home`);
    const other = await households.create(`Last cooked ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const cook = await users.create({
      username: `cooked-a-${run}`,
      displayName: 'Cook',
      role: 'MEMBER',
      passwordHash,
    });
    const member = await users.create({
      username: `cooked-b-${run}`,
      displayName: 'Member',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `cooked-n-${run}`,
      displayName: 'Neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    cookId = cook.id;
    memberId = member.id;
    neighborId = neighbor.id;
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
    cookCookie = await login(app, `cooked-a-${run}`, PASSWORD);
    memberCookie = await login(app, `cooked-b-${run}`, PASSWORD);
    neighborCookie = await login(app, `cooked-n-${run}`, PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.foodLogEntry.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.pantryItem.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.recipe.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.session.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.householdMember.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.household.deleteMany({
          where: { id: { in: householdIds } },
        });
      }
      const ids = [cookId, memberId, neighborId].filter((id) => id !== '');
      if (ids.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: ids } } });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('records a cook without pantry deduction or a Food Log entry', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, cookCookie, {
      title: `${run} stew`,
      servings: '2',
      ingredients: [{ quantity: '1', unit: 'cup', name: 'stock' }],
    });
    expect(created.lastCookedAt).toBeNull();
    const before = await prisma.recipe.findUniqueOrThrow({
      where: { id: created.id },
    });
    const pantryBefore = await prisma.pantryItem.count({
      where: { householdId: homeId },
    });
    const logsBefore = await prisma.foodLogEntry.count({
      where: { householdId: homeId },
    });

    const recorded = await request(server)
      .post(`/recipes/${created.id}/cooked`)
      .set('Cookie', cookCookie)
      .send({});
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(200);
    const body = recorded.body as RecipeResponse;
    expect(body.lastCookedAt).not.toBeNull();
    expect(body.title).toBe(created.title);
    expect(body.updatedAt).toBe(created.updatedAt);

    const stored = await prisma.recipe.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(stored.lastCookedAt).not.toBeNull();
    expect(stored.updatedAt.toISOString()).toBe(before.updatedAt.toISOString());
    expect(stored.updatedById).toBe(before.updatedById);
    expect(stored.title).toBe(before.title);
    expect(
      await prisma.pantryItem.count({ where: { householdId: homeId } }),
    ).toBe(pantryBefore);
    expect(
      await prisma.foodLogEntry.count({ where: { householdId: homeId } }),
    ).toBe(logsBefore);

    const audit = await prisma.auditEvent.findFirst({
      where: {
        resourceType: 'recipe',
        resourceId: created.id,
        actorUserId: cookId,
        action: 'UPDATED',
      },
      orderBy: { occurredAt: 'desc' },
    });
    expect(audit).not.toBeNull();
  });

  it('accepts a past cookedAt and leaves lastCookedAt unchanged after an edit', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, cookCookie, {
      title: `${run} soup`,
      servings: '4',
    });
    const past = '2026-12-20T18:30:00.000Z';
    const recorded = await request(server)
      .post(`/recipes/${created.id}/cooked`)
      .set('Cookie', memberCookie)
      .send({ cookedAt: past });
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(200);
    expect((recorded.body as RecipeResponse).lastCookedAt).toBe(past);

    const edited = await request(server)
      .patch(`/recipes/${created.id}`)
      .set('Cookie', cookCookie)
      .send({ title: `${run} soup revised` });
    expect(edited.status).toBe(200);
    expect((edited.body as RecipeResponse).lastCookedAt).toBe(past);
    expect((edited.body as RecipeResponse).title).toBe(`${run} soup revised`);

    const future = await request(server)
      .post(`/recipes/${created.id}/cooked`)
      .set('Cookie', cookCookie)
      .send({ cookedAt: '2999-01-01T00:00:00.000Z' });
    expect(future.status).toBe(400);
  });

  it('hides recording and the date when the caller cannot access the recipe', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, cookCookie, {
      title: `${run} private pie`,
      servings: '1',
    });
    const recorded = await request(server)
      .post(`/recipes/${created.id}/cooked`)
      .set('Cookie', cookCookie)
      .send({ cookedAt: '2026-12-21T12:00:00.000Z' });
    expect(recorded.status).toBe(200);

    const hide = await request(server)
      .post(`/recipes/${created.id}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });
    expect(hide.status).toBe(200);

    const memberGet = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', memberCookie);
    expect(memberGet.status).toBe(404);

    const memberRecord = await request(server)
      .post(`/recipes/${created.id}/cooked`)
      .set('Cookie', memberCookie)
      .send({});
    expect(memberRecord.status).toBe(404);

    const neighborGet = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', neighborCookie);
    expect(neighborGet.status).toBe(404);

    const neighborRecord = await request(server)
      .post(`/recipes/${created.id}/cooked`)
      .set('Cookie', neighborCookie)
      .send({});
    expect(neighborRecord.status).toBe(404);

    const anonymous = await request(server)
      .post(`/recipes/${created.id}/cooked`)
      .send({});
    expect(anonymous.status).toBe(401);

    const ownerGet = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', cookCookie);
    expect(ownerGet.status).toBe(200);
    expect((ownerGet.body as RecipeResponse).lastCookedAt).toBe(
      '2026-12-21T12:00:00.000Z',
    );
  });

  it('records a cook when POST /recipes/:id/cook is applied and not when previewed', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, cookCookie, {
      title: `${run} toast`,
      servings: '1',
      ingredients: [{ quantity: '1', unit: 'each', name: 'bread' }],
    });

    const preview = await request(server)
      .post(`/recipes/${created.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '1' });
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const afterPreview = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', cookCookie);
    expect((afterPreview.body as RecipeResponse).lastCookedAt).toBeNull();

    const applied = await request(server)
      .post(`/recipes/${created.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '1', mode: 'apply' });
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    const afterApply = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', cookCookie);
    expect((afterApply.body as RecipeResponse).lastCookedAt).not.toBeNull();
  });
});

async function createRecipe(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<RecipeResponse> {
  const response = await request(server)
    .post('/recipes')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as RecipeResponse;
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
