import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  ShoppingClearCheckedResponse,
  ShoppingItemListResponse,
  ShoppingItemResponse,
  ShoppingListCollectionResponse,
  ShoppingListResponse,
} from '@vita/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { ShoppingService } from '../src/modules/shopping/shopping.service.js';
import { shoppingNameKey } from '../src/modules/shopping/shopping.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the shopping database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the shopping database tests.',
  );
}

const PASSWORD = 'shopping-member-password';

describe('shopping', () => {
  let prisma: PrismaService;
  let app: INestApplication;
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
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Shopping ${run} Home`);
    const other = await households.create(`Shopping ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `shop-a-${run}`,
      displayName: 'Shopping member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `shop-b-${run}`,
      displayName: 'Shopping cook',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `shop-n-${run}`,
      displayName: 'Shopping neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `shop-o-${run}`,
      displayName: 'Shopping outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `shop-admin-${run}`,
      displayName: 'Shopping admin',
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
      where: { moduleId: 'shopping' },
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
        .patch('/modules/shopping')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
    }
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.shoppingItemVisibleUser.deleteMany({
          where: { item: { householdId: { in: householdIds } } },
        });
        await prisma.shoppingItem.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.shoppingList.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.shoppingStorePreference.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await deleteCatalogFoods(prisma, {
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
        where: { moduleId: 'shopping' },
        data: { enabled: true },
      });
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('lists shopping in GET /modules and keeps lists when the module is disabled', async () => {
    const server = app.getHttpServer();
    const listed = await request(server).get('/modules');
    expect(listed.status).toBe(200);
    const shopping = (
      listed.body as Array<{
        id: string;
        enabled: boolean;
        permissions: string[];
        routes?: Array<{ path: string }>;
      }>
    ).find((module) => module.id === 'shopping');
    expect(shopping).toMatchObject({
      enabled: true,
      permissions: ['shopping:read', 'shopping:write'],
    });
    expect(shopping?.routes?.map((route) => route.path)).toEqual([
      '/shopping',
      '/shopping/lists/:id',
    ]);

    const list = await createList(server, memberCookie, `${run} Keep`);
    const disable = await request(server)
      .patch('/modules/shopping')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disable.status).toBe(200);
    try {
      const closed = await request(server)
        .get('/shopping/lists')
        .set('Cookie', memberCookie);
      expect(closed.status).toBe(404);
      expect(closed.body.message).toBe('Module shopping is disabled.');
      const stored = await prisma.shoppingList.findUniqueOrThrow({
        where: { id: list.id },
      });
      expect(stored.deletedAt).toBeNull();
    } finally {
      const enable = await request(server)
        .patch('/modules/shopping')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(enable.status).toBe(200);
    }
  });

  it('creates, renames, and deletes multiple lists', async () => {
    const server = app.getHttpServer();
    const grocery = await createList(server, memberCookie, 'Grocery Store');
    const costco = await createList(server, cookCookie, 'Costco');
    const listed = await listLists(server, memberCookie);
    expect(listed.lists.map((list) => list.name)).toEqual(
      expect.arrayContaining(['Grocery Store', 'Costco']),
    );

    const renamed = await request(server)
      .patch(`/shopping/lists/${grocery.id}`)
      .set('Cookie', cookCookie)
      .send({ name: 'Neighborhood Market' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: 'Neighborhood Market' });

    const removed = await request(server)
      .delete(`/shopping/lists/${costco.id}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(204);
    const after = await listLists(server, memberCookie);
    expect(after.lists.map((list) => list.id)).not.toContain(costco.id);
  });

  it('adds, updates, checks, unchecks, and deletes items', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} CRUD`);
    const created = await addItem(server, memberCookie, list.id, {
      name: 'Milk',
      quantity: '1',
      unit: 'gallon',
    });
    expect(created).toMatchObject({
      name: 'Milk',
      source: 'MANUAL',
      sourceModule: 'shopping',
      visibility: 'HOUSEHOLD',
      store: null,
      category: null,
      checked: false,
      createdBy: memberId,
    });

    const updated = await request(server)
      .patch(`/shopping/items/${created.id}`)
      .set('Cookie', cookCookie)
      .send({ quantity: '2', category: 'dairy' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ quantity: '2', category: 'dairy' });

    const checked = await request(server)
      .post(`/shopping/items/${created.id}/check`)
      .set('Cookie', cookCookie);
    expect(checked.status).toBe(200);
    expect(checked.body.checked).toBe(true);
    expect(checked.body.checkedBy).toBe(cookId);
    expect(typeof checked.body.checkedAt).toBe('string');

    const unchecked = await request(server)
      .post(`/shopping/items/${created.id}/uncheck`)
      .set('Cookie', memberCookie);
    expect(unchecked.status).toBe(200);
    expect(unchecked.body).toMatchObject({
      checked: false,
      checkedBy: null,
      checkedAt: null,
    });

    const removed = await request(server)
      .delete(`/shopping/items/${created.id}`)
      .set('Cookie', cookCookie);
    expect(removed.status).toBe(204);
    const missing = await request(server)
      .get(`/shopping/items/${created.id}`)
      .set('Cookie', memberCookie);
    expect(missing.status).toBe(404);
  });

  it('lets another module add items through ShoppingService', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} Service`);
    const shopping = app.get(ShoppingService);
    const added = await shopping.addItem(homeId, memberId, {
      listId: list.id,
      foodId: null,
      name: 'Pasta',
      nameKey: shoppingNameKey('Pasta'),
      quantity: '1',
      unit: 'lb',
      source: 'MEAL_PLAN',
      sourceModule: 'meal-planning',
      store: null,
      category: null,
      visibility: 'HOUSEHOLD',
      visibleUserIds: [],
    });
    expect(added.source).toBe('MEAL_PLAN');
    expect(added.sourceModule).toBe('meal-planning');
    const listed = await listItems(server, memberCookie, list.id);
    expect(listed.items.map((item) => item.id)).toContain(added.id);
  });

  it('learns store preferences and lets an item store beat a category store', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} Stores`);
    const food = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `${run} olive oil` });
    expect(food.status).toBe(201);
    const foodId = (food.body as { id: string }).id;

    await addItem(server, memberCookie, list.id, {
      name: 'Olive Oil',
      foodId,
      category: 'oil',
      store: 'Costco',
    });
    await addItem(server, memberCookie, list.id, {
      name: 'Canola Oil',
      category: 'oil',
      store: 'Market',
    });

    const learnedFood = await addItem(server, memberCookie, list.id, {
      name: 'Olive Oil',
      foodId,
      category: 'oil',
    });
    expect(learnedFood.store).toBe('Costco');

    const learnedName = await addItem(server, memberCookie, list.id, {
      name: '  olive   oil ',
    });
    expect(learnedName.store).toBe('Costco');

    const learnedCategory = await addItem(server, memberCookie, list.id, {
      name: 'Sesame Oil',
      category: 'oil',
    });
    expect(learnedCategory.store).toBe('Market');
  });

  it('groups items by store and filters to one store', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} Group`);
    await addItem(server, memberCookie, list.id, {
      name: 'Soap',
      store: 'Costco',
    });
    await addItem(server, memberCookie, list.id, {
      name: 'Bread',
      store: 'Grocery Store',
    });
    await addItem(server, memberCookie, list.id, { name: 'Salt' });

    const grouped = await listItems(server, memberCookie, list.id, {
      groupBy: 'store',
    });
    expect(grouped.groups?.map((group) => group.key)).toEqual([
      'Costco',
      'Grocery Store',
      null,
    ]);

    const filtered = await listItems(server, memberCookie, list.id, {
      store: 'Costco',
    });
    expect(filtered.items.map((item) => item.name)).toEqual(['Soap']);
  });

  it('enforces HOUSEHOLD, PRIVATE, and SELECTED_USERS on every read and write', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} Visibility`);
    const household = await addItem(server, memberCookie, list.id, {
      name: 'Shared eggs',
    });
    const privateItem = await addItem(server, memberCookie, list.id, {
      name: 'Private chocolate',
      visibility: 'PRIVATE',
    });
    const selected = await addItem(server, memberCookie, list.id, {
      name: 'Selected tea',
      visibility: 'SELECTED_USERS',
      visibleUserIds: [cookId],
    });

    const cookListed = await listItems(server, cookCookie, list.id);
    expect(cookListed.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([household.id, selected.id]),
    );
    expect(cookListed.items.map((item) => item.id)).not.toContain(
      privateItem.id,
    );

    const hiddenGet = await request(server)
      .get(`/shopping/items/${privateItem.id}`)
      .set('Cookie', cookCookie);
    expect(hiddenGet.status).toBe(404);

    const hiddenPatch = await request(server)
      .patch(`/shopping/items/${privateItem.id}`)
      .set('Cookie', cookCookie)
      .send({ name: 'Stolen chocolate' });
    expect(hiddenPatch.status).toBe(404);

    const hiddenCheck = await request(server)
      .post(`/shopping/items/${privateItem.id}/check`)
      .set('Cookie', cookCookie);
    expect(hiddenCheck.status).toBe(404);

    const hiddenDelete = await request(server)
      .delete(`/shopping/items/${privateItem.id}`)
      .set('Cookie', cookCookie);
    expect(hiddenDelete.status).toBe(404);

    const cookSeesSelected = await request(server)
      .get(`/shopping/items/${selected.id}`)
      .set('Cookie', cookCookie);
    expect(cookSeesSelected.status).toBe(200);

    const outsiderSelected = await request(server)
      .post(`/shopping/lists/${list.id}/items`)
      .set('Cookie', memberCookie)
      .send({
        name: 'Bad share',
        visibility: 'SELECTED_USERS',
        visibleUserIds: [neighborId],
      });
    expect(outsiderSelected.status).toBe(400);
    expect(outsiderSelected.body.message).toBe(
      'SELECTED_USERS only accepts members of the same household.',
    );

    await request(server)
      .post(`/shopping/items/${household.id}/check`)
      .set('Cookie', memberCookie);
    await request(server)
      .post(`/shopping/items/${privateItem.id}/check`)
      .set('Cookie', memberCookie);

    const cleared = await request(server)
      .post(`/shopping/lists/${list.id}/clear-checked`)
      .set('Cookie', cookCookie);
    expect(cleared.status).toBe(200);
    expect((cleared.body as ShoppingClearCheckedResponse).clearedIds).toEqual([
      household.id,
    ]);

    const stillPrivate = await request(server)
      .get(`/shopping/items/${privateItem.id}`)
      .set('Cookie', memberCookie);
    expect(stillPrivate.status).toBe(200);
    expect(stillPrivate.body.checked).toBe(true);
  });

  it('hides another household and rejects a client household id', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} Home list`);
    const item = await addItem(server, memberCookie, list.id, {
      name: 'Home only',
    });

    const neighborLists = await request(server)
      .get('/shopping/lists')
      .set('Cookie', neighborCookie);
    expect(neighborLists.status).toBe(200);
    expect(
      (neighborLists.body as ShoppingListCollectionResponse).lists.map(
        (entry) => entry.id,
      ),
    ).not.toContain(list.id);

    const neighborItem = await request(server)
      .get(`/shopping/items/${item.id}`)
      .set('Cookie', neighborCookie);
    expect(neighborItem.status).toBe(404);

    const claimed = await request(server)
      .get('/shopping/lists')
      .query({ householdId: otherId })
      .set('Cookie', memberCookie);
    expect(claimed.status).toBe(403);

    const anonymous = await request(server).get('/shopping/lists');
    expect(anonymous.status).toBe(401);

    const outsider = await request(server)
      .get('/shopping/lists')
      .set('Cookie', outsiderCookie);
    expect(outsider.status).toBe(403);
  });
});

async function createList(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  name: string,
): Promise<ShoppingListResponse> {
  const response = await request(server)
    .post('/shopping/lists')
    .set('Cookie', cookie)
    .send({ name });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as ShoppingListResponse;
}

async function listLists(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
): Promise<ShoppingListCollectionResponse> {
  const response = await request(server)
    .get('/shopping/lists')
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as ShoppingListCollectionResponse;
}

async function addItem(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  listId: string,
  body: Record<string, unknown>,
): Promise<ShoppingItemResponse> {
  const response = await request(server)
    .post(`/shopping/lists/${listId}/items`)
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as ShoppingItemResponse;
}

async function listItems(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  listId: string,
  query: Record<string, string> = {},
): Promise<ShoppingItemListResponse> {
  const response = await request(server)
    .get(`/shopping/lists/${listId}/items`)
    .query(query)
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as ShoppingItemListResponse;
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
