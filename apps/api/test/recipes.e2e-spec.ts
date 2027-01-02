import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UNIT_IDS } from '@vita/units';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { createCatalogFood, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the recipe database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the recipe database tests.',
  );
}

const PASSWORD = 'recipe-member-password';

interface RecipeBody {
  id: string;
  householdId: string;
  moduleId: string;
  title: string;
  servings: string;
  tags: string[];
  createdById: string | null;
  ingredients: Array<{
    position: number;
    quantity: string;
    unit: string;
    foodId: string | null;
    name: string;
    note: string | null;
  }>;
  steps: Array<{ position: number; text: string }>;
  ingredientHeadings: Array<{
    position: number;
    beforeIndex: number;
    name: string;
  }>;
  stepHeadings: Array<{
    position: number;
    beforeIndex: number;
    name: string;
  }>;
  extraTimes: Array<{
    position: number;
    name: string;
    minutes: number;
  }>;
}

describe('recipes', () => {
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
    const home = await households.create(`Recipes ${run} Home`);
    const other = await households.create(`Recipes ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `recipe-a-${run}`,
      displayName: 'Recipe member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `recipe-b-${run}`,
      displayName: 'Recipe cook',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `recipe-n-${run}`,
      displayName: 'Recipe neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `recipe-o-${run}`,
      displayName: 'Recipe outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `recipe-admin-${run}`,
      displayName: 'Recipe admin',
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
      where: { moduleId: 'recipes' },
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
        .patch('/modules/recipes')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
    }
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.recipe.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await deleteCatalogFoods(prisma, {
          where: { householdId: { in: householdIds } },
        });
      }
      await deleteCatalogFoods(prisma, {
        where: { sourceId: { startsWith: `vita-${run}` } },
      });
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
        where: { moduleId: 'recipes' },
        data: { enabled: true },
      });
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('lists recipes in GET /modules and keeps routes off while disabled', async () => {
    const server = app.getHttpServer();
    const listed = await request(server).get('/modules');
    expect(listed.status).toBe(200);
    const recipes = (
      listed.body as Array<{
        id: string;
        enabled: boolean;
        permissions: string[];
        routes?: Array<{ path: string }>;
      }>
    ).find((module) => module.id === 'recipes');
    expect(recipes).toMatchObject({
      enabled: true,
      permissions: ['recipes:read', 'recipes:write'],
    });
    expect(recipes?.routes?.map((route) => route.path)).toEqual([
      '/recipes',
      '/recipes/new',
      '/recipes/:id',
      '/recipes/:id/edit',
    ]);

    const created = await createRecipe(server, memberCookie, {
      title: `${run} kept while disabled`,
      servings: 1,
    });
    const disable = await request(server)
      .patch('/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disable.status).toBe(200);
    try {
      const closed = await request(server)
        .get('/recipes')
        .set('Cookie', memberCookie);
      expect(closed.status).toBe(404);
      expect(closed.body.message).toBe('Module recipes is disabled.');
      const stored = await prisma.recipe.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(stored.deletedAt).toBeNull();
      expect(stored.moduleId).toBe('recipes');
    } finally {
      const enable = await request(server)
        .patch('/modules/recipes')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(enable.status).toBe(200);
    }
    const open = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', memberCookie);
    expect(open.status).toBe(200);
  });

  it('lets every household member create, edit, and delete a recipe', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, memberCookie, {
      title: `${run} shared loaf`,
      servings: '8',
      tags: ['bread'],
      ingredients: [
        { quantity: '3', unit: 'cup', name: 'flour' },
        { quantity: '1', unit: 'tsp', name: 'salt', note: 'fine' },
      ],
      steps: [{ text: 'Mix.' }, { text: 'Bake.' }],
      householdId: homeId,
    });
    expect(created).toMatchObject({
      householdId: homeId,
      moduleId: 'recipes',
      servings: '8',
      createdById: memberId,
      tags: ['bread'],
    });
    expect(created.ingredients.map((line) => line.name)).toEqual([
      'flour',
      'salt',
    ]);
    expect(created.ingredients[0]).toMatchObject({
      quantity: '3',
      quantityDisplay: '3',
      quantityFormat: 'decimal',
    });
    expect(created.steps.map((step) => step.text)).toEqual(['Mix.', 'Bake.']);
    expect(created.ingredientHeadings).toEqual([]);
    expect(created.stepHeadings).toEqual([]);
    expect(created.extraTimes).toEqual([]);

    const edited = await request(server)
      .patch(`/recipes/${created.id}`)
      .set('Cookie', cookCookie)
      .send({
        title: `${run} shared loaf revised`,
        ingredients: [
          { quantity: '1', unit: 'tsp', name: 'salt' },
          { quantity: '4', unit: 'cup', name: 'flour' },
        ],
        steps: [{ text: 'Bake.' }],
      });
    expect(edited.status).toBe(200);
    const revised = edited.body as RecipeBody;
    expect(revised.createdById).toBe(memberId);
    expect(revised.ingredients.map((line) => line.name)).toEqual([
      'salt',
      'flour',
    ]);

    const removed = await request(server)
      .delete(`/recipes/${created.id}`)
      .set('Cookie', cookCookie);
    expect(removed.status).toBe(204);
    const gone = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', memberCookie);
    expect(gone.status).toBe(404);
    expect(gone.body.message).toBe('Recipe was not found.');
    const stored = await prisma.recipe.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(stored.deletedAt).toBeInstanceOf(Date);
  });

  it('persists ingredient and step headings in list order', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, memberCookie, {
      title: `${run} grouped meatloaf`,
      servings: 4,
      ingredients: [
        { quantity: '1', unit: 'lb', name: 'beef' },
        { quantity: '1', unit: 'cup', name: 'onion' },
        { quantity: '1/4', unit: 'cup', name: 'ketchup' },
      ],
      ingredientHeadings: [
        { name: 'Meatloaf', beforeIndex: 0 },
        { name: 'Glaze', beforeIndex: 2 },
      ],
      steps: [{ text: 'Mix the beef.' }, { text: 'Brush with glaze.' }],
      stepHeadings: [
        { name: 'Meatloaf', beforeIndex: 0 },
        { name: 'Glaze', beforeIndex: 1 },
      ],
    });
    expect(created.ingredientHeadings).toMatchObject([
      { position: 0, beforeIndex: 0, name: 'Meatloaf' },
      { position: 1, beforeIndex: 2, name: 'Glaze' },
    ]);
    expect(created.stepHeadings).toMatchObject([
      { position: 0, beforeIndex: 0, name: 'Meatloaf' },
      { position: 1, beforeIndex: 1, name: 'Glaze' },
    ]);
    expect(created.ingredients.map((line) => line.name)).toEqual([
      'beef',
      'onion',
      'ketchup',
    ]);

    const loaded = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', cookCookie);
    expect(loaded.status).toBe(200);
    expect((loaded.body as RecipeBody).ingredientHeadings).toMatchObject([
      { beforeIndex: 0, name: 'Meatloaf' },
      { beforeIndex: 2, name: 'Glaze' },
    ]);

    const edited = await request(server)
      .patch(`/recipes/${created.id}`)
      .set('Cookie', cookCookie)
      .send({
        ingredients: [
          { quantity: '1/4', unit: 'cup', name: 'ketchup' },
          { quantity: '1', unit: 'lb', name: 'beef' },
        ],
        ingredientHeadings: [{ name: 'Glaze', beforeIndex: 0 }],
        steps: [{ text: 'Brush with glaze.' }],
        stepHeadings: [{ name: 'Glaze', beforeIndex: 0 }],
      });
    expect(edited.status).toBe(200);
    const revised = edited.body as RecipeBody;
    expect(revised.ingredients.map((line) => line.name)).toEqual([
      'ketchup',
      'beef',
    ]);
    expect(revised.ingredientHeadings).toMatchObject([
      { beforeIndex: 0, name: 'Glaze' },
    ]);
    expect(revised.stepHeadings).toMatchObject([
      { beforeIndex: 0, name: 'Glaze' },
    ]);

    const hidden = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', neighborCookie);
    expect(hidden.status).toBe(404);
  });

  it('accepts every unit and links any readable catalog food', async () => {
    const server = app.getHttpServer();
    const garlic = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `${run} garlic`, category: 'herbs' });
    expect(garlic.status).toBe(201);
    const soda = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({
        name: `${run} baking soda`,
        category: 'cleaning supplies',
      });
    expect(soda.status).toBe(201);
    const honey = await createCatalogFood(prisma, {
      data: {
        name: `${run} imported honey`,
        source: 'VITA',
        sourceId: `vita-${run}`,
        category: 'herbs',
      },
    });
    const secret = await request(server)
      .post('/foods')
      .set('Cookie', neighborCookie)
      .send({ name: `${run} secret vinegar` });
    expect(secret.status).toBe(201);

    const created = await createRecipe(server, memberCookie, {
      title: `${run} any unit`,
      servings: 2,
      unitSystem: 'IMPERIAL',
      ingredients: [
        ...UNIT_IDS.map((unit) => ({ quantity: '1', unit, name: unit })),
        { quantity: '2', unit: 'cups', name: 'water' },
        {
          quantity: '3',
          unit: 'clove',
          name: 'garlic',
          foodId: (garlic.body as { id: string }).id,
        },
        {
          quantity: '1',
          unit: 'tbsp',
          name: 'baking soda',
          foodId: (soda.body as { id: string }).id,
        },
        { quantity: '1', unit: 'tsp', name: 'honey', foodId: honey.id },
      ],
    });
    const units = created.ingredients.map((line) => line.unit);
    expect(units.slice(0, UNIT_IDS.length)).toEqual([...UNIT_IDS]);
    expect(units[UNIT_IDS.length]).toBe('cup');
    expect(created.ingredients.at(-1)?.foodId).toBe(honey.id);
    expect(created.ingredients.at(-2)?.foodId).toBe(
      (soda.body as { id: string }).id,
    );

    const hidden = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({
        title: `${run} hidden food`,
        servings: 1,
        ingredients: [
          {
            quantity: '1',
            unit: 'cup',
            name: 'vinegar',
            foodId: (secret.body as { id: string }).id,
          },
        ],
      });
    expect(hidden.status).toBe(400);
    expect(hidden.body.message).toBe('Ingredient food was not found.');
    const badUnit = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({
        title: `${run} bad unit`,
        servings: 1,
        ingredients: [{ quantity: '1', unit: 'bushel', name: 'wheat' }],
      });
    expect(badUnit.status).toBe(400);
  });

  it('searches by text, tag, and max total time', async () => {
    const server = app.getHttpServer();
    const quick = await createRecipe(server, memberCookie, {
      title: `${run} tomato toast`,
      servings: 1,
      prepMinutes: 5,
      cookMinutes: 10,
      tags: ['Weeknight'],
      ingredients: [{ quantity: '1', unit: 'slice', name: 'butter' }],
      steps: [{ text: 'Whisk nothing, then toast.' }],
    });
    const slow = await createRecipe(server, memberCookie, {
      title: `${run} tomato stew`,
      servings: 4,
      prepMinutes: 30,
      cookMinutes: 60,
      tags: ['Sunday'],
    });
    const text = await request(server)
      .get('/recipes')
      .query({ q: 'TOAST' })
      .set('Cookie', memberCookie);
    expect(ids(text.body)).toEqual([quick.id]);
    const ingredient = await request(server)
      .get('/recipes')
      .query({ q: 'butter' })
      .set('Cookie', memberCookie);
    expect(ids(ingredient.body)).toEqual([quick.id]);
    const step = await request(server)
      .get('/recipes')
      .query({ q: 'whisk' })
      .set('Cookie', memberCookie);
    expect(ids(step.body)).toEqual([quick.id]);
    const tag = await request(server)
      .get('/recipes')
      .query({ tag: 'weeknight' })
      .set('Cookie', memberCookie);
    expect(ids(tag.body)).toContain(quick.id);
    expect(ids(tag.body)).not.toContain(slow.id);
    const timed = await request(server)
      .get('/recipes')
      .query({ maxTotalMinutes: 15 })
      .set('Cookie', memberCookie);
    expect(ids(timed.body)).toContain(quick.id);
    expect(ids(timed.body)).not.toContain(slow.id);
    const combined = await request(server)
      .get('/recipes')
      .query({ q: 'tomato', tag: 'Weeknight', maxTotalMinutes: 20 })
      .set('Cookie', memberCookie);
    expect(ids(combined.body)).toEqual([quick.id]);
  });

  it('stores named extra times in order and includes them in total time', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, memberCookie, {
      title: `${run} marinated tofu`,
      servings: 2,
      prepMinutes: 10,
      cookMinutes: 15,
      extraTimes: [
        { name: 'Marinate', minutes: 30 },
        { name: 'Rest', minutes: 5 },
      ],
    });
    expect(created.extraTimes).toEqual([
      expect.objectContaining({ position: 0, name: 'Marinate', minutes: 30 }),
      expect.objectContaining({ position: 1, name: 'Rest', minutes: 5 }),
    ]);

    const stored = await prisma.recipeExtraTime.findMany({
      where: { recipeId: created.id, deletedAt: null },
      orderBy: { position: 'asc' },
    });
    expect(stored.map((row) => row.name)).toEqual(['Marinate', 'Rest']);

    const read = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', memberCookie);
    expect(read.status).toBe(200);
    expect(read.body.extraTimes).toEqual([
      expect.objectContaining({ name: 'Marinate', minutes: 30 }),
      expect.objectContaining({ name: 'Rest', minutes: 5 }),
    ]);

    const timed = await request(server)
      .get('/recipes')
      .query({ q: `${run} marinated`, maxTotalMinutes: 50 })
      .set('Cookie', memberCookie);
    expect(ids(timed.body)).not.toContain(created.id);
    const wide = await request(server)
      .get('/recipes')
      .query({ q: `${run} marinated`, maxTotalMinutes: 60 })
      .set('Cookie', memberCookie);
    expect(ids(wide.body)).toContain(created.id);

    const partial = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({
        title: `${run} partial time`,
        servings: 1,
        extraTimes: [{ name: 'Chill' }],
      });
    expect(partial.status).toBe(400);

    const updated = await request(server)
      .patch(`/recipes/${created.id}`)
      .set('Cookie', memberCookie)
      .send({ extraTimes: [{ name: 'Soak', minutes: 12 }] });
    expect(updated.status).toBe(200);
    expect(updated.body.extraTimes).toEqual([
      expect.objectContaining({ position: 0, name: 'Soak', minutes: 12 }),
    ]);
  });

  it('hides another household and another moduleId', async () => {
    const server = app.getHttpServer();
    const own = await createRecipe(server, memberCookie, {
      title: `${run}-book honey cake`,
      servings: 4,
      prepMinutes: 10,
      cookMinutes: 20,
      tags: ['sweet'],
    });
    const neighborRecipe = await createRecipe(server, neighborCookie, {
      title: `${run}-book honey cake`,
      servings: 2,
      tags: ['sweet'],
    });
    const formula = await prisma.recipe.create({
      data: {
        householdId: homeId,
        moduleId: 'apothecary',
        title: `${run}-book honey salve`,
        servings: '1',
        prepMinutes: 5,
        cookMinutes: 5,
        tags: ['sweet'],
        ingredients: {
          create: [
            { position: 0, quantity: '1', unit: 'tbsp', name: 'honey salve' },
          ],
        },
        steps: { create: [{ position: 0, text: 'Warm the honey.' }] },
      },
    });

    const listed = await request(server)
      .get('/recipes')
      .query({ q: `${run}-book` })
      .set('Cookie', memberCookie);
    expect(ids(listed.body)).toEqual([own.id]);
    const tagged = await request(server)
      .get('/recipes')
      .query({ tag: 'sweet', maxTotalMinutes: 30 })
      .set('Cookie', memberCookie);
    expect(ids(tagged.body)).toContain(own.id);
    expect(ids(tagged.body)).not.toContain(formula.id);
    expect(ids(tagged.body)).not.toContain(neighborRecipe.id);

    for (const id of [formula.id, neighborRecipe.id]) {
      expect(
        (
          await request(server)
            .get(`/recipes/${id}`)
            .set('Cookie', memberCookie)
        ).status,
      ).toBe(404);
      expect(
        (
          await request(server)
            .patch(`/recipes/${id}`)
            .set('Cookie', memberCookie)
            .send({ title: `${run} taken over` })
        ).status,
      ).toBe(404);
      expect(
        (
          await request(server)
            .delete(`/recipes/${id}`)
            .set('Cookie', memberCookie)
        ).status,
      ).toBe(404);
    }

    const stored = await prisma.recipe.findUniqueOrThrow({
      where: { id: formula.id },
    });
    expect(stored.deletedAt).toBeNull();
    expect(stored.moduleId).toBe('apothecary');
    expect(stored.title).toBe(`${run}-book honey salve`);
    const stillThere = await request(server)
      .get(`/recipes/${neighborRecipe.id}`)
      .set('Cookie', neighborCookie);
    expect(stillThere.status).toBe(200);
    expect(stillThere.body).toMatchObject({
      householdId: otherId,
      moduleId: 'recipes',
    });

    const chosen = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({ title: `${run} other book`, servings: 1, moduleId: 'brewery' });
    expect(chosen.status).toBe(400);
    expect(chosen.body.message).toBe(
      'moduleId is assigned by the recipe service.',
    );
  });

  it('preserves fraction and decimal ingredient formats', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, memberCookie, {
      title: `${run} fraction broth`,
      servings: '2',
      ingredients: [
        { quantity: '1/3', unit: 'cup', name: 'wine' },
        { quantity: '0.5', unit: 'tsp', name: 'salt' },
        { quantity: '1 1/2', unit: 'cup', name: 'stock' },
      ],
    });
    expect(created.ingredients).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'wine',
          quantity: '0.333333',
          quantityDisplay: '1/3',
          quantityFormat: 'fraction',
          quantityNumerator: '1',
          quantityDenominator: '3',
        }),
        expect.objectContaining({
          name: 'salt',
          quantity: '0.5',
          quantityDisplay: '0.5',
          quantityFormat: 'decimal',
        }),
        expect.objectContaining({
          name: 'stock',
          quantity: '1.5',
          quantityDisplay: '1 1/2',
          quantityFormat: 'fraction',
          quantityNumerator: '3',
          quantityDenominator: '2',
        }),
      ]),
    );

    const stored = await prisma.recipeIngredient.findMany({
      where: { recipeId: created.id, deletedAt: null },
      orderBy: { position: 'asc' },
    });
    expect(stored[0]?.quantityFormat).toBe('FRACTION');
    expect(stored[0]?.quantityDisplay).toBe('1/3');
    expect(stored[0]?.quantityNumerator).toBe(1n);
    expect(stored[0]?.quantityDenominator).toBe(3n);
    expect(stored[1]?.quantityFormat).toBe('DECIMAL');
    expect(stored[1]?.quantityDisplay).toBe('0.5');
  });

  it('requires a session and the active household', async () => {
    const server = app.getHttpServer();
    const anonymous = await request(server).get('/recipes');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');
    const outsider = await request(server)
      .get('/recipes')
      .set('Cookie', outsiderCookie);
    expect(outsider.status).toBe(403);
    expect(outsider.body.message).toBe(
      'An active household membership is required.',
    );
    const mismatch = await request(server)
      .get('/recipes')
      .query({ householdId: otherId })
      .set('Cookie', memberCookie);
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );
  });
});

async function createRecipe(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<RecipeBody> {
  const response = await request(server)
    .post('/recipes')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as RecipeBody;
}

function ids(body: unknown): string[] {
  const recipes = (body as { recipes?: Array<{ id: string }> }).recipes;
  if (recipes === undefined) {
    throw new Error('Recipe list did not return recipes.');
  }
  return recipes.map((recipe) => recipe.id);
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
