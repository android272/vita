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
import { IdentityService } from '../src/users/identity.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the identity database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the identity database tests.',
  );
}

const PASSWORD = 'correct-horse-battery';
const ACTIVATED = 'activated-horse-battery';
const run = crypto.randomUUID().slice(0, 8);

describe('identity credentials and attribution', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let identity: IdentityService;
  let homeId = '';
  let memberId = '';
  let cookId = '';
  let memberCookie = '';
  let cookCookie = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Identity ${run} Home`);
    homeId = home.id;

    const member = await users.create({
      username: `ident-a-${run}`,
      displayName: 'Identity member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `ident-b-${run}`,
      displayName: 'Identity cook',
      role: 'MEMBER',
      passwordHash,
    });
    memberId = member.id;
    cookId = cook.id;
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

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    identity = app.get(IdentityService);
    memberCookie = await login(app, `ident-a-${run}`, PASSWORD);
    cookCookie = await login(app, `ident-b-${run}`, PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      if (homeId !== '') {
        await prisma.foodLogEntry.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.shoppingItem.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.shoppingList.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.mealPlanEntry.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.mealSlot.deleteMany({ where: { householdId: homeId } });
        await prisma.pantryItem.deleteMany({ where: { householdId: homeId } });
        await prisma.pantryLocation.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.recipe.deleteMany({ where: { householdId: homeId } });
        await prisma.session.deleteMany({ where: { householdId: homeId } });
        await prisma.householdMember.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.household.deleteMany({ where: { id: homeId } });
      }
      const owned = await prisma.user.findMany({
        where: {
          OR: [
            { username: { startsWith: 'ident-' } },
            { displayName: { contains: run } },
          ],
        },
        select: { id: true },
      });
      const ids = owned.map((user) => user.id);
      if (ids.length > 0) {
        await prisma.managementModuleGrant.deleteMany({
          where: {
            relationship: {
              OR: [
                { managerUserId: { in: ids } },
                { subjectUserId: { in: ids } },
                { grantedById: { in: ids } },
              ],
            },
          },
        });
        await prisma.managementRelationship.deleteMany({
          where: {
            OR: [
              { managerUserId: { in: ids } },
              { subjectUserId: { in: ids } },
              { grantedById: { in: ids } },
            ],
          },
        });
        await prisma.session.deleteMany({ where: { userId: { in: ids } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('writes a password credential for a login user and keeps the same password working', async () => {
    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: memberId },
    });
    expect(stored.accountState).toBe('LOGIN_ENABLED');
    expect(stored.active).toBe(true);
    const credential = await prisma.authCredential.findUnique({
      where: { userId_type: { userId: memberId, type: 'PASSWORD' } },
    });
    expect(credential).not.toBeNull();
    expect(credential?.passwordHash).toBe(stored.passwordHash);

    const again = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: `ident-a-${run}`, password: PASSWORD });
    expect(again.status).toBe(200);
  });

  it('lets a user created with only the deprecated hash still sign in', async () => {
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const legacy = await prisma.user.create({
      data: {
        username: `ident-legacy-${run}`,
        displayName: 'Legacy login',
        role: 'MEMBER',
        passwordHash,
        active: true,
        accountState: 'LOGIN_ENABLED',
      },
    });
    await prisma.householdMember.create({
      data: { userId: legacy.id, householdId: homeId, role: 'MEMBER' },
    });

    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: `ident-legacy-${run}`, password: PASSWORD });
    expect(response.status).toBe(200);
  });

  it('creates a non-login identity, refuses login, then activates the same user id', async () => {
    const created = await identity.createIdentity({
      displayName: `Child ${run}`,
      householdId: homeId,
      provisioning: { managers: [memberId] },
    });
    expect(created.accountState).toBe('IDENTITY_ONLY');
    expect(created.passwordHash).toBeNull();
    expect(created.active).toBe(true);

    const blocked = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: `child-${run}`, password: PASSWORD });
    expect(blocked.status).toBe(401);

    const entry = await prisma.foodLogEntry.create({
      data: {
        householdId: homeId,
        userId: created.id,
        eatenAt: new Date('2026-12-20T12:00:00.000Z'),
        title: `${run} identity meal`,
        nutritionSnapshot: {
          status: 'missing',
          source: 'free-text',
          nutrients: [],
          issues: [],
        },
        createdById: memberId,
      },
    });

    const activated = await identity.activateLogin(created.id, {
      username: `ident-child-${run}`,
      password: ACTIVATED,
    });
    expect(activated.user.id).toBe(created.id);
    expect(activated.user.accountState).toBe('LOGIN_ENABLED');

    const kept = await prisma.foodLogEntry.findUniqueOrThrow({
      where: { id: entry.id },
    });
    expect(kept.userId).toBe(created.id);

    const signedIn = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: `ident-child-${run}`, password: ACTIVATED });
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.user.id).toBe(created.id);
  });

  it('records updatedById on kitchen mutations and createdById on a food log create', async () => {
    const server = app.getHttpServer();

    const recipe = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({
        title: `${run} attribution loaf`,
        servings: '2',
        ingredients: [{ quantity: '1', unit: 'cup', name: 'flour' }],
        steps: [{ text: 'Mix.' }],
      });
    expect(recipe.status).toBe(201);
    const recipeId = recipe.body.id as string;
    const recipeEdit = await request(server)
      .patch(`/recipes/${recipeId}`)
      .set('Cookie', cookCookie)
      .send({ title: `${run} attribution loaf revised` });
    expect(recipeEdit.status).toBe(200);
    const storedRecipe = await prisma.recipe.findUniqueOrThrow({
      where: { id: recipeId },
    });
    expect(storedRecipe.createdById).toBe(memberId);
    expect(storedRecipe.updatedById).toBe(cookId);

    const locations = await request(server)
      .get('/pantry/locations')
      .set('Cookie', memberCookie);
    expect(locations.status).toBe(200);
    const locationId = (locations.body as { locations: Array<{ id: string }> })
      .locations[0]?.id;
    expect(locationId).toBeDefined();
    const renamed = await request(server)
      .patch(`/pantry/locations/${locationId}`)
      .set('Cookie', cookCookie)
      .send({ name: `${run} pantry` });
    expect(renamed.status).toBe(200);
    const storedLocation = await prisma.pantryLocation.findUniqueOrThrow({
      where: { id: locationId },
    });
    expect(storedLocation.updatedById).toBe(cookId);

    const item = await request(server)
      .post('/pantry/items')
      .set('Cookie', memberCookie)
      .send({
        locationId,
        name: `${run} oats`,
        quantity: '2',
        unit: 'cup',
      });
    expect(item.status).toBe(201);
    const itemId = item.body.id as string;
    const itemEdit = await request(server)
      .patch(`/pantry/items/${itemId}`)
      .set('Cookie', cookCookie)
      .send({ quantity: '3' });
    expect(itemEdit.status).toBe(200);
    const storedItem = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: itemId },
    });
    expect(storedItem.updatedById).toBe(cookId);

    const slots = await request(server)
      .get('/meal-plan/slots')
      .set('Cookie', memberCookie);
    expect(slots.status).toBe(200);
    const slotId = (slots.body as { slots: Array<{ id: string }> }).slots[0]
      ?.id;
    expect(slotId).toBeDefined();
    const slotEdit = await request(server)
      .patch(`/meal-plan/slots/${slotId}`)
      .set('Cookie', cookCookie)
      .send({ name: `${run} breakfast` });
    expect(slotEdit.status).toBe(200);
    const storedSlot = await prisma.mealSlot.findUniqueOrThrow({
      where: { id: slotId },
    });
    expect(storedSlot.updatedById).toBe(cookId);

    const meal = await request(server)
      .post('/meal-plan/entries')
      .set('Cookie', memberCookie)
      .send({
        date: '2026-12-21',
        slotId,
        title: `${run} oats bowl`,
      });
    expect(meal.status).toBe(201);
    const mealId = meal.body.id as string;
    const mealEdit = await request(server)
      .patch(`/meal-plan/entries/${mealId}`)
      .set('Cookie', cookCookie)
      .send({ title: `${run} oats bowl revised` });
    expect(mealEdit.status).toBe(200);
    const storedMeal = await prisma.mealPlanEntry.findUniqueOrThrow({
      where: { id: mealId },
    });
    expect(storedMeal.updatedById).toBe(cookId);

    const list = await request(server)
      .post('/shopping/lists')
      .set('Cookie', memberCookie)
      .send({ name: `${run} list` });
    expect(list.status).toBe(201);
    const listId = list.body.id as string;
    const listEdit = await request(server)
      .patch(`/shopping/lists/${listId}`)
      .set('Cookie', cookCookie)
      .send({ name: `${run} list revised` });
    expect(listEdit.status).toBe(200);
    const storedList = await prisma.shoppingList.findUniqueOrThrow({
      where: { id: listId },
    });
    expect(storedList.updatedById).toBe(cookId);

    const shopItem = await request(server)
      .post(`/shopping/lists/${listId}/items`)
      .set('Cookie', memberCookie)
      .send({ name: `${run} milk` });
    expect(shopItem.status).toBe(201);
    const shopItemId = shopItem.body.id as string;
    const shopEdit = await request(server)
      .patch(`/shopping/items/${shopItemId}`)
      .set('Cookie', cookCookie)
      .send({ name: `${run} oat milk` });
    expect(shopEdit.status).toBe(200);
    const storedShop = await prisma.shoppingItem.findUniqueOrThrow({
      where: { id: shopItemId },
    });
    expect(storedShop.createdBy).toBe(memberId);
    expect(storedShop.updatedById).toBe(cookId);

    const log = await request(server)
      .post('/food-log')
      .set('Cookie', memberCookie)
      .send({
        eatenAt: '2026-12-21T12:00:00.000Z',
        title: `${run} logged oats`,
      });
    expect(log.status).toBe(201);
    const logId = log.body.id as string;
    const storedLog = await prisma.foodLogEntry.findUniqueOrThrow({
      where: { id: logId },
    });
    expect(storedLog.createdById).toBe(memberId);
    const logEdit = await request(server)
      .patch(`/food-log/${logId}`)
      .set('Cookie', memberCookie)
      .send({ title: `${run} logged oats revised` });
    expect(logEdit.status).toBe(200);
    const revisedLog = await prisma.foodLogEntry.findUniqueOrThrow({
      where: { id: logId },
    });
    expect(revisedLog.updatedById).toBe(memberId);
  });

  it('keeps deactivate aligned with the active flag', async () => {
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const created = await users.create({
      username: `ident-off-${run}`,
      displayName: 'Soon inactive',
      role: 'MEMBER',
      passwordHash: await hasher.hash(PASSWORD),
    });
    const deactivated = await users.deactivate(created.id);
    expect(deactivated.active).toBe(false);
    expect(deactivated.accountState).toBe('DEACTIVATED');
    const reactivated = await users.reactivate(created.id);
    expect(reactivated.active).toBe(true);
    expect(reactivated.accountState).toBe('LOGIN_ENABLED');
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
  const pair = match.split(';')[0];
  if (pair === undefined || pair === '') {
    throw new Error('Login did not set a session cookie.');
  }
  return pair;
}
