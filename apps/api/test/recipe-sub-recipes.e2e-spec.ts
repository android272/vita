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
import { deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the sub-recipe database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the sub-recipe database tests.',
  );
}

const PASSWORD = 'sub-recipe-password';

describe('recipe sub-recipes', () => {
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
    const home = await households.create(`Sub-recipes ${run} Home`);
    homeId = home.id;

    const member = await users.create({
      username: `sub-a-${run}`,
      displayName: 'Sub-recipe member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `sub-b-${run}`,
      displayName: 'Sub-recipe cook',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `sub-admin-${run}`,
      displayName: 'Sub-recipe admin',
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
      where: { moduleId: 'recipes' },
      data: { enabled: true },
    });
    memberCookie = await login(app, member.username ?? '', PASSWORD);
    cookCookie = await login(app, cook.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const userIds = [memberId, cookId, adminId].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      }
      if (homeId !== '') {
        await prisma.recipeIngredient.updateMany({
          where: { recipe: { householdId: homeId } },
          data: { subRecipeId: null },
        });
        await prisma.recipe.deleteMany({ where: { householdId: homeId } });
        await deleteCatalogFoods(prisma, { where: { householdId: homeId } });
        await prisma.householdMember.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.household.deleteMany({ where: { id: homeId } });
      }
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('stores a sub-recipe link and returns scaled ingredients, steps, and unscaled times', async () => {
    const server = app.getHttpServer();
    const crust = await createRecipe(server, memberCookie, {
      title: `${run} pie crust`,
      servings: '2',
      prepMinutes: 20,
      cookMinutes: 25,
      extraTimes: [{ name: 'Chill', minutes: 30 }],
      ingredients: [
        { quantity: '1/2', unit: 'cup', name: 'butter' },
        { quantity: '1', unit: 'cup', name: 'flour' },
      ],
      steps: [{ text: 'Cut in the butter.' }, { text: 'Chill.' }],
      ingredientHeadings: [{ name: 'Dough', beforeIndex: 0 }],
    });
    const pie = await createRecipe(server, memberCookie, {
      title: `${run} pot pie`,
      servings: '4',
      prepMinutes: 15,
      cookMinutes: 40,
      ingredients: [
        {
          quantity: '1/2',
          unit: 'batch',
          subRecipeId: crust.id,
          name: 'Pie crust',
        },
        { quantity: '2', unit: 'cup', name: 'filling' },
      ],
      steps: [{ text: 'Fill and bake.' }],
      ingredientHeadings: [{ name: 'Assembly', beforeIndex: 1 }],
    });

    const stored = await prisma.recipeIngredient.findMany({
      where: { recipeId: pie.id, deletedAt: null },
      orderBy: { position: 'asc' },
    });
    expect(stored[0]?.subRecipeId).toBe(crust.id);
    expect(stored[0]?.foodId).toBeNull();
    expect(stored[0]?.unit).toBe('batch');
    expect(stored).toHaveLength(2);

    const read = await request(server)
      .get(`/recipes/${pie.id}`)
      .set('Cookie', memberCookie);
    expect(read.status).toBe(200);
    expect(read.body.prepMinutes).toBe(15);
    expect(read.body.cookMinutes).toBe(40);
    expect(read.body.ingredients[0]).toMatchObject({
      subRecipeId: crust.id,
      quantityDisplay: '1/2',
      unit: 'batch',
      name: 'Pie crust',
    });
    expect(read.body.ingredients[0].subRecipe).toMatchObject({
      id: crust.id,
      title: `${run} pie crust`,
      servings: '2',
      prepMinutes: 20,
      cookMinutes: 25,
      extraTimes: [expect.objectContaining({ name: 'Chill', minutes: 30 })],
      scale: '0.5',
    });
    expect(read.body.ingredients[0].subRecipe.ingredients[0]).toMatchObject({
      quantityDisplay: '1/4',
      quantityFormat: 'fraction',
      name: 'butter',
    });
    expect(read.body.ingredients[0].subRecipe.steps).toEqual([
      expect.objectContaining({ text: 'Cut in the butter.' }),
      expect.objectContaining({ text: 'Chill.' }),
    ]);
    expect(read.body.ingredients[0].subRecipe.ingredientHeadings).toEqual([
      expect.objectContaining({ name: 'Dough', beforeIndex: 0 }),
    ]);
    expect(read.body.ingredientHeadings).toEqual([
      expect.objectContaining({ name: 'Assembly', beforeIndex: 1 }),
    ]);
  });

  it('adds nested sub-recipe nutrients in proportion and reflects later edits', async () => {
    const server = app.getHttpServer();
    const flourId = await createEnergyFood(
      server,
      memberCookie,
      `${run} flour`,
      `E${run.toUpperCase()}A`,
    );
    const stock = await createRecipe(server, memberCookie, {
      title: `${run} stock`,
      servings: '2',
      ingredients: [
        { quantity: '200', unit: 'g', foodId: flourId, name: 'flour' },
      ],
      steps: [],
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
      ],
      steps: [],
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
      ],
      steps: [],
    });

    const first = await request(server)
      .get(`/recipes/${dinner.id}/nutrition`)
      .set('Cookie', memberCookie);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.perRecipe[0]?.amount).toBe(100);

    const updatedStock = await request(server)
      .patch(`/recipes/${stock.id}`)
      .set('Cookie', memberCookie)
      .send({
        ingredients: [
          { quantity: '400', unit: 'g', foodId: flourId, name: 'flour' },
        ],
      });
    expect(updatedStock.status).toBe(200);

    const second = await request(server)
      .get(`/recipes/${dinner.id}/nutrition`)
      .set('Cookie', memberCookie);
    expect(second.status).toBe(200);
    expect(second.body.perRecipe[0]?.amount).toBe(200);
  });

  it('rejects a circular sub-recipe link with a validation error', async () => {
    const server = app.getHttpServer();
    const first = await createRecipe(server, memberCookie, {
      title: `${run} sauce`,
      servings: '2',
      ingredients: [{ quantity: '1', unit: 'cup', name: 'tomato' }],
      steps: [],
    });
    const second = await createRecipe(server, memberCookie, {
      title: `${run} pasta`,
      servings: '2',
      ingredients: [
        {
          quantity: '1',
          unit: 'batch',
          subRecipeId: first.id,
          name: 'Sauce',
        },
      ],
      steps: [],
    });

    const self = await request(server)
      .patch(`/recipes/${first.id}`)
      .set('Cookie', memberCookie)
      .send({
        ingredients: [
          {
            quantity: '1',
            unit: 'batch',
            subRecipeId: first.id,
            name: 'Sauce',
          },
        ],
      });
    expect(self.status).toBe(400);
    expect(self.body.message).toMatch(/cannot include this recipe/);

    const loop = await request(server)
      .patch(`/recipes/${first.id}`)
      .set('Cookie', memberCookie)
      .send({
        ingredients: [
          {
            quantity: '1',
            unit: 'batch',
            subRecipeId: second.id,
            name: 'Pasta',
          },
        ],
      });
    expect(loop.status).toBe(400);
    expect(loop.body.message).toMatch(/cannot include this recipe/);
  });

  it('hides an inaccessible sub-recipe and leaves its nutrition out', async () => {
    const server = app.getHttpServer();
    const flourId = await createEnergyFood(
      server,
      cookCookie,
      `${run} secret flour`,
      `E${run.toUpperCase()}B`,
    );
    const secret = await createRecipe(server, cookCookie, {
      title: `${run} secret crust`,
      servings: '1',
      ingredients: [
        { quantity: '100', unit: 'g', foodId: flourId, name: 'flour' },
      ],
      steps: [{ text: 'Secret fold.' }],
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
      ],
      steps: [],
    });

    const hidden = await request(server)
      .post(`/recipes/${secret.id}/visibility`)
      .set('Cookie', cookCookie)
      .send({ visibility: 'PRIVATE' });
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);

    const memberRead = await request(server)
      .get(`/recipes/${pie.id}`)
      .set('Cookie', memberCookie);
    expect(memberRead.status).toBe(200);
    expect(memberRead.body.ingredients[0]).toMatchObject({
      subRecipeId: secret.id,
      name: 'Secret crust',
      subRecipe: null,
    });
    expect(JSON.stringify(memberRead.body)).not.toContain('Secret fold.');
    expect(JSON.stringify(memberRead.body)).not.toContain(
      `${run} secret crust`,
    );

    const memberNutrition = await request(server)
      .get(`/recipes/${pie.id}/nutrition`)
      .set('Cookie', memberCookie);
    expect(memberNutrition.status).toBe(200);
    expect(memberNutrition.body.status).toBe('partial');
    expect(memberNutrition.body.perRecipe).toEqual([]);
    expect(JSON.stringify(memberNutrition.body)).not.toContain('flour');

    const ownerNutrition = await request(server)
      .get(`/recipes/${pie.id}/nutrition`)
      .set('Cookie', cookCookie);
    expect(ownerNutrition.status).toBe(200);
    expect(ownerNutrition.body.perRecipe[0]?.amount).toBe(100);

    const linkPrivate = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({
        title: `${run} stolen pie`,
        servings: '1',
        ingredients: [
          {
            quantity: '1',
            unit: 'batch',
            subRecipeId: secret.id,
            name: 'Secret crust',
          },
        ],
        steps: [],
      });
    expect(linkPrivate.status).toBe(400);
    expect(linkPrivate.body.message).toBe('Sub-recipe was not found.');
  });

  it('blocks deleting a recipe that is still used as a sub-recipe', async () => {
    const server = app.getHttpServer();
    const crust = await createRecipe(server, memberCookie, {
      title: `${run} kept crust`,
      servings: '1',
      ingredients: [{ quantity: '1', unit: 'cup', name: 'flour' }],
      steps: [],
    });
    const pie = await createRecipe(server, memberCookie, {
      title: `${run} kept pie`,
      servings: '2',
      ingredients: [
        {
          quantity: '1',
          unit: 'batch',
          subRecipeId: crust.id,
          name: 'Kept crust',
        },
      ],
      steps: [],
    });

    const blocked = await request(server)
      .delete(`/recipes/${crust.id}`)
      .set('Cookie', memberCookie);
    expect(blocked.status).toBe(400);
    expect(blocked.body.message).toMatch(/used as a sub-recipe/);

    const stillThere = await request(server)
      .get(`/recipes/${crust.id}`)
      .set('Cookie', memberCookie);
    expect(stillThere.status).toBe(200);

    const cleared = await request(server)
      .patch(`/recipes/${pie.id}`)
      .set('Cookie', memberCookie)
      .send({
        ingredients: [{ quantity: '1', unit: 'cup', name: 'filling' }],
      });
    expect(cleared.status).toBe(200);

    const removed = await request(server)
      .delete(`/recipes/${crust.id}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(204);
  });

  it('keeps an existing recipe without sub-recipe links unchanged', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, memberCookie, {
      title: `${run} plain loaf`,
      servings: '2',
      ingredients: [{ quantity: '1/3', unit: 'cup', name: 'oil' }],
      steps: [{ text: 'Mix.' }],
    });
    expect(created.ingredients[0]).toMatchObject({
      subRecipeId: null,
      subRecipe: null,
      quantityDisplay: '1/3',
    });
    const stored = await prisma.recipeIngredient.findFirstOrThrow({
      where: { recipeId: created.id, deletedAt: null },
    });
    expect(stored.subRecipeId).toBeNull();
  });
});

async function createRecipe(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<{
  id: string;
  ingredients: Array<{
    subRecipeId: string | null;
    subRecipe: unknown;
    quantityDisplay: string;
  }>;
}> {
  const response = await request(server)
    .post('/recipes')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as {
    id: string;
    ingredients: Array<{
      subRecipeId: string | null;
      subRecipe: unknown;
      quantityDisplay: string;
    }>;
  };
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
