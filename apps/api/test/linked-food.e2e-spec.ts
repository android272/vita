import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { LinkedFoodService } from '../src/catalog/linked-food.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { createCatalogFood, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the linked food database tests.',
  );
}
const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the linked food database tests.',
  );
}

const PASSWORD = 'linked-food-password';
const KITCHEN = ['recipes', 'pantry', 'food-log'] as const;

describe('linked foods', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let linkedFoods: LinkedFoodService;
  const run = crypto.randomUUID().slice(0, 8);
  let householdId = '';
  let memberCookie = '';
  let adminCookie = '';
  let usdaFoodId = '';
  let cnfFoodId = '';
  let caloriesId = '';
  let proteinId = '';
  let vitaminId = '';
  const userIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const household = await households.create(`Linked ${run}`);
    householdId = household.id;
    const member = await users.create({
      username: `linked-member-${run}`,
      displayName: 'Linked member',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `linked-admin-${run}`,
      displayName: 'Linked admin',
      role: 'ADMIN',
      passwordHash,
    });
    userIds.push(member.id, admin.id);
    await households.addMember({
      userId: member.id,
      householdId,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: admin.id,
      householdId,
      role: 'ADMIN',
    });

    const calories = await prisma.nutrient.create({
      data: { code: `LCAL${run}`, name: 'Calories', unit: 'kcal' },
    });
    const protein = await prisma.nutrient.create({
      data: { code: `LPRO${run}`, name: 'Protein', unit: 'g' },
    });
    const vitamin = await prisma.nutrient.create({
      data: { code: `LVIT${run}`, name: 'Vitamin C', unit: 'mg' },
    });
    caloriesId = calories.id;
    proteinId = protein.id;
    vitaminId = vitamin.id;

    const usda = await createCatalogFood(prisma, {
      data: {
        name: 'Potato, raw',
        source: 'USDA_FDC',
        sourceId: `usda-potato-${run}`,
        sourceDataset: 'foundation_food',
        category: 'Vegetables',
        householdId: null,
        nutrients: {
          create: [
            { nutrientId: caloriesId, amountPer100g: '0' },
            { nutrientId: proteinId, amountPer100g: '2.0' },
          ],
        },
        portions: {
          create: [
            {
              position: 0,
              description: '1 cup',
              gramWeight: '150',
              volumeAmount: '1',
              volumeUnit: 'cup',
            },
          ],
        },
      },
    });
    const cnf = await createCatalogFood(prisma, {
      data: {
        name: 'Potato, raw, flesh and skin',
        source: 'CNF',
        sourceId: `cnf-potato-${run}`,
        category: 'Vegetables',
        householdId: null,
        nutrients: {
          create: [
            { nutrientId: caloriesId, amountPer100g: '77' },
            { nutrientId: proteinId, amountPer100g: '2.1' },
            { nutrientId: vitaminId, amountPer100g: '19.7' },
          ],
        },
        portions: {
          create: [
            {
              position: 0,
              description: '1 cup',
              gramWeight: '160',
            },
            {
              position: 1,
              description: '1 potato',
              gramWeight: '213',
            },
          ],
        },
      },
    });
    usdaFoodId = usda.id;
    cnfFoodId = cnf.id;
    await prisma.instanceSetting.deleteMany({
      where: {
        key: {
          in: [
            'nutrition.linkedFoodSourcePriority',
            'nutrition.linkedFoodWithdrawnSources',
            'nutrition.linkedFoodRebuildStatus',
            'nutrition.linkedFoodRebuildPending',
          ],
        },
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    linkedFoods = app.get(LinkedFoodService);
    await prisma.instanceModule.updateMany({
      where: { moduleId: { in: [...KITCHEN] } },
      data: { enabled: true },
    });
    memberCookie = await login(app, member.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      await prisma.linkedFoodNutrient.deleteMany({
        where: { suppliedFoodId: { in: [usdaFoodId, cnfFoodId] } },
      });
      await prisma.linkedFoodPortion.deleteMany({
        where: { suppliedFoodId: { in: [usdaFoodId, cnfFoodId] } },
      });
      const memberships = await prisma.linkedFoodMember.findMany({
        where: { foodId: { in: [usdaFoodId, cnfFoodId] } },
        select: { linkedFoodId: true },
      });
      await prisma.linkedFoodMember.deleteMany({
        where: { foodId: { in: [usdaFoodId, cnfFoodId] } },
      });
      await prisma.linkedFood.deleteMany({
        where: {
          id: { in: memberships.map((member) => member.linkedFoodId) },
        },
      });
      await prisma.instanceSetting.deleteMany({
        where: {
          key: {
            in: [
              'nutrition.linkedFoodSourcePriority',
              'nutrition.linkedFoodWithdrawnSources',
              'nutrition.linkedFoodRebuildStatus',
              'nutrition.linkedFoodRebuildPending',
            ],
          },
        },
      });
      await deleteCatalogFoods(prisma, {
        where: { id: { in: [usdaFoodId, cnfFoodId] } },
      });
      await prisma.nutrient.deleteMany({
        where: { id: { in: [caloriesId, proteinId, vitaminId] } },
      });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.householdMember.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      if (householdId !== '') {
        await prisma.household.deleteMany({ where: { id: householdId } });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('combines USDA and CNF nutrients, keeps zero, and records provenance', async () => {
    const linked = await linkedFoods.link([usdaFoodId, cnfFoodId]);
    const again = await linkedFoods.link([usdaFoodId, cnfFoodId]);
    expect(again.linkedFoodId).toBe(linked.linkedFoodId);
    expect(again.created).toBe(false);

    const response = await request(app.getHttpServer())
      .get(`/foods/${linked.linkedFoodId}`)
      .set('Cookie', memberCookie);
    expect(response.status).toBe(200);
    expect(response.body.source).toBe('LINKED');
    const calories = response.body.nutrients.find(
      (row: { code: string }) => row.code === `LCAL${run}`,
    );
    const vitamin = response.body.nutrients.find(
      (row: { code: string }) => row.code === `LVIT${run}`,
    );
    expect(calories.amountPer100g).toBe('0');
    expect(calories.suppliedBySource).toBe('USDA_FDC');
    expect(calories.suppliedByFoodId).toBe(usdaFoodId);
    expect(vitamin.suppliedBySource).toBe('CNF');
    expect(
      response.body.portions.map(
        (row: { description: string }) => row.description,
      ),
    ).toEqual(['1 cup', '1 potato']);

    const source = await request(app.getHttpServer())
      .get(`/foods/${usdaFoodId}`)
      .set('Cookie', memberCookie);
    expect(source.body.source).toBe('USDA_FDC');
    expect(source.body.nutrients).toHaveLength(2);
  });

  it('rebuilds idempotently and lets a member read the combined food', async () => {
    const linked = await linkedFoods.link([usdaFoodId, cnfFoodId]);
    const first = await linkedFoods.rebuild(linked.linkedFoodId);
    const nutrients = await prisma.linkedFoodNutrient.findMany({
      where: { linkedFoodId: linked.linkedFoodId },
      orderBy: { nutrientId: 'asc' },
    });
    const second = await linkedFoods.rebuild(linked.linkedFoodId);
    expect(second.unchangedCount).toBe(1);
    const again = await prisma.linkedFoodNutrient.findMany({
      where: { linkedFoodId: linked.linkedFoodId },
      orderBy: { nutrientId: 'asc' },
    });
    expect(again.map((row) => row.id)).toEqual(nutrients.map((row) => row.id));
    expect(first.linkedFoodCount).toBe(1);

    const forbidden = await request(app.getHttpServer())
      .post('/nutrition/linked-foods/rebuild')
      .set('Cookie', memberCookie)
      .send({});
    expect(forbidden.status).toBe(403);
  });

  it('withdraws CNF, then restores it', async () => {
    const linked = await linkedFoods.link([usdaFoodId, cnfFoodId]);
    await linkedFoods.withdrawSource('CNF', {
      actor: { userId: null, kind: 'SYSTEM', process: 'test' },
      context: 'AUTOMATED',
    });
    const withdrawn = await request(app.getHttpServer())
      .get(`/foods/${linked.linkedFoodId}`)
      .set('Cookie', memberCookie);
    expect(
      withdrawn.body.nutrients.some(
        (row: { code: string }) => row.code === `LVIT${run}`,
      ),
    ).toBe(false);
    await linkedFoods.restoreSource('CNF', {
      actor: { userId: null, kind: 'SYSTEM', process: 'test' },
      context: 'AUTOMATED',
    });
    const restored = await request(app.getHttpServer())
      .get(`/foods/${linked.linkedFoodId}`)
      .set('Cookie', memberCookie);
    expect(
      restored.body.nutrients.some(
        (row: { code: string }) => row.code === `LVIT${run}`,
      ),
    ).toBe(true);
  });

  it('lets a recipe store a combined food id', async () => {
    const linked = await linkedFoods.link([usdaFoodId, cnfFoodId]);
    const created = await request(app.getHttpServer())
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({
        title: `Linked potato ${run}`,
        servings: 1,
        ingredients: [
          {
            foodId: linked.linkedFoodId,
            quantity: '100',
            unit: 'g',
            name: 'potato',
          },
        ],
      });
    expect(created.status).toBe(201);
    expect(created.body.ingredients[0].foodId).toBe(linked.linkedFoodId);
    const nutrition = await request(app.getHttpServer())
      .get(`/recipes/${created.body.id}/nutrition`)
      .set('Cookie', memberCookie);
    expect(nutrition.status).toBe(200);
    await request(app.getHttpServer())
      .delete(`/recipes/${created.body.id}`)
      .set('Cookie', memberCookie);
  });

  it('rejects a member changing priority', async () => {
    const response = await request(app.getHttpServer())
      .put('/nutrition/linked-foods/priority')
      .set('Cookie', memberCookie)
      .send({ priority: ['CNF', 'USDA_FDC', 'OPEN_FOOD_FACTS'] });
    expect(response.status).toBe(403);
    const admin = await request(app.getHttpServer())
      .get('/nutrition/linked-foods')
      .set('Cookie', adminCookie);
    expect(admin.status).toBe(200);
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
  const separator = match.indexOf(';');
  return separator === -1 ? match : match.slice(0, separator);
}
