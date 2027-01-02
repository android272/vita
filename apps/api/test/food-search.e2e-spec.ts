import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { FoodRecord, FoodSearchPage } from '@vita/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { foodSourceSearchRank } from '../src/catalog/food-search-rank.js';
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
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the food search database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the food search database tests.',
  );
}

const PASSWORD = 'catalog-search-password';
const KITCHEN = ['recipes', 'pantry', 'food-log'] as const;
const FIXTURE_COUNT = 600;
const GROUPS = [
  'Chicken',
  'Beef',
  'Milk',
  'Apple',
  'Oat',
  'Rice',
  'Bean',
  'Tomato',
  'Honey',
  'Onion',
  'Garlic',
  'Vinegar',
] as const;
const FORMS = [
  'raw',
  'cooked',
  'breast',
  'broth',
  'whole',
  'powder',
  'juice',
  'dried',
] as const;

describe('food search', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
  const token = {
    equal: crypto.randomUUID().slice(0, 8),
    garlic: crypto.randomUUID().slice(0, 8),
    chicken: crypto.randomUUID().slice(0, 8),
    apple: crypto.randomUUID().slice(0, 8),
    sauce: crypto.randomUUID().slice(0, 8),
    oat: crypto.randomUUID().slice(0, 8),
    secret: crypto.randomUUID().slice(0, 8),
    honey: crypto.randomUUID().slice(0, 8),
    kept: crypto.randomUUID().slice(0, 8),
    gone: crypto.randomUUID().slice(0, 8),
    renamed: crypto.randomUUID().slice(0, 8),
    imported: crypto.randomUUID().slice(0, 8),
  };
  const nutrientCode = `S${run.toUpperCase()}`;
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
  let equalUserId = '';
  let equalVitaId = '';
  let equalUsdaId = '';
  let exactGarlicId = '';
  let powderGarlicId = '';
  let chickenId = '';
  let appleId = '';
  let sauceId = '';
  const oatIds: string[] = [];
  let oatUserId = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);

    const home = await households.create(`Search ${run} Home`);
    const other = await households.create(`Search ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `search-a-${run}`,
      displayName: 'Search member',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `search-b-${run}`,
      displayName: 'Search neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `search-o-${run}`,
      displayName: 'Search outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `search-admin-${run}`,
      displayName: 'Search admin',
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

    await catalogFoods(prisma).createMany({
      data: Array.from({ length: FIXTURE_COUNT }, (_, index) => ({
        name: `${GROUPS[index % GROUPS.length]}, ${FORMS[index % FORMS.length]}, bulk ${run} ${index}`,
        description:
          index % 17 === 0
            ? `Prepared with ${GROUPS[index % GROUPS.length]} and bulk ${run}`
            : null,
        brand: index % 23 === 0 ? `Mill ${run}` : null,
        category: index % 11 === 0 ? 'staple' : null,
        source: 'USDA_FDC',
        sourceId: `search-${run}-${index}`,
      })),
    });

    const equalName = `Equal${token.equal}`;
    const equalUser = await createCatalogFood(prisma, {
      data: {
        name: equalName,
        source: 'USER',
        sourceId: `search-${run}-equal-user`,
        householdId: home.id,
        createdById: member.id,
      },
    });
    const equalVita = await createCatalogFood(prisma, {
      data: {
        name: equalName,
        source: 'VITA',
        sourceId: `search-${run}-equal-vita`,
      },
    });
    const equalUsda = await createCatalogFood(prisma, {
      data: {
        name: equalName,
        source: 'USDA_FDC',
        sourceId: `search-${run}-equal-usda`,
      },
    });
    equalUserId = equalUser.id;
    equalVitaId = equalVita.id;
    equalUsdaId = equalUsda.id;

    const exactGarlic = await createCatalogFood(prisma, {
      data: {
        name: `Garlic${token.garlic}`,
        source: 'USDA_FDC',
        sourceId: `search-${run}-garlic-exact`,
        category: 'produce',
      },
    });
    const powderGarlic = await createCatalogFood(prisma, {
      data: {
        name: `Garlic${token.garlic} powder`,
        source: 'USER',
        sourceId: `search-${run}-garlic-powder`,
        householdId: home.id,
        createdById: member.id,
        category: 'produce',
      },
    });
    exactGarlicId = exactGarlic.id;
    powderGarlicId = powderGarlic.id;

    const chicken = await createCatalogFood(prisma, {
      data: {
        name: `Chicken${token.chicken}`,
        description: 'Boneless breast, raw',
        source: 'USDA_FDC',
        sourceId: `search-${run}-chicken`,
      },
    });
    const apple = await createCatalogFood(prisma, {
      data: {
        name: `Apple${token.apple} juice`,
        source: 'USDA_FDC',
        sourceId: `search-${run}-apple`,
      },
    });
    const sauce = await createCatalogFood(prisma, {
      data: {
        name: `Sauce${token.sauce}`,
        description: `simmered with rosemary${token.sauce}`,
        brand: `Brand${token.sauce}`,
        source: 'VITA',
        sourceId: `search-${run}-sauce`,
      },
    });
    chickenId = chicken.id;
    appleId = apple.id;
    sauceId = sauce.id;

    await createCatalogFood(prisma, {
      data: {
        name: `Maple${token.imported}`,
        source: 'CNF',
        sourceId: `search-${run}-cnf`,
      },
    });
    await createCatalogFood(prisma, {
      data: {
        name: `Maple${token.imported}`,
        source: 'OPEN_FOOD_FACTS',
        sourceId: `search-${run}-off`,
      },
    });

    for (let index = 1; index <= 5; index += 1) {
      const oat = await createCatalogFood(prisma, {
        data: {
          name: `Oat${token.oat} 0${index}`,
          source: 'USDA_FDC',
          sourceId: `search-${run}-oat-${index}`,
        },
      });
      oatIds.push(oat.id);
    }
    const oatUser = await createCatalogFood(prisma, {
      data: {
        name: `Oat${token.oat} custom`,
        source: 'USER',
        sourceId: `search-${run}-oat-user`,
        householdId: home.id,
        createdById: member.id,
      },
    });
    oatUserId = oatUser.id;
    await createCatalogFood(prisma, {
      data: {
        name: `Secret${token.secret}`,
        source: 'USER',
        sourceId: `search-${run}-secret`,
        householdId: other.id,
        createdById: neighbor.id,
      },
    });

    await prisma.$executeRawUnsafe('ANALYZE "ReferenceEntity"');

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
  }, 60_000);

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
            { sourceId: { startsWith: `search-${run}` } },
          ],
        },
      });
      await prisma.nutrient.deleteMany({
        where: { code: nutrientCode },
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

  it('returns relevant foods, including nutrition, description, and brand', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({
        name: `Honey${token.honey}`,
        category: 'herbs',
        nutrients: [
          {
            code: nutrientCode,
            name: 'Energy',
            unit: 'kcal',
            amountPer100g: '304',
          },
        ],
        portions: [{ description: '1 cup', gramWeight: '340' }],
      });
    expect(created.status).toBe(201);
    const honey = created.body as FoodRecord;

    const chicken = await search(memberCookie, {
      q: `Chicken${token.chicken}`,
    });
    expect(chicken.status).toBe(200);
    const chickenPage = chicken.body as FoodSearchPage;
    expect(chickenPage.foods.map((food) => food.id)).toContain(chickenId);
    expect(chickenPage.foods.map((food) => food.id)).not.toContain(appleId);
    expect(chickenPage.query).toBe(`Chicken${token.chicken}`);
    expect(chickenPage.source).toBeNull();

    const herb = await search(memberCookie, { q: `rosemary${token.sauce}` });
    expect(herb.status).toBe(200);
    const sauce = (herb.body as FoodSearchPage).foods.find(
      (food) => food.id === sauceId,
    );
    expect(sauce).toMatchObject({
      name: `Sauce${token.sauce}`,
      description: `simmered with rosemary${token.sauce}`,
      brand: `Brand${token.sauce}`,
      source: 'VITA',
    });

    const brand = await search(memberCookie, { q: `Brand${token.sauce}` });
    expect(
      (brand.body as FoodSearchPage).foods.map((food) => food.id),
    ).toContain(sauceId);

    const typo = await search(memberCookie, { q: `Chikn${token.chicken}` });
    expect(typo.status).toBe(200);
    expect(
      (typo.body as FoodSearchPage).foods.map((food) => food.id),
    ).toContain(chickenId);

    const honeyPage = await search(memberCookie, { q: `Honey${token.honey}` });
    const found = (honeyPage.body as FoodSearchPage).foods.find(
      (food) => food.id === honey.id,
    );
    expect(found).toMatchObject({
      source: 'USER',
      householdId: homeId,
      category: 'herbs',
      nutrients: [
        expect.objectContaining({
          code: nutrientCode,
          amountPer100g: '304',
        }),
      ],
      portions: [expect.objectContaining({ gramWeight: '340' })],
    });

    const renamed = await request(server)
      .patch(`/foods/${honey.id}`)
      .set('Cookie', memberCookie)
      .send({ name: `Renamed${token.renamed}` });
    expect(renamed.status).toBe(200);
    const afterRename = await search(memberCookie, {
      q: `Renamed${token.renamed}`,
    });
    expect(
      (afterRename.body as FoodSearchPage).foods.map((food) => food.id),
    ).toContain(honey.id);
    const oldName = await search(memberCookie, { q: `Honey${token.honey}` });
    expect(
      (oldName.body as FoodSearchPage).foods.map((food) => food.id),
    ).not.toContain(honey.id);
  });

  it('ranks USER and VITA above USDA for an equal name', async () => {
    const response = await search(memberCookie, { q: `Equal${token.equal}` });
    expect(response.status).toBe(200);
    const page = response.body as FoodSearchPage;
    const ranked = [
      { id: equalUserId, source: 'USER' as const },
      { id: equalVitaId, source: 'VITA' as const },
      { id: equalUsdaId, source: 'USDA_FDC' as const },
    ].sort((left, right) => {
      const source =
        foodSourceSearchRank(left.source) - foodSourceSearchRank(right.source);
      if (source !== 0) {
        return source;
      }
      return left.id.localeCompare(right.id);
    });
    expect(page.total).toBe(3);
    expect(page.foods.map((food) => food.id)).toEqual(
      ranked.map((food) => food.id),
    );
    expect(page.foods.map((food) => food.source)).toEqual(
      ranked.map((food) => food.source),
    );
    expect(page.foods[2]?.source).toBe('USDA_FDC');
  });

  it('lets an exact imported name beat a weaker custom match', async () => {
    const response = await search(memberCookie, { q: `Garlic${token.garlic}` });
    expect(response.status).toBe(200);
    const ids = (response.body as FoodSearchPage).foods.map((food) => food.id);
    expect(ids.indexOf(exactGarlicId)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(exactGarlicId)).toBeLessThan(
      ids.indexOf(powderGarlicId),
    );
  });

  it('paginates and filters by source', async () => {
    const first = await search(memberCookie, {
      q: `Oat${token.oat}`,
      source: 'USDA_FDC',
      limit: 2,
      offset: 0,
    });
    const second = await search(memberCookie, {
      q: `Oat${token.oat}`,
      source: 'USDA_FDC',
      limit: 2,
      offset: 2,
    });
    const third = await search(memberCookie, {
      q: `Oat${token.oat}`,
      source: 'USDA_FDC',
      limit: 2,
      offset: 4,
    });
    const past = await search(memberCookie, {
      q: `Oat${token.oat}`,
      source: 'USDA_FDC',
      limit: 2,
      offset: 6,
    });
    expect(first.status).toBe(200);
    const firstPage = first.body as FoodSearchPage;
    const secondPage = second.body as FoodSearchPage;
    const thirdPage = third.body as FoodSearchPage;
    const pastPage = past.body as FoodSearchPage;
    expect(firstPage).toMatchObject({
      query: `Oat${token.oat}`,
      source: 'USDA_FDC',
      limit: 2,
      offset: 0,
      total: 5,
    });
    expect(secondPage.total).toBe(5);
    expect(thirdPage.total).toBe(5);
    expect(pastPage.foods).toEqual([]);
    expect(pastPage.total).toBe(5);
    const ids = [
      ...firstPage.foods,
      ...secondPage.foods,
      ...thirdPage.foods,
    ].map((food) => food.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids)).toEqual(new Set(oatIds));
    expect(firstPage.foods.every((food) => food.source === 'USDA_FDC')).toBe(
      true,
    );

    const custom = await search(memberCookie, {
      q: `Oat${token.oat}`,
      source: 'USER',
    });
    const customPage = custom.body as FoodSearchPage;
    expect(customPage.total).toBe(1);
    expect(customPage.foods.map((food) => food.id)).toEqual([oatUserId]);

    const vita = await search(memberCookie, {
      q: `Oat${token.oat}`,
      source: 'VITA',
    });
    expect((vita.body as FoodSearchPage).total).toBe(0);
    expect((vita.body as FoodSearchPage).foods).toEqual([]);

    const again = await search(memberCookie, {
      q: `Oat${token.oat}`,
      source: 'USDA_FDC',
      limit: 2,
      offset: 0,
    });
    expect((again.body as FoodSearchPage).foods.map((food) => food.id)).toEqual(
      firstPage.foods.map((food) => food.id),
    );
  });

  it('finds CNF and Open Food Facts foods and respects the source filter', async () => {
    const all = await search(memberCookie, { q: `Maple${token.imported}` });
    expect(all.status).toBe(200);
    const allPage = all.body as FoodSearchPage;
    expect(allPage.total).toBe(2);
    expect(allPage.foods.map((food) => food.source).sort()).toEqual([
      'CNF',
      'OPEN_FOOD_FACTS',
    ]);

    const cnf = await search(memberCookie, {
      q: `Maple${token.imported}`,
      source: 'CNF',
    });
    const cnfPage = cnf.body as FoodSearchPage;
    expect(cnfPage.total).toBe(1);
    expect(cnfPage.foods[0]).toMatchObject({
      name: `Maple${token.imported}`,
      source: 'CNF',
      householdId: null,
    });

    const off = await search(memberCookie, {
      q: `Maple${token.imported}`,
      source: 'OPEN_FOOD_FACTS',
    });
    const offPage = off.body as FoodSearchPage;
    expect(offPage.total).toBe(1);
    expect(offPage.foods[0]).toMatchObject({
      name: `Maple${token.imported}`,
      source: 'OPEN_FOOD_FACTS',
      householdId: null,
    });

    const usda = await search(memberCookie, {
      q: `Maple${token.imported}`,
      source: 'USDA_FDC',
    });
    expect((usda.body as FoodSearchPage).total).toBe(0);
  });

  it('hides another household and a soft-deleted custom food', async () => {
    const hidden = await search(memberCookie, { q: `Secret${token.secret}` });
    expect(hidden.status).toBe(200);
    const hiddenPage = hidden.body as FoodSearchPage;
    expect(hiddenPage.total).toBe(0);
    expect(hiddenPage.foods).toEqual([]);
    expect(JSON.stringify(hiddenPage.foods)).not.toContain(
      `Secret${token.secret}`,
    );

    const neighbor = await search(neighborCookie, {
      q: `Secret${token.secret}`,
    });
    expect(neighbor.status).toBe(200);
    const neighborPage = neighbor.body as FoodSearchPage;
    expect(neighborPage.total).toBe(1);
    expect(neighborPage.foods[0]).toMatchObject({
      name: `Secret${token.secret}`,
      source: 'USER',
      householdId: otherId,
    });
    expect(neighborPage.foods.map((food) => food.id)).not.toContain(oatUserId);

    const server = app.getHttpServer();
    const created = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `Gone${token.gone}` });
    expect(created.status).toBe(201);
    const food = created.body as FoodRecord;
    const visible = await search(memberCookie, { q: `Gone${token.gone}` });
    expect(
      (visible.body as FoodSearchPage).foods.map((row) => row.id),
    ).toContain(food.id);
    const removed = await request(server)
      .delete(`/foods/${food.id}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(200);
    const after = await search(memberCookie, { q: `Gone${token.gone}` });
    expect((after.body as FoodSearchPage).total).toBe(0);

    const mismatch = await request(server)
      .get('/foods')
      .query({ q: `Equal${token.equal}`, householdId: otherId })
      .set('Cookie', memberCookie);
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );
  });

  it('rejects a bad query and requires a session and a household', async () => {
    const server = app.getHttpServer();
    const missing = await request(server)
      .get('/foods')
      .set('Cookie', memberCookie);
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe('Search query is required.');

    const source = await search(memberCookie, { q: 'milk', source: 'usda' });
    expect(source.status).toBe(400);
    expect(source.body.message).toBe(
      'Source must be USDA_FDC, CNF, OPEN_FOOD_FACTS, VITA, or USER.',
    );

    const limit = await search(memberCookie, { q: 'milk', limit: 0 });
    expect(limit.status).toBe(400);
    expect(limit.body.message).toBe('Limit must be between 1 and 50.');

    const anonymous = await request(server).get('/foods').query({ q: 'milk' });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    const outsider = await search(outsiderCookie, { q: 'milk' });
    expect(outsider.status).toBe(403);
    expect(outsider.body.message).toBe(
      'An active household membership is required.',
    );
  });

  it('keeps rows when every catalog consumer is disabled', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `Kept${token.kept}` });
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
      const blocked = await search(memberCookie, { q: `Kept${token.kept}` });
      expect(blocked.status).toBe(404);
      expect(blocked.body.message).toBe('The food catalog is not available.');
      const stored = await catalogFoods(prisma).findUniqueOrThrow({
        where: { id: foodId },
      });
      expect(stored.deletedAt).toBeNull();
    } finally {
      for (const moduleId of KITCHEN) {
        await request(server)
          .patch(`/modules/${moduleId}`)
          .set('Cookie', adminCookie)
          .send({ enabled: true });
      }
    }
  });

  it('measures search on the fixture and uses the search indexes', async () => {
    const extensions = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'
    `;
    expect(extensions.map((row) => row.extname)).toEqual(['pg_trgm']);
    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname
      FROM pg_indexes
      WHERE indexname IN ('ReferenceEntity_canonicalName_trgm_idx', 'ReferenceEntity_searchVector_idx')
      ORDER BY indexname
    `;
    expect(indexes.map((row) => row.indexname)).toEqual([
      'ReferenceEntity_canonicalName_trgm_idx',
      'ReferenceEntity_searchVector_idx',
    ]);
    const triggers = await prisma.$queryRaw<Array<{ tgname: string }>>`
      SELECT tgname
      FROM pg_trigger
      WHERE tgname = 'reference_entity_search_vector' AND NOT tgisinternal
    `;
    expect(triggers).toHaveLength(1);

    const warmup = await search(memberCookie, {
      q: `bulk ${run}`,
      limit: 20,
    });
    expect(warmup.status).toBe(200);
    expect((warmup.body as FoodSearchPage).total).toBe(FIXTURE_COUNT);
    expect((warmup.body as FoodSearchPage).foods).toHaveLength(20);

    const samples: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      const started = performance.now();
      const response = await search(memberCookie, {
        q: `bulk ${run}`,
        limit: 20,
      });
      samples.push(performance.now() - started);
      expect(response.status).toBe(200);
      expect((response.body as FoodSearchPage).total).toBe(FIXTURE_COUNT);
      expect((response.body as FoodSearchPage).foods).toHaveLength(20);
    }
    const ordered = [...samples].sort((left, right) => left - right);
    const min = ordered[0] ?? 0;
    const median = ordered[Math.floor(ordered.length / 2)] ?? 0;
    const max = ordered[ordered.length - 1] ?? 0;
    console.info(
      `food search fixture response ms: ${samples
        .map((sample) => sample.toFixed(1))
        .join(
          ', ',
        )} min=${min.toFixed(1)} median=${median.toFixed(1)} max=${max.toFixed(1)} rows=${FIXTURE_COUNT} matches=${FIXTURE_COUNT}`,
    );
    expect(max).toBeLessThan(500);
  });

  function search(
    cookie: string,
    query: {
      q: string;
      source?: string;
      limit?: number;
      offset?: number;
    },
  ) {
    return request(app.getHttpServer())
      .get('/foods')
      .query(query)
      .set('Cookie', cookie);
  }
});

function login(
  app: INestApplication,
  username: string,
  password: string,
): Promise<string> {
  return request(app.getHttpServer())
    .post('/auth/login')
    .send({ identifier: username, password })
    .then((response) => {
      expect(response.status).toBe(200);
      return sessionCookie(response.headers['set-cookie']);
    });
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
