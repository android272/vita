import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  GenerateShoppingListFromMealPlanResponse,
  PantryLocationListResponse,
  ShoppingItemListResponse,
  ShoppingItemResponse,
  ShoppingListResponse,
} from '@vita/types';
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
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the shopping generation database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the shopping generation database tests.',
  );
}

const PASSWORD = 'shopping-generate-password';

describe('shopping generation from meal plan', () => {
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

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Generate ${run} Home`);
    const other = await households.create(`Generate ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `gen-a-${run}`,
      displayName: 'Generate member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `gen-b-${run}`,
      displayName: 'Generate cook',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `gen-n-${run}`,
      displayName: 'Generate neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `gen-o-${run}`,
      displayName: 'Generate outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `gen-admin-${run}`,
      displayName: 'Generate admin',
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
      where: {
        moduleId: {
          in: ['meal-planning', 'shopping', 'recipes', 'pantry'],
        },
      },
      data: { enabled: true },
    });
    memberCookie = await login(app, member.username ?? '', PASSWORD);
    cookCookie = await login(app, cook.username ?? '', PASSWORD);
    neighborCookie = await login(app, neighbor.username ?? '', PASSWORD);
    outsiderCookie = await login(app, outsider.username ?? '', PASSWORD);
  });

  afterAll(async () => {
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
        await prisma.pantryItem.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.pantryLocation.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.mealPlanEntry.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.mealSlot.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.recipeIngredient.deleteMany({
          where: { recipe: { householdId: { in: householdIds } } },
        });
        await prisma.recipeStep.deleteMany({
          where: { recipe: { householdId: { in: householdIds } } },
        });
        await prisma.recipe.deleteMany({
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
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('generates household meal-plan items and subtracts pantry stock', async () => {
    const server = app.getHttpServer();
    const milk = await createFood(server, memberCookie, {
      name: `${run} milk`,
      category: 'dairy',
    });
    const recipe = await createRecipe(server, memberCookie, {
      title: `${run} pancakes`,
      servings: 2,
      ingredients: [
        { quantity: '1', unit: 'cup', name: 'Milk', foodId: milk.id },
        { quantity: '8', unit: 'tbsp', name: 'Milk', foodId: milk.id },
        { quantity: '1', unit: 'cup', name: 'Flour' },
      ],
    });
    const slots = await listSlots(server, memberCookie);
    await addEntry(server, memberCookie, {
      date: '2026-07-01',
      slotId: slots.Dinner?.id,
      recipeId: recipe.id,
      servings: 4,
    });
    const locations = await listLocations(server, memberCookie);
    const pantry = locations.locations.find(
      (location) => location.name === 'Pantry',
    );
    if (pantry === undefined) {
      throw new Error('Default Pantry location was not seeded.');
    }
    await createPantryItem(server, memberCookie, {
      locationId: pantry.id,
      name: 'Flour',
      quantity: '1',
      unit: 'cup',
    });

    const withoutPantry = await createList(server, memberCookie, `${run} Full`);
    const generated = await generate(server, memberCookie, {
      listId: withoutPantry.id,
      start: '2026-07-01',
      end: '2026-07-01',
    });
    expect(generated.created).toBe(true);
    expect(generated.items).toHaveLength(2);
    expect(generated.items.every((item) => item.source === 'MEAL_PLAN')).toBe(
      true,
    );
    expect(
      generated.items.every((item) => item.sourceModule === 'meal-planning'),
    ).toBe(true);
    expect(
      generated.items.every((item) => item.visibility === 'HOUSEHOLD'),
    ).toBe(true);
    const milkLine = generated.items.find((item) => item.foodId === milk.id);
    const flourLine = generated.items.find((item) => item.name === 'Flour');
    expect(milkLine).toMatchObject({
      quantity: '3',
      unit: 'cup',
      category: 'dairy',
    });
    expect(flourLine).toMatchObject({ quantity: '2', unit: 'cup' });

    const withPantry = await createList(server, memberCookie, `${run} Pantry`);
    const subtracted = await generate(server, memberCookie, {
      listId: withPantry.id,
      start: '2026-07-01',
      end: '2026-07-01',
      subtractPantry: true,
    });
    expect(subtracted.created).toBe(true);
    const remainingFlour = subtracted.items.find(
      (item) => item.name === 'Flour',
    );
    expect(remainingFlour).toMatchObject({ quantity: '1', unit: 'cup' });
    expect(
      subtracted.items.find((item) => item.foodId === milk.id),
    ).toMatchObject({ quantity: '3', unit: 'cup' });
  });

  it('is idempotent for the same list and date range', async () => {
    const server = app.getHttpServer();
    const recipe = await createRecipe(server, memberCookie, {
      title: `${run} toast`,
      servings: 1,
      ingredients: [{ quantity: '2', unit: 'slice', name: 'Bread' }],
    });
    const slots = await listSlots(server, memberCookie);
    await addEntry(server, memberCookie, {
      date: '2026-07-02',
      slotId: slots.Breakfast?.id,
      recipeId: recipe.id,
    });
    const list = await createList(server, memberCookie, `${run} Repeat`);
    const first = await generate(server, memberCookie, {
      listId: list.id,
      start: '2026-07-02',
      end: '2026-07-02',
    });
    expect(first.created).toBe(true);
    expect(first.items).toHaveLength(1);
    const second = await generate(server, cookCookie, {
      listId: list.id,
      start: '2026-07-02',
      end: '2026-07-02',
    });
    expect(second.created).toBe(false);
    expect(second.items.map((item) => item.id)).toEqual(
      first.items.map((item) => item.id),
    );
    const listed = await listItems(server, memberCookie, list.id);
    expect(listed.items).toHaveLength(1);
  });

  it('applies the learned item store before the category store', async () => {
    const server = app.getHttpServer();
    const butter = await createFood(server, memberCookie, {
      name: `${run} butter`,
      category: 'dairy',
    });
    const seedList = await createList(server, memberCookie, `${run} Seed`);
    await addItem(server, memberCookie, seedList.id, {
      name: 'Butter',
      foodId: butter.id,
      category: 'dairy',
      store: 'Costco',
    });
    await addItem(server, memberCookie, seedList.id, {
      name: 'Yogurt',
      category: 'dairy',
      store: 'Market',
    });
    const recipe = await createRecipe(server, memberCookie, {
      title: `${run} butter toast`,
      servings: 1,
      ingredients: [
        { quantity: '1', unit: 'tbsp', name: 'Butter', foodId: butter.id },
        { quantity: '1', unit: 'tsp', name: 'Jam' },
      ],
    });
    const slots = await listSlots(server, memberCookie);
    await addEntry(server, memberCookie, {
      date: '2026-07-03',
      slotId: slots.Breakfast?.id,
      recipeId: recipe.id,
    });
    const list = await createList(server, memberCookie, `${run} Stores`);
    const generated = await generate(server, memberCookie, {
      listId: list.id,
      start: '2026-07-03',
      end: '2026-07-03',
    });
    const butterLine = generated.items.find(
      (item) => item.foodId === butter.id,
    );
    const jamLine = generated.items.find((item) => item.name === 'Jam');
    expect(butterLine?.store).toBe('Costco');
    expect(jamLine?.store).toBeNull();
  });

  it('does not reveal or modify hidden items during regeneration', async () => {
    const server = app.getHttpServer();
    const recipe = await createRecipe(server, memberCookie, {
      title: `${run} soup`,
      servings: 1,
      ingredients: [
        { quantity: '1', unit: 'cup', name: 'Stock' },
        { quantity: '1', unit: 'each', name: 'Carrot' },
      ],
    });
    const slots = await listSlots(server, memberCookie);
    await addEntry(server, memberCookie, {
      date: '2026-07-04',
      slotId: slots.Dinner?.id,
      recipeId: recipe.id,
    });
    const list = await createList(server, memberCookie, `${run} Hidden`);
    const generated = await generate(server, memberCookie, {
      listId: list.id,
      start: '2026-07-04',
      end: '2026-07-04',
    });
    const stock = generated.items.find((item) => item.name === 'Stock');
    const carrot = generated.items.find((item) => item.name === 'Carrot');
    if (stock === undefined || carrot === undefined) {
      throw new Error('Generated soup items were missing.');
    }
    const hidden = await request(server)
      .patch(`/shopping/items/${stock.id}`)
      .set('Cookie', memberCookie)
      .send({ visibility: 'PRIVATE', quantity: '9' });
    expect(hidden.status).toBe(200);

    const cookView = await generate(server, cookCookie, {
      listId: list.id,
      start: '2026-07-04',
      end: '2026-07-04',
    });
    expect(cookView.items.map((item) => item.id)).toEqual([carrot.id]);
    expect(cookView.items.map((item) => item.name)).not.toContain('Stock');
    const stored = await prisma.shoppingItem.findUniqueOrThrow({
      where: { id: stock.id },
    });
    expect(stored.visibility).toBe('PRIVATE');
    expect(stored.quantity?.toString()).toBe('9');
    expect(stored.deletedAt).toBeNull();

    const cookListed = await listItems(server, cookCookie, list.id);
    expect(cookListed.items.map((item) => item.id)).not.toContain(stock.id);
  });

  it('requires a session and stays inside the active household', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} Auth`);
    const anonymous = await request(server)
      .post('/meal-plan/generate-shopping-list')
      .send({
        listId: list.id,
        start: '2026-07-01',
        end: '2026-07-01',
      });
    expect(anonymous.status).toBe(401);

    const outsider = await request(server)
      .post('/meal-plan/generate-shopping-list')
      .set('Cookie', outsiderCookie)
      .send({
        listId: list.id,
        start: '2026-07-01',
        end: '2026-07-01',
      });
    expect(outsider.status).toBe(403);

    const neighbor = await request(server)
      .post('/meal-plan/generate-shopping-list')
      .set('Cookie', neighborCookie)
      .send({
        listId: list.id,
        start: '2026-07-01',
        end: '2026-07-01',
      });
    expect(neighbor.status).toBe(404);
  });
});

async function generate(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<GenerateShoppingListFromMealPlanResponse> {
  const response = await request(server)
    .post('/meal-plan/generate-shopping-list')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as GenerateShoppingListFromMealPlanResponse;
}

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
): Promise<ShoppingItemListResponse> {
  const response = await request(server)
    .get(`/shopping/lists/${listId}/items`)
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as ShoppingItemListResponse;
}

async function createFood(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<{ id: string }> {
  const response = await request(server)
    .post('/foods')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as { id: string };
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

async function addEntry(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<void> {
  const response = await request(server)
    .post('/meal-plan/entries')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
}

async function listSlots(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
): Promise<Record<string, { id: string } | undefined>> {
  const response = await request(server)
    .get('/meal-plan/slots')
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  const slots = (
    response.body as { slots: Array<{ id: string; name: string }> }
  ).slots;
  return Object.fromEntries(slots.map((slot) => [slot.name, slot]));
}

async function listLocations(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
): Promise<PantryLocationListResponse> {
  const response = await request(server)
    .get('/pantry/locations')
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as PantryLocationListResponse;
}

async function createPantryItem(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<void> {
  const response = await request(server)
    .post('/pantry/items')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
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
