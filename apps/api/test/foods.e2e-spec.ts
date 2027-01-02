import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { FoodRecord } from '@vita/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import {
  catalogFoods,
  createCatalogFood,
  deleteCatalogFoods,
} from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the food catalog database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the food catalog database tests.',
  );
}

const PASSWORD = 'catalog-member-password';
const KITCHEN = ['recipes', 'pantry', 'food-log'] as const;

describe('food catalog', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
  const nutrientCode = `P${run.toUpperCase()}`;
  let homeId = '';
  let otherId = '';
  let memberId = '';
  let neighborId = '';
  let outsiderId = '';
  let adminId = '';
  let memberCookie = '';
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

    const home = await households.create(`Food ${run} Home`);
    const other = await households.create(`Food ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `food-a-${run}`,
      displayName: 'Food member',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `food-b-${run}`,
      displayName: 'Food neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `food-o-${run}`,
      displayName: 'Food outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `food-admin-${run}`,
      displayName: 'Food admin',
      role: 'ADMIN',
      passwordHash,
    });
    memberId = member.id;
    neighborId = neighbor.id;
    outsiderId = outsider.id;
    adminId = admin.id;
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
    await prisma.instanceModule.updateMany({
      where: { moduleId: { in: [...KITCHEN] } },
      data: { enabled: true },
    });

    memberCookie = await login(app, member.username ?? '', PASSWORD);
    neighborCookie = await login(app, neighbor.username ?? '', PASSWORD);
    outsiderCookie = await login(app, outsider.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (app !== undefined) {
      const server = app.getHttpServer();
      for (const moduleId of KITCHEN) {
        await request(server)
          .patch(`/modules/${moduleId}`)
          .set('Cookie', adminCookie)
          .send({ enabled: true });
      }
    }
    if (prisma !== undefined) {
      await deleteCatalogFoods(prisma, {
        where: {
          OR: [
            {
              householdId: { in: [homeId, otherId].filter((id) => id !== '') },
            },
            { sourceId: { startsWith: `import-${run}` } },
          ],
        },
      });
      await prisma.nutrient.deleteMany({
        where: { code: { startsWith: nutrientCode } },
      });
      const userIds = [memberId, neighborId, outsiderId, adminId].filter(
        (id) => id !== '',
      );
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.household.deleteMany({
          where: { id: { in: householdIds } },
        });
      }
      await prisma.instanceModule.updateMany({
        where: { moduleId: { in: [...KITCHEN] } },
        data: { enabled: true },
      });
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('creates, reads, updates, and soft-deletes a custom food without requiring nutrition', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({
        name: '  Household vinegar  ',
        category: 'cleaning supplies',
        description: '',
      });

    expect(created.status).toBe(201);
    const food = created.body as FoodRecord;
    expect(food).toMatchObject({
      name: 'Household vinegar',
      description: null,
      category: 'cleaning supplies',
      brand: null,
      source: 'USER',
      householdId: homeId,
      createdById: memberId,
      nutrients: [],
      portions: [],
    });
    expect(food.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(food.sourceId).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(food)).not.toContain('edible');

    const read = await request(server)
      .get(`/foods/${food.id}`)
      .set('Cookie', memberCookie);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      id: food.id,
      category: 'cleaning supplies',
    });

    const updated = await request(server)
      .patch(`/foods/${food.id}`)
      .set('Cookie', memberCookie)
      .send({ brand: 'Pantry', category: 'herbs' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      brand: 'Pantry',
      category: 'herbs',
      nutrients: [],
    });

    const removed = await request(server)
      .delete(`/foods/${food.id}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(200);
    expect(removed.body).toMatchObject({
      id: food.id,
      name: 'Household vinegar',
    });

    const gone = await request(server)
      .get(`/foods/${food.id}`)
      .set('Cookie', memberCookie);
    expect(gone.status).toBe(404);
    expect(gone.body.message).toBe('Food was not found.');

    const again = await request(server)
      .delete(`/foods/${food.id}`)
      .set('Cookie', memberCookie);
    expect(again.status).toBe(404);

    const stored = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: food.id },
    });
    expect(stored.deletedAt).toBeInstanceOf(Date);
    expect(stored.source).toBe('USER');
  });

  it('stores nutrition and a volume portion, and keeps category free-form', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({
        name: 'Household honey',
        category: 'herbs',
        householdId: homeId,
        nutrients: [
          {
            code: nutrientCode,
            name: 'Energy',
            unit: 'kcal',
            amountPer100g: '304.000',
          },
        ],
        portions: [
          {
            description: '1 cup',
            gramWeight: '340',
            volumeAmount: '1',
            volumeUnit: 'cup',
          },
        ],
      });

    expect(created.status).toBe(201);
    const food = created.body as FoodRecord;
    expect(food.householdId).toBe(homeId);
    expect(food.category).toBe('herbs');
    expect(food.nutrients).toEqual([
      expect.objectContaining({
        code: nutrientCode,
        name: 'Energy',
        unit: 'kcal',
        amountPer100g: '304',
      }),
    ]);
    expect(food.portions).toEqual([
      expect.objectContaining({
        description: '1 cup',
        gramWeight: '340',
        volumeAmount: '1',
        volumeUnit: 'cup',
      }),
    ]);

    const cleared = await request(server)
      .patch(`/foods/${food.id}`)
      .set('Cookie', memberCookie)
      .send({ nutrients: [], portions: [] });
    expect(cleared.status).toBe(200);
    expect(cleared.body.nutrients).toEqual([]);
    expect(cleared.body.portions).toEqual([]);

    const reused = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({
        name: 'Honey again',
        nutrients: [{ code: nutrientCode, amountPer100g: 10 }],
      });
    expect(reused.status).toBe(201);
    expect(reused.body.nutrients[0]).toMatchObject({
      code: nutrientCode,
      name: 'Energy',
      unit: 'kcal',
      amountPer100g: '10',
    });
  });

  it('rejects edits and deletes of imported USDA, CNF, Open Food Facts, and Vita foods', async () => {
    const usda = await createCatalogFood(prisma, {
      data: {
        name: `Butter ${run}`,
        source: 'USDA_FDC',
        sourceId: `import-${run}-fdc`,
        category: 'Dairy',
      },
    });
    const cnf = await createCatalogFood(prisma, {
      data: {
        name: `CNF butter ${run}`,
        source: 'CNF',
        sourceId: `import-${run}-cnf`,
      },
    });
    const off = await createCatalogFood(prisma, {
      data: {
        name: `OFF butter ${run}`,
        source: 'OPEN_FOOD_FACTS',
        sourceId: `import-${run}-off`,
      },
    });
    const vita = await createCatalogFood(prisma, {
      data: {
        name: `Vita oil ${run}`,
        source: 'VITA',
        sourceId: `import-${run}-vita`,
      },
    });
    const server = app.getHttpServer();

    const read = await request(server)
      .get(`/foods/${usda.id}`)
      .set('Cookie', memberCookie);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      id: usda.id,
      source: 'USDA_FDC',
      householdId: null,
      category: 'Dairy',
      nutrients: [],
    });

    const update = await request(server)
      .patch(`/foods/${usda.id}`)
      .set('Cookie', memberCookie)
      .send({ name: 'Changed butter' });
    expect(update.status).toBe(403);
    expect(update.body.message).toBe(
      'Imported USDA_FDC foods cannot be changed.',
    );

    const remove = await request(server)
      .delete(`/foods/${usda.id}`)
      .set('Cookie', memberCookie);
    expect(remove.status).toBe(403);
    expect(remove.body.message).toBe(
      'Imported USDA_FDC foods cannot be deleted.',
    );

    const cnfRead = await request(server)
      .get(`/foods/${cnf.id}`)
      .set('Cookie', memberCookie);
    expect(cnfRead.status).toBe(200);
    expect(cnfRead.body).toMatchObject({
      id: cnf.id,
      source: 'CNF',
      householdId: null,
    });
    const offRead = await request(server)
      .get(`/foods/${off.id}`)
      .set('Cookie', memberCookie);
    expect(offRead.status).toBe(200);
    expect(offRead.body).toMatchObject({
      id: off.id,
      source: 'OPEN_FOOD_FACTS',
      householdId: null,
    });

    const cnfUpdate = await request(server)
      .patch(`/foods/${cnf.id}`)
      .set('Cookie', memberCookie)
      .send({ name: 'Changed CNF butter' });
    const cnfDelete = await request(server)
      .delete(`/foods/${cnf.id}`)
      .set('Cookie', memberCookie);
    expect(cnfUpdate.status).toBe(403);
    expect(cnfUpdate.body.message).toBe(
      'Imported CNF foods cannot be changed.',
    );
    expect(cnfDelete.status).toBe(403);
    expect(cnfDelete.body.message).toBe(
      'Imported CNF foods cannot be deleted.',
    );

    const offUpdate = await request(server)
      .patch(`/foods/${off.id}`)
      .set('Cookie', memberCookie)
      .send({ name: 'Changed OFF butter' });
    const offDelete = await request(server)
      .delete(`/foods/${off.id}`)
      .set('Cookie', memberCookie);
    expect(offUpdate.status).toBe(403);
    expect(offUpdate.body.message).toBe(
      'Imported OPEN_FOOD_FACTS foods cannot be changed.',
    );
    expect(offDelete.status).toBe(403);
    expect(offDelete.body.message).toBe(
      'Imported OPEN_FOOD_FACTS foods cannot be deleted.',
    );

    const vitaUpdate = await request(server)
      .patch(`/foods/${vita.id}`)
      .set('Cookie', memberCookie)
      .send({ name: 'Changed oil' });
    const vitaDelete = await request(server)
      .delete(`/foods/${vita.id}`)
      .set('Cookie', memberCookie);
    expect(vitaUpdate.status).toBe(403);
    expect(vitaUpdate.body.message).toBe(
      'Imported VITA foods cannot be changed.',
    );
    expect(vitaDelete.status).toBe(403);
    expect(vitaDelete.body.message).toBe(
      'Imported VITA foods cannot be deleted.',
    );

    const storedUsda = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: usda.id },
    });
    const storedCnf = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: cnf.id },
    });
    const storedOff = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: off.id },
    });
    const storedVita = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: vita.id },
    });
    expect(storedUsda.name).toBe(`Butter ${run}`);
    expect(storedUsda.deletedAt).toBeNull();
    expect(storedCnf.name).toBe(`CNF butter ${run}`);
    expect(storedCnf.deletedAt).toBeNull();
    expect(storedOff.name).toBe(`OFF butter ${run}`);
    expect(storedOff.deletedAt).toBeNull();
    expect(storedVita.name).toBe(`Vita oil ${run}`);
    expect(storedVita.deletedAt).toBeNull();
  });

  it('isolates custom foods by household and ignores a client household id', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `Secret herb ${run}`, category: 'apothecary herb' });
    expect(created.status).toBe(201);
    const food = created.body as FoodRecord;

    const hidden = await request(server)
      .get(`/foods/${food.id}`)
      .set('Cookie', neighborCookie);
    expect(hidden.status).toBe(404);
    expect(hidden.body.message).toBe('Food was not found.');
    expect(JSON.stringify(hidden.body)).not.toContain(`Secret herb ${run}`);

    const neighborUpdate = await request(server)
      .patch(`/foods/${food.id}`)
      .set('Cookie', neighborCookie)
      .send({ name: 'Stolen' });
    const neighborDelete = await request(server)
      .delete(`/foods/${food.id}`)
      .set('Cookie', neighborCookie);
    expect(neighborUpdate.status).toBe(404);
    expect(neighborDelete.status).toBe(404);

    const mismatch = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: 'Should not save', householdId: otherId });
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );
    const leaked = await catalogFoods(prisma).findFirst({
      where: { name: 'Should not save', householdId: otherId },
    });
    expect(leaked).toBeNull();

    const queryMismatch = await request(server)
      .get(`/foods/${food.id}`)
      .query({ householdId: otherId })
      .set('Cookie', memberCookie);
    expect(queryMismatch.status).toBe(403);
    expect(queryMismatch.body.message).toBe(
      'The household does not match the active household.',
    );

    const still = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: food.id },
    });
    expect(still.name).toBe(`Secret herb ${run}`);
    expect(still.householdId).toBe(homeId);
  });

  it('requires a session and an active household membership', async () => {
    const server = app.getHttpServer();
    const anonymous = await request(server).get(
      '/foods/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    );
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    const outsider = await request(server)
      .post('/foods')
      .set('Cookie', outsiderCookie)
      .send({ name: 'No household' });
    expect(outsider.status).toBe(403);
    expect(outsider.body.message).toBe(
      'An active household membership is required.',
    );
  });

  it('keeps catalog rows when every catalog consumer is disabled', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `Kept ${run}`, category: 'baking soda' });
    expect(created.status).toBe(201);
    const foodId = (created.body as FoodRecord).id;

    try {
      for (const moduleId of KITCHEN) {
        const disabled = await request(server)
          .patch(`/modules/${moduleId}`)
          .set('Cookie', adminCookie)
          .send({ enabled: false });
        expect(disabled.status).toBe(200);
      }

      const blocked = await request(server)
        .get(`/foods/${foodId}`)
        .set('Cookie', memberCookie);
      expect(blocked.status).toBe(404);
      expect(blocked.body.message).toBe('The food catalog is not available.');

      const stored = await catalogFoods(prisma).findUniqueOrThrow({
        where: { id: foodId },
      });
      expect(stored.deletedAt).toBeNull();
      expect(stored.name).toBe(`Kept ${run}`);

      const pantry = await request(server)
        .patch('/modules/pantry')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(pantry.status).toBe(200);
      const restored = await request(server)
        .get(`/foods/${foodId}`)
        .set('Cookie', memberCookie);
      expect(restored.status).toBe(200);
      expect(restored.body.name).toBe(`Kept ${run}`);
    } finally {
      for (const moduleId of KITCHEN) {
        await request(server)
          .patch(`/modules/${moduleId}`)
          .set('Cookie', adminCookie)
          .send({ enabled: true });
      }
    }
  });

  it('enforces source ownership and a unique source id in the database', async () => {
    const sourceId = `import-${run}-shared`;
    await createCatalogFood(prisma, {
      data: { name: `Shared ${run}`, source: 'VITA', sourceId },
    });
    await createCatalogFood(prisma, {
      data: { name: `Same id ${run}`, source: 'USDA_FDC', sourceId },
    });
    await expect(
      createCatalogFood(prisma, {
        data: { name: `Duplicate ${run}`, source: 'VITA', sourceId },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      createCatalogFood(prisma, {
        data: {
          name: `Owned import ${run}`,
          source: 'USDA_FDC',
          sourceId: `import-${run}-owned`,
          householdId: homeId,
        },
      }),
    ).rejects.toThrow(/ReferenceEntity_household_scope_check/);
    await expect(
      createCatalogFood(prisma, {
        data: {
          name: `Homeless custom ${run}`,
          source: 'USER',
          sourceId: `import-${run}-homeless`,
        },
      }),
    ).rejects.toThrow(/ReferenceEntity_household_scope_check/);
  });

  it('rejects a custom food that pretends to be an import', async () => {
    const response = await request(app.getHttpServer())
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: 'Not imported', source: 'USDA_FDC' });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      'Custom foods are created with source USER.',
    );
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
