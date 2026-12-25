import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { AccessGrantService } from '../src/authorization/access-grant.service.js';
import { FOOD_LOG_EXISTING_ACCESS_POLICY } from '../src/authorization/food-log-migration.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the kitchen ownership tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the kitchen ownership tests.',
  );
}

const PASSWORD = 'kitchen-ownership-password';
const run = crypto.randomUUID().slice(0, 8);

describe('kitchen ownership and privacy', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let grants: AccessGrantService;
  let homeId = '';
  let cookId = '';
  let memberId = '';
  let adminId = '';
  let cookCookie = '';
  let memberCookie = '';
  let adminCookie = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Kitchen ${run} Home`);
    homeId = home.id;

    const cook = await users.create({
      username: `kit-cook-${run}`,
      displayName: 'Cook',
      role: 'MEMBER',
      passwordHash,
    });
    const member = await users.create({
      username: `kit-member-${run}`,
      displayName: 'Member',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `kit-admin-${run}`,
      displayName: 'Household admin',
      role: 'MEMBER',
      passwordHash,
    });
    cookId = cook.id;
    memberId = member.id;
    adminId = admin.id;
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
      userId: admin.id,
      householdId: home.id,
      role: 'ADMIN',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    grants = app.get(AccessGrantService);
    cookCookie = await login(app, `kit-cook-${run}`, PASSWORD);
    memberCookie = await login(app, `kit-member-${run}`, PASSWORD);
    adminCookie = await login(app, `kit-admin-${run}`, PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const ids = [cookId, memberId, adminId].filter((id) => id !== '');
      if (ids.length > 0) {
        await prisma.accessGrant.deleteMany({
          where: {
            OR: [
              { grantorUserId: { in: ids } },
              { granteeUserId: { in: ids } },
              { ownerUserId: { in: ids } },
            ],
          },
        });
        await prisma.recordPrivacyController.deleteMany({
          where: { householdId: homeId },
        });
      }
      if (homeId !== '') {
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
  });

  it('records household ownership and keeps creator attribution separate', async () => {
    const created = await request(app.getHttpServer())
      .post('/recipes')
      .set('Cookie', cookCookie)
      .send({
        title: `${run} stew`,
        servings: '2',
        ingredients: [{ quantity: '1', unit: 'each', name: 'onion' }],
        steps: [],
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const stored = await prisma.recipe.findUniqueOrThrow({
      where: { id: created.body.id as string },
    });
    expect(stored.ownershipScope).toBe('HOUSEHOLD');
    expect(stored.createdById).toBe(cookId);
    expect(stored.privacyControllerUserId).toBe(cookId);
    expect(stored.visibility).toBe('HOUSEHOLD');

    const listed = await request(app.getHttpServer())
      .get('/recipes')
      .set('Cookie', memberCookie);
    expect(listed.status).toBe(200);
    expect(
      (listed.body as { recipes: Array<{ id: string }> }).recipes.map(
        (recipe) => recipe.id,
      ),
    ).toContain(created.body.id);
  });

  it('lets only the privacy controller or a delegate change recipe visibility', async () => {
    const created = await request(app.getHttpServer())
      .post('/recipes')
      .set('Cookie', cookCookie)
      .send({
        title: `${run} private cake`,
        servings: '4',
        ingredients: [{ quantity: '1', unit: 'each', name: 'flour' }],
        steps: [],
      });
    expect(created.status).toBe(201);
    const recipeId = created.body.id as string;

    const memberHide = await request(app.getHttpServer())
      .post(`/recipes/${recipeId}/visibility`)
      .set('Cookie', memberCookie)
      .send({ visibility: 'PRIVATE' });
    expect(memberHide.status).toBe(403);

    const adminHide = await request(app.getHttpServer())
      .post(`/recipes/${recipeId}/visibility`)
      .set('Cookie', adminCookie)
      .send({ visibility: 'PRIVATE' });
    expect(adminHide.status).toBe(403);

    const hidden = await request(app.getHttpServer())
      .post(`/recipes/${recipeId}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);

    const memberRead = await request(app.getHttpServer())
      .get(`/recipes/${recipeId}`)
      .set('Cookie', memberCookie);
    expect(memberRead.status).toBe(404);

    const adminRead = await request(app.getHttpServer())
      .get(`/recipes/${recipeId}`)
      .set('Cookie', adminCookie);
    expect(adminRead.status).toBe(404);

    const ownerRead = await request(app.getHttpServer())
      .get(`/recipes/${recipeId}`)
      .set('Cookie', cookCookie);
    expect(ownerRead.status).toBe(200);
  });

  it('creates new food log entries as Personal and hides them without a share', async () => {
    const created = await request(app.getHttpServer())
      .post('/food-log')
      .set('Cookie', cookCookie)
      .send({
        eatenAt: '2026-12-25T12:00:00.000Z',
        title: `${run} personal plate`,
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const stored = await prisma.foodLogEntry.findUniqueOrThrow({
      where: { id: created.body.id as string },
    });
    expect(stored.ownershipScope).toBe('PERSONAL');
    expect(stored.userId).toBe(cookId);
    expect(stored.createdById).toBe(cookId);

    const hidden = await request(app.getHttpServer())
      .get(`/food-log/${created.body.id as string}`)
      .set('Cookie', memberCookie);
    expect(hidden.status).toBe(404);

    await grants.sharePersonal({
      actorUserId: cookId,
      ownerUserId: cookId,
      granteeUserId: memberId,
      moduleId: 'food-log',
      profileId: 'view-only',
      catalog: {
        permissions: ['food_log:read', 'food_log:write'],
        capabilities: [],
        accessProfiles: [],
      },
      householdId: homeId,
    });
    const shared = await request(app.getHttpServer())
      .get(`/food-log/${created.body.id as string}`)
      .set('Cookie', memberCookie);
    expect(shared.status).toBe(200);
  });

  it('records the existing Food Log migration policy as Personal', async () => {
    expect(FOOD_LOG_EXISTING_ACCESS_POLICY).toBe('PERSONAL');
    const migration = await prisma.foodLogAccessMigration.findFirst();
    expect(migration?.policy).toBe('PERSONAL');
  });

  it('does not leak a private recipe title through a shared food log snapshot', async () => {
    const recipe = await request(app.getHttpServer())
      .post('/recipes')
      .set('Cookie', cookCookie)
      .send({
        title: `${run} secret roast`,
        servings: '2',
        ingredients: [{ quantity: '1', unit: 'each', name: 'beef' }],
        steps: [],
      });
    expect(recipe.status).toBe(201);
    const logged = await request(app.getHttpServer())
      .post('/food-log')
      .set('Cookie', cookCookie)
      .send({
        eatenAt: '2026-12-25T18:00:00.000Z',
        recipeId: recipe.body.id,
        servings: '1',
      });
    expect(logged.status, JSON.stringify(logged.body)).toBe(201);
    expect(logged.body.title).toBe(`${run} secret roast`);

    await request(app.getHttpServer())
      .post(`/recipes/${recipe.body.id as string}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });

    await grants.sharePersonal({
      actorUserId: cookId,
      ownerUserId: cookId,
      granteeUserId: adminId,
      moduleId: 'food-log',
      profileId: 'view-only',
      catalog: {
        permissions: ['food_log:read', 'food_log:write'],
        capabilities: [],
        accessProfiles: [],
      },
      householdId: homeId,
    });

    const viewed = await request(app.getHttpServer())
      .get(`/food-log/${logged.body.id as string}`)
      .set('Cookie', adminCookie);
    expect(viewed.status).toBe(200);
    expect(viewed.body.title).toBe('Logged item');
    expect(viewed.body.recipeId).toBeNull();
    expect(JSON.stringify(viewed.body)).not.toContain(`${run} secret roast`);
  });

  it('does not generate household shopping items from a private meal or recipe', async () => {
    const recipe = await request(app.getHttpServer())
      .post('/recipes')
      .set('Cookie', cookCookie)
      .send({
        title: `${run} hidden chili`,
        servings: '2',
        ingredients: [{ quantity: '2', unit: 'each', name: `${run} beans` }],
        steps: [],
      });
    expect(recipe.status).toBe(201);
    await request(app.getHttpServer())
      .post(`/recipes/${recipe.body.id as string}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });

    const slots = await request(app.getHttpServer())
      .get('/meal-plan/slots')
      .set('Cookie', memberCookie);
    expect(slots.status).toBe(200);
    const slotId = (slots.body as { slots: Array<{ id: string }> }).slots[0]
      ?.id;
    expect(slotId).toBeDefined();

    const blockedPlan = await request(app.getHttpServer())
      .post('/meal-plan/entries')
      .set('Cookie', memberCookie)
      .send({
        date: '2026-12-26',
        slotId,
        recipeId: recipe.body.id,
        servings: '2',
      });
    expect(blockedPlan.status).toBe(400);

    const planned = await request(app.getHttpServer())
      .post('/meal-plan/entries')
      .set('Cookie', cookCookie)
      .send({
        date: '2026-12-26',
        slotId,
        recipeId: recipe.body.id,
        servings: '2',
      });
    expect(planned.status, JSON.stringify(planned.body)).toBe(201);
    await request(app.getHttpServer())
      .post(`/meal-plan/entries/${planned.body.id as string}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });

    const visiblePlan = await request(app.getHttpServer())
      .post('/meal-plan/entries')
      .set('Cookie', memberCookie)
      .send({
        date: '2026-12-26',
        slotId,
        title: `${run} member toast`,
        servings: '1',
      });
    expect(visiblePlan.status).toBe(201);
    await request(app.getHttpServer())
      .post(`/meal-plan/entries/${visiblePlan.body.id as string}/visibility`)
      .set('Cookie', memberCookie)
      .send({ visibility: 'PRIVATE' });

    const lists = await request(app.getHttpServer())
      .get('/shopping/lists')
      .set('Cookie', cookCookie);
    expect(lists.status).toBe(200);
    let listId = (lists.body as { lists?: Array<{ id: string }> }).lists?.[0]
      ?.id;
    if (listId === undefined) {
      const createdList = await request(app.getHttpServer())
        .post('/shopping/lists')
        .set('Cookie', cookCookie)
        .send({ name: `${run} shop` });
      expect(createdList.status).toBe(201);
      listId = createdList.body.id as string;
    }

    const generated = await request(app.getHttpServer())
      .post('/meal-plan/generate-shopping-list')
      .set('Cookie', memberCookie)
      .send({
        listId,
        start: '2026-12-26',
        end: '2026-12-26',
        subtractPantry: false,
      });
    expect(generated.status, JSON.stringify(generated.body)).toBe(200);
    expect(JSON.stringify(generated.body)).not.toContain(`${run} beans`);
    expect(JSON.stringify(generated.body)).not.toContain(`${run} hidden chili`);
  });

  it('keeps shopping PRIVATE visibility and requires the privacy controller to change it', async () => {
    const lists = await request(app.getHttpServer())
      .post('/shopping/lists')
      .set('Cookie', cookCookie)
      .send({ name: `${run} private list` });
    expect(lists.status).toBe(201);
    const item = await request(app.getHttpServer())
      .post(`/shopping/lists/${lists.body.id as string}/items`)
      .set('Cookie', cookCookie)
      .send({
        name: `${run} secret soap`,
        visibility: 'PRIVATE',
      });
    expect(item.status, JSON.stringify(item.body)).toBe(201);
    const stored = await prisma.shoppingItem.findUniqueOrThrow({
      where: { id: item.body.id as string },
    });
    expect(stored.ownershipScope).toBe('HOUSEHOLD');
    expect(stored.privacyControllerUserId).toBe(cookId);
    expect(stored.createdBy).toBe(cookId);

    const hidden = await request(app.getHttpServer())
      .get(`/shopping/items/${item.body.id as string}`)
      .set('Cookie', memberCookie);
    expect(hidden.status).toBe(404);

    const memberChange = await request(app.getHttpServer())
      .patch(`/shopping/items/${item.body.id as string}`)
      .set('Cookie', memberCookie)
      .send({ visibility: 'HOUSEHOLD' });
    expect(memberChange.status).toBe(404);
  });
});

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
