import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  GenerateShoppingListFromMealPlanResponse,
  PantryItemResponse,
  PantryLocationListResponse,
  RecipeCookResponse,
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
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the sub-recipe shopping and pantry tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the sub-recipe shopping and pantry tests.',
  );
}

const PASSWORD = 'sub-recipe-use-password';

describe('sub-recipe shopping lists and pantry use', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
  let homeId = '';
  let memberId = '';
  let cookId = '';
  let adminId = '';
  let memberCookie = '';
  let cookCookie = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Sub-recipe use ${run} Home`);
    homeId = home.id;

    const member = await users.create({
      username: `use-a-${run}`,
      displayName: 'Use member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `use-b-${run}`,
      displayName: 'Use cook',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `use-admin-${run}`,
      displayName: 'Use admin',
      role: 'ADMIN',
      passwordHash,
    });
    memberId = member.id;
    cookId = cook.id;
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
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      if (homeId !== '') {
        await prisma.shoppingItemVisibleUser.deleteMany({
          where: { item: { householdId: homeId } },
        });
        await prisma.shoppingItem.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.shoppingList.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.pantryItem.deleteMany({ where: { householdId: homeId } });
        await prisma.mealPlanEntry.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.mealSlot.deleteMany({ where: { householdId: homeId } });
        await prisma.recipeIngredient.updateMany({
          where: { recipe: { householdId: homeId } },
          data: { subRecipeId: null },
        });
        await prisma.recipe.deleteMany({ where: { householdId: homeId } });
        await deleteCatalogFoods(prisma, { where: { householdId: homeId } });
        await prisma.pantryLocation.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.session.deleteMany({ where: { householdId: homeId } });
        await prisma.householdMember.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.household.deleteMany({ where: { id: homeId } });
      }
      const ids = [memberId, cookId, adminId].filter((id) => id !== '');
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

  it('expands scaled nested sub-recipes into a shopping list and combines matching ingredients', async () => {
    const server = app.getHttpServer();
    const flour = await createFood(server, memberCookie, `${run} flour`);
    const stock = await createRecipe(server, memberCookie, {
      title: `${run} stock`,
      servings: '2',
      ingredients: [
        { quantity: '2', unit: 'cup', name: 'Flour', foodId: flour },
      ],
    });
    const bisque = await createRecipe(server, memberCookie, {
      title: `${run} bisque`,
      servings: '4',
      ingredients: [
        {
          quantity: '1',
          unit: 'batch',
          subRecipeId: stock.id,
          name: 'Stock',
        },
        { quantity: '1', unit: 'cup', name: 'Flour', foodId: flour },
      ],
    });
    const dinner = await createRecipe(server, memberCookie, {
      title: `${run} dinner`,
      servings: '2',
      ingredients: [
        {
          quantity: '2',
          unit: 'serving',
          subRecipeId: bisque.id,
          name: 'Bisque',
        },
        { quantity: '1', unit: 'cup', name: 'Flour', foodId: flour },
      ],
    });
    const slots = await listSlots(server, memberCookie);
    await addEntry(server, memberCookie, {
      date: '2026-08-01',
      slotId: slots.Dinner?.id,
      recipeId: dinner.id,
      servings: 2,
    });
    const list = await createList(server, memberCookie, `${run} Nested`);
    const generated = await generate(server, memberCookie, {
      listId: list.id,
      start: '2026-08-01',
      end: '2026-08-01',
    });

    expect(generated.items.map((item) => item.name).sort()).toEqual(['Flour']);
    const dinnerRead = await request(server)
      .get(`/recipes/${dinner.id}`)
      .set('Cookie', memberCookie);
    expect(dinnerRead.status).toBe(200);
    expect(
      dinnerRead.body.ingredients[0].subRecipe.ingredients[0].subRecipe
        .ingredients[0],
    ).toMatchObject({
      name: 'Flour',
      quantity: '1',
      unit: 'cup',
    });
    expect(generated.items[0]).toMatchObject({
      foodId: flour,
      quantity: '2.5',
      unit: 'cup',
    });
    expect(JSON.stringify(generated.items)).not.toContain('Bisque');
    expect(JSON.stringify(generated.items)).not.toContain('Stock');
  });

  it('scales shopping quantities with planned servings and leaves plain recipes unchanged', async () => {
    const server = app.getHttpServer();
    const crust = await createRecipe(server, memberCookie, {
      title: `${run} crust`,
      servings: '2',
      ingredients: [{ quantity: '1', unit: 'cup', name: 'Butter' }],
    });
    const pie = await createRecipe(server, memberCookie, {
      title: `${run} pie`,
      servings: '4',
      ingredients: [
        {
          quantity: '1/2',
          unit: 'batch',
          subRecipeId: crust.id,
          name: 'Pie crust',
        },
        { quantity: '2', unit: 'cup', name: 'Filling' },
      ],
    });
    const loaf = await createRecipe(server, memberCookie, {
      title: `${run} loaf`,
      servings: '2',
      ingredients: [{ quantity: '1', unit: 'cup', name: 'Oil' }],
    });
    const slots = await listSlots(server, memberCookie);
    await addEntry(server, memberCookie, {
      date: '2026-08-02',
      slotId: slots.Dinner?.id,
      recipeId: pie.id,
      servings: 2,
    });
    await addEntry(server, memberCookie, {
      date: '2026-08-03',
      slotId: slots.Dinner?.id,
      recipeId: loaf.id,
      servings: 2,
    });

    const pieList = await createList(server, memberCookie, `${run} Pie shop`);
    const pieItems = await generate(server, memberCookie, {
      listId: pieList.id,
      start: '2026-08-02',
      end: '2026-08-02',
    });
    expect(pieItems.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Butter',
          quantity: '0.25',
          unit: 'cup',
        }),
        expect.objectContaining({
          name: 'Filling',
          quantity: '1',
          unit: 'cup',
        }),
      ]),
    );
    expect(pieItems.items).toHaveLength(2);
    expect(pieItems.items.some((item) => item.name === 'Pie crust')).toBe(
      false,
    );

    const loafList = await createList(server, memberCookie, `${run} Loaf shop`);
    const loafItems = await generate(server, memberCookie, {
      listId: loafList.id,
      start: '2026-08-03',
      end: '2026-08-03',
    });
    expect(loafItems.items).toEqual([
      expect.objectContaining({ name: 'Oil', quantity: '1', unit: 'cup' }),
    ]);
  });

  it('deducts scaled nested sub-recipe ingredients from the pantry', async () => {
    const server = app.getHttpServer();
    const flour = await createFood(server, cookCookie, `${run} cook flour`);
    const locations = await listLocations(server, cookCookie);
    const pantry = requiredLocation(locations, 'Pantry');
    const stockItem = await createItem(server, cookCookie, {
      name: `${run} cook flour`,
      foodId: flour,
      quantity: '4',
      unit: 'cup',
      locationId: pantry.id,
    });
    const stock = await createRecipe(server, cookCookie, {
      title: `${run} cook stock`,
      servings: '2',
      ingredients: [
        { quantity: '2', unit: 'cup', name: 'flour', foodId: flour },
      ],
    });
    const bisque = await createRecipe(server, cookCookie, {
      title: `${run} cook bisque`,
      servings: '4',
      ingredients: [
        {
          quantity: '1',
          unit: 'batch',
          subRecipeId: stock.id,
          name: 'Stock',
        },
      ],
    });
    const dinner = await createRecipe(server, cookCookie, {
      title: `${run} cook dinner`,
      servings: '2',
      ingredients: [
        {
          quantity: '2',
          unit: 'serving',
          subRecipeId: bisque.id,
          name: 'Bisque',
        },
      ],
    });

    const preview = await request(server)
      .post(`/recipes/${dinner.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '1' });
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const previewBody = preview.body as RecipeCookResponse;
    expect(previewBody.issues).toEqual([]);
    expect(previewBody.deductions).toEqual([
      expect.objectContaining({
        name: 'flour',
        foodId: flour,
        requestedQuantity: '0.5',
        requestedUnit: 'cup',
      }),
    ]);
    expect(previewBody.deductions.some((line) => line.name === 'Bisque')).toBe(
      false,
    );

    const applied = await request(server)
      .post(`/recipes/${dinner.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '1', confirm: true });
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    const left = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: stockItem.id },
    });
    expect(left.quantity.toString()).toMatch(/^3\.5/);
  });

  it('does not leak inaccessible sub-recipe ingredients into shopping or pantry use', async () => {
    const server = app.getHttpServer();
    const flour = await createFood(server, cookCookie, `${run} secret flour`);
    const locations = await listLocations(server, cookCookie);
    const pantry = requiredLocation(locations, 'Pantry');
    await createItem(server, cookCookie, {
      name: `${run} secret flour`,
      foodId: flour,
      quantity: '4',
      unit: 'cup',
      locationId: pantry.id,
    });
    const secret = await createRecipe(server, cookCookie, {
      title: `${run} secret crust`,
      servings: '1',
      ingredients: [
        { quantity: '1', unit: 'cup', name: 'secret flour', foodId: flour },
      ],
    });
    const pie = await createRecipe(server, cookCookie, {
      title: `${run} shared pie`,
      servings: '2',
      ingredients: [
        {
          quantity: '1',
          unit: 'batch',
          subRecipeId: secret.id,
          name: 'Secret crust',
        },
        { quantity: '1', unit: 'cup', name: 'Filling' },
      ],
    });
    const hidden = await request(server)
      .post(`/recipes/${secret.id}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);

    const slots = await listSlots(server, memberCookie);
    await addEntry(server, memberCookie, {
      date: '2026-08-04',
      slotId: slots.Dinner?.id,
      recipeId: pie.id,
      servings: 2,
    });
    const list = await createList(server, memberCookie, `${run} Hidden shop`);
    const generated = await generate(server, memberCookie, {
      listId: list.id,
      start: '2026-08-04',
      end: '2026-08-04',
    });
    expect(generated.items).toEqual([
      expect.objectContaining({ name: 'Filling', quantity: '1', unit: 'cup' }),
    ]);
    expect(JSON.stringify(generated.items)).not.toContain('secret flour');
    expect(JSON.stringify(generated.items)).not.toContain('Secret crust');
    expect(JSON.stringify(generated.items)).not.toContain(flour);

    const memberCook = await request(server)
      .post(`/recipes/${pie.id}/cook`)
      .set('Cookie', memberCookie)
      .send({ servings: '2' });
    expect(memberCook.status, JSON.stringify(memberCook.body)).toBe(200);
    const memberBody = memberCook.body as RecipeCookResponse;
    expect(memberBody.deductions).toEqual([]);
    expect(JSON.stringify(memberBody)).not.toContain('secret flour');
    expect(JSON.stringify(memberBody)).not.toContain(flour);
    expect(
      memberBody.issues.map((issue) => issue.ingredientName),
    ).not.toContain('secret flour');

    const ownerList = await createList(server, cookCookie, `${run} Owner shop`);
    await addEntry(server, cookCookie, {
      date: '2026-08-05',
      slotId: slots.Dinner?.id,
      recipeId: pie.id,
      servings: 2,
    });
    const ownerGenerated = await generate(server, cookCookie, {
      listId: ownerList.id,
      start: '2026-08-05',
      end: '2026-08-05',
    });
    expect(ownerGenerated.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'secret flour',
          foodId: flour,
          quantity: '1',
          unit: 'cup',
        }),
        expect.objectContaining({
          name: 'Filling',
          quantity: '1',
          unit: 'cup',
        }),
      ]),
    );
  });
});

async function createFood(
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

function requiredLocation(
  list: PantryLocationListResponse,
  name: string,
): { id: string } {
  const location = list.locations.find((entry) => entry.name === name);
  if (location === undefined) {
    throw new Error(`Location ${name} was not found.`);
  }
  return location;
}

async function createItem(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<PantryItemResponse> {
  const response = await request(server)
    .post('/pantry/items')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as PantryItemResponse;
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
