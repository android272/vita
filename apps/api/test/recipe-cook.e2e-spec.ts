import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  FoodLogListResponse,
  PantryItemResponse,
  PantryLocationListResponse,
  RecipeCookResponse,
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
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the recipe cook database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the recipe cook database tests.',
  );
}

const PASSWORD = 'recipe-cook-password';

describe('recipe cook', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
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
    const home = await households.create(`Cook ${run} Home`);
    homeId = home.id;

    const cook = await users.create({
      username: `cook-a-${run}`,
      displayName: 'Cook',
      role: 'MEMBER',
      passwordHash,
    });
    const member = await users.create({
      username: `cook-b-${run}`,
      displayName: 'Member',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `cook-admin-${run}`,
      displayName: 'Admin',
      role: 'ADMIN',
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
    cookCookie = await login(app, `cook-a-${run}`, PASSWORD);
    memberCookie = await login(app, `cook-b-${run}`, PASSWORD);
    adminCookie = await login(app, `cook-admin-${run}`, PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      if (homeId !== '') {
        await prisma.foodLogEntry.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.pantryItem.deleteMany({ where: { householdId: homeId } });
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
      const ids = [cookId, memberId, adminId].filter((id) => id !== '');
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

  it('previews deductions without writing, then applies them on confirm', async () => {
    const server = app.getHttpServer();
    const flour = await createFood(server, cookCookie, `${run} flour`);
    const locations = await locationList(server, cookCookie);
    const pantry = requiredLocation(locations, 'Pantry');
    const stock = await createItem(server, cookCookie, {
      name: `${run} flour`,
      foodId: flour,
      quantity: '4',
      unit: 'cup',
      locationId: pantry.id,
    });
    const recipe = await createRecipe(server, cookCookie, {
      title: `${run} bread`,
      servings: '4',
      ingredients: [
        { quantity: '2', unit: 'cup', name: 'flour', foodId: flour },
      ],
    });

    const preview = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '2' });
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const previewBody = preview.body as RecipeCookResponse;
    expect(previewBody).toMatchObject({
      recipeId: recipe.id,
      moduleId: 'recipes',
      servings: '2',
      storedServings: '4',
      mode: 'preview',
      applied: false,
      foodLogEntry: null,
    });
    expect(previewBody.issues).toEqual([]);
    expect(previewBody.deductions[0]?.drawn).toEqual([
      expect.objectContaining({
        itemId: stock.id,
        locationName: 'Pantry',
        quantity: '1',
        unit: 'cup',
        requestedQuantity: '1',
      }),
    ]);
    const unchanged = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: stock.id },
    });
    expect(unchanged.quantity.toString()).toMatch(/^4(\.0+)?$/);
    const previewRecipe = await prisma.recipe.findUniqueOrThrow({
      where: { id: recipe.id },
    });
    expect(previewRecipe.lastCookedAt).toBeNull();

    const applied = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '2', confirm: true });
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    expect(applied.body).toMatchObject({
      mode: 'apply',
      applied: true,
    });
    const left = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: stock.id },
    });
    expect(left.quantity.toString()).toMatch(/^3(\.0+)?$/);
    const cookedRecipe = await prisma.recipe.findUniqueOrThrow({
      where: { id: recipe.id },
    });
    expect(cookedRecipe.lastCookedAt).not.toBeNull();
  });

  it('reports missing, unlinked, short, and incompatible ingredients', async () => {
    const server = app.getHttpServer();
    const milk = await createFood(server, cookCookie, `${run} milk`);
    const cream = await createFood(server, cookCookie, `${run} cream`);
    const eggs = await createFood(server, cookCookie, `${run} eggs`);
    const locations = await locationList(server, cookCookie);
    const fridge = requiredLocation(locations, 'Fridge');
    await createItem(server, cookCookie, {
      name: `${run} milk`,
      foodId: milk,
      quantity: '1',
      unit: 'cup',
      locationId: fridge.id,
    });
    await createItem(server, cookCookie, {
      name: `${run} eggs`,
      foodId: eggs,
      quantity: '4',
      unit: 'each',
      locationId: fridge.id,
    });
    const recipe = await createRecipe(server, cookCookie, {
      title: `${run} scramble`,
      servings: '2',
      ingredients: [
        { quantity: '1', unit: 'tsp', name: 'salt' },
        { quantity: '1', unit: 'cup', name: 'cream', foodId: cream },
        { quantity: '3', unit: 'cup', name: 'milk', foodId: milk },
        { quantity: '1', unit: 'cup', name: 'eggs', foodId: eggs },
      ],
    });

    const preview = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '2', mode: 'preview' });
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const body = preview.body as RecipeCookResponse;
    expect(body.issues.map((issue) => issue.code).sort()).toEqual(
      [
        'INCOMPATIBLE_UNITS',
        'INSUFFICIENT_STOCK',
        'NOT_IN_PANTRY',
        'NO_FOOD_LINK',
      ].sort(),
    );
  });

  it('draws earliest expiry first across locations', async () => {
    const server = app.getHttpServer();
    const broth = await createFood(server, cookCookie, `${run} broth`);
    const locations = await locationList(server, cookCookie);
    const fridge = requiredLocation(locations, 'Fridge');
    const freezer = requiredLocation(locations, 'Freezer');
    const later = await createItem(server, cookCookie, {
      name: `${run} broth`,
      foodId: broth,
      quantity: '1',
      unit: 'cup',
      locationId: fridge.id,
      expiresAt: '2026-12-30',
    });
    const sooner = await createItem(server, cookCookie, {
      name: `${run} broth`,
      foodId: broth,
      quantity: '1',
      unit: 'cup',
      locationId: freezer.id,
      expiresAt: '2026-12-26',
    });
    const recipe = await createRecipe(server, cookCookie, {
      title: `${run} stew`,
      servings: '1',
      ingredients: [
        { quantity: '1.5', unit: 'cup', name: 'broth', foodId: broth },
      ],
    });

    const preview = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '1' });
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const drawn = (preview.body as RecipeCookResponse).deductions[0]?.drawn;
    expect(drawn?.map((row) => row.itemId)).toEqual([sooner.id, later.id]);
    expect(drawn?.map((row) => row.locationName)).toEqual([
      'Freezer',
      'Fridge',
    ]);
  });

  it('creates a Personal Food Log entry for the acting user', async () => {
    const server = app.getHttpServer();
    const recipe = await createRecipe(server, cookCookie, {
      title: `${run} toast`,
      servings: '1',
      ingredients: [{ quantity: '1', unit: 'each', name: 'slice' }],
    });

    const applied = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '1', mode: 'apply', createFoodLog: true });
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    const body = applied.body as RecipeCookResponse;
    expect(body.foodLogEntry).toMatchObject({
      userId: cookId,
      recipeId: recipe.id,
      servings: '1',
      title: `${run} toast`,
    });
    expect(body.issues.map((issue) => issue.code)).toEqual(['NO_FOOD_LINK']);

    const stored = await prisma.foodLogEntry.findUniqueOrThrow({
      where: { id: body.foodLogEntry?.id },
    });
    expect(stored.ownershipScope).toBe('PERSONAL');
    expect(stored.userId).toBe(cookId);

    const hidden = await request(server)
      .get(`/food-log/${body.foodLogEntry?.id}`)
      .set('Cookie', memberCookie);
    expect(hidden.status).toBe(404);

    const listed = await request(server)
      .get('/food-log')
      .set('Cookie', memberCookie);
    expect(listed.status).toBe(200);
    expect(
      (listed.body as FoodLogListResponse).entries.map((entry) => entry.id),
    ).not.toContain(body.foodLogEntry?.id);
  });

  it('hides a private recipe and does not deduct private pantry stock', async () => {
    const server = app.getHttpServer();
    const honey = await createFood(server, cookCookie, `${run} honey`);
    const locations = await locationList(server, cookCookie);
    const pantry = requiredLocation(locations, 'Pantry');
    const secret = await createItem(server, cookCookie, {
      name: `${run} honey`,
      foodId: honey,
      quantity: '2',
      unit: 'cup',
      locationId: pantry.id,
    });
    const hideStock = await request(server)
      .post(`/pantry/items/${secret.id}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });
    expect(hideStock.status, JSON.stringify(hideStock.body)).toBe(200);

    const recipe = await createRecipe(server, cookCookie, {
      title: `${run} glaze`,
      servings: '1',
      ingredients: [
        { quantity: '1', unit: 'cup', name: 'honey', foodId: honey },
      ],
    });
    const hideRecipe = await request(server)
      .post(`/recipes/${recipe.id}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });
    expect(hideRecipe.status).toBe(200);

    const memberCook = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .set('Cookie', memberCookie)
      .send({ servings: '1' });
    expect(memberCook.status).toBe(404);

    const ownerPreview = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .set('Cookie', cookCookie)
      .send({ servings: '1' });
    expect(ownerPreview.status, JSON.stringify(ownerPreview.body)).toBe(200);

    const shared = await createRecipe(server, cookCookie, {
      title: `${run} tea`,
      servings: '1',
      ingredients: [
        { quantity: '1', unit: 'cup', name: 'honey', foodId: honey },
      ],
    });
    const memberPreview = await request(server)
      .post(`/recipes/${shared.id}/cook`)
      .set('Cookie', memberCookie)
      .send({ servings: '1', mode: 'apply' });
    expect(memberPreview.status, JSON.stringify(memberPreview.body)).toBe(200);
    const memberBody = memberPreview.body as RecipeCookResponse;
    expect(memberBody.issues).toEqual([
      expect.objectContaining({ code: 'NOT_IN_PANTRY', foodId: honey }),
    ]);
    expect(JSON.stringify(memberBody)).not.toContain(secret.id);
    const stillThere = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: secret.id },
    });
    expect(stillThere.quantity.toString()).toMatch(/^2(\.0+)?$/);
    expect(stillThere.deletedAt).toBeNull();
  });

  it('requires a session and keeps cook closed when pantry is disabled', async () => {
    const server = app.getHttpServer();
    const recipe = await createRecipe(server, cookCookie, {
      title: `${run} water`,
      servings: '1',
      ingredients: [{ quantity: '1', unit: 'cup', name: 'water' }],
    });
    const anonymous = await request(server)
      .post(`/recipes/${recipe.id}/cook`)
      .send({ servings: '1' });
    expect(anonymous.status).toBe(401);

    const disable = await request(server)
      .patch('/modules/pantry')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disable.status).toBe(200);
    try {
      const closed = await request(server)
        .post(`/recipes/${recipe.id}/cook`)
        .set('Cookie', cookCookie)
        .send({ servings: '1' });
      expect(closed.status).toBe(404);
    } finally {
      const enable = await request(server)
        .patch('/modules/pantry')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(enable.status).toBe(200);
    }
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

async function locationList(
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
