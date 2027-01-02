import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  PantryConsumeResponse,
  PantryItemListResponse,
  PantryItemResponse,
  PantryLocationListResponse,
  PantryLocationResponse,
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
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the pantry database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the pantry database tests.',
  );
}

const PASSWORD = 'pantry-member-password';

describe('pantry', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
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
    const home = await households.create(`Pantry ${run} Home`);
    const other = await households.create(`Pantry ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `pantry-a-${run}`,
      displayName: 'Pantry member',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `pantry-n-${run}`,
      displayName: 'Pantry neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `pantry-o-${run}`,
      displayName: 'Pantry outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `pantry-admin-${run}`,
      displayName: 'Pantry admin',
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
      where: { moduleId: 'pantry' },
      data: { enabled: true },
    });
    memberCookie = await login(app, member.username ?? '', PASSWORD);
    neighborCookie = await login(app, neighbor.username ?? '', PASSWORD);
    outsiderCookie = await login(app, outsider.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (app !== undefined && adminCookie !== '') {
      await request(app.getHttpServer())
        .patch('/modules/pantry')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
    }
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.pantryItem.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.pantryLocation.updateMany({
          where: { householdId: { in: householdIds } },
          data: { parentId: null },
        });
        await prisma.pantryLocation.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await deleteCatalogFoods(prisma, {
          where: { householdId: { in: householdIds } },
        });
      }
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
      if (householdIds.length > 0) {
        await prisma.household.deleteMany({
          where: { id: { in: householdIds } },
        });
      }
      await prisma.instanceModule.updateMany({
        where: { moduleId: 'pantry' },
        data: { enabled: true },
      });
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('lists pantry in GET /modules and keeps stock when the module is disabled', async () => {
    const server = app.getHttpServer();
    const listed = await request(server).get('/modules');
    expect(listed.status).toBe(200);
    const pantry = (
      listed.body as Array<{
        id: string;
        enabled: boolean;
        permissions: string[];
        routes?: Array<{ path: string }>;
      }>
    ).find((module) => module.id === 'pantry');
    expect(pantry).toMatchObject({
      enabled: true,
      permissions: ['pantry:read', 'pantry:write'],
    });
    expect(pantry?.routes?.map((route) => route.path)).toEqual([
      '/pantry',
      '/pantry/items/:id',
    ]);

    const locations = await locationList(server, memberCookie);
    const pantryLocation = requiredLocation(locations, 'Pantry');
    const created = await createItem(server, memberCookie, {
      name: `${run} kept`,
      quantity: '1',
      unit: 'each',
      locationId: pantryLocation.id,
    });
    const disable = await request(server)
      .patch('/modules/pantry')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disable.status).toBe(200);
    try {
      const closed = await request(server)
        .get('/pantry/items')
        .set('Cookie', memberCookie);
      expect(closed.status).toBe(404);
      expect(closed.body.message).toBe('Module pantry is disabled.');
      const stored = await prisma.pantryItem.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(stored.deletedAt).toBeNull();
      expect(stored.quantity.toString()).toMatch(/^1(\.0+)?$/);
    } finally {
      const enable = await request(server)
        .patch('/modules/pantry')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(enable.status).toBe(200);
    }
  });

  it('seeds editable locations, nests them, and rejects cycles', async () => {
    const server = app.getHttpServer();
    const first = await locationList(server, memberCookie);
    expect(first.locations.map((location) => location.name)).toEqual([
      'Pantry',
      'Fridge',
      'Freezer',
    ]);
    const again = await locationList(server, memberCookie);
    expect(again.locations.map((location) => location.id)).toEqual(
      first.locations.map((location) => location.id),
    );

    const pantryLocation = requiredLocation(first, 'Pantry');
    const renamed = await request(server)
      .patch(`/pantry/locations/${pantryLocation.id}`)
      .set('Cookie', memberCookie)
      .send({ name: 'Kitchen Pantry', sortOrder: 5 });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({
      name: 'Kitchen Pantry',
      sortOrder: 5,
    });

    const garage = await createLocation(server, memberCookie, {
      name: 'Garage',
      sortOrder: 6,
    });
    const chest = await createLocation(server, memberCookie, {
      name: 'Chest Freezer',
      parentId: garage.id,
      sortOrder: 0,
    });
    const tree = await locationList(server, memberCookie);
    const garageNode = tree.tree.find((node) => node.id === garage.id);
    expect(garageNode?.children.map((child) => child.id)).toEqual([chest.id]);

    const self = await request(server)
      .patch(`/pantry/locations/${garage.id}`)
      .set('Cookie', memberCookie)
      .send({ parentId: garage.id });
    expect(self.status).toBe(400);
    expect(self.body.message).toBe('A location cannot be its own parent.');

    const cycle = await request(server)
      .patch(`/pantry/locations/${garage.id}`)
      .set('Cookie', memberCookie)
      .send({ parentId: chest.id });
    expect(cycle.status).toBe(400);
    expect(cycle.body.message).toBe('That parent would create a cycle.');
  });

  it('does not delete stock when a location is removed', async () => {
    const server = app.getHttpServer();
    const locations = await locationList(server, memberCookie);
    const fridge = requiredLocation(locations, 'Fridge');
    const garage = locations.locations.find(
      (location) => location.name === 'Garage',
    );
    expect(garage).toBeDefined();
    const held = await createItem(server, memberCookie, {
      name: `${run} held butter`,
      quantity: '2',
      unit: 'cup',
      locationId: garage?.id,
    });
    const blocked = await request(server)
      .delete(`/pantry/locations/${garage?.id ?? ''}`)
      .set('Cookie', memberCookie);
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toBe(
      'Location still holds items or child locations. Pass moveToLocationId to move them before deleting.',
    );
    const stillThere = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: held.id },
    });
    expect(stillThere.deletedAt).toBeNull();
    expect(stillThere.locationId).toBe(garage?.id);

    const moved = await request(server)
      .delete(`/pantry/locations/${garage?.id ?? ''}`)
      .query({ moveToLocationId: fridge.id })
      .set('Cookie', memberCookie);
    expect(moved.status).toBe(204);
    const after = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: held.id },
    });
    expect(after.deletedAt).toBeNull();
    expect(after.locationId).toBe(fridge.id);
    expect(after.quantity.toString()).toMatch(/^2(\.0+)?$/);
    const storedLocation = await prisma.pantryLocation.findUniqueOrThrow({
      where: { id: garage?.id ?? '' },
    });
    expect(storedLocation.deletedAt).toBeInstanceOf(Date);
    const chest = await prisma.pantryLocation.findFirstOrThrow({
      where: { householdId: homeId, name: 'Chest Freezer', deletedAt: null },
    });
    expect(chest.parentId).toBe(fridge.id);
    const gone = await request(server)
      .get(`/pantry/locations/${garage?.id ?? ''}`)
      .set('Cookie', memberCookie);
    expect(gone.status).toBe(404);
  });

  it('stores the same item in more than one location and rolls the total up', async () => {
    const server = app.getHttpServer();
    const locations = await locationList(server, memberCookie);
    const fridge = requiredLocation(locations, 'Fridge');
    const freezer = requiredLocation(locations, 'Freezer');
    const food = await request(server)
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `${run} butter` });
    expect(food.status).toBe(201);
    const foodId = (food.body as { id: string }).id;
    await createItem(server, memberCookie, {
      name: 'Butter',
      quantity: '1',
      unit: 'cup',
      locationId: fridge.id,
      foodId,
      lowStockThreshold: '2',
    });
    await createItem(server, memberCookie, {
      name: 'Backup butter',
      quantity: '8',
      unit: 'fl oz',
      locationId: freezer.id,
      foodId,
    });
    await createItem(server, memberCookie, {
      name: 'Butter',
      quantity: '3',
      unit: 'tbsp',
      locationId: freezer.id,
    });

    const listed = await itemList(server, memberCookie);
    const linked = listed.rollups.find((rollup) => rollup.foodId === foodId);
    const text = listed.rollups.find(
      (rollup) => rollup.foodId === null && rollup.nameKey === 'butter',
    );
    expect(linked).toMatchObject({
      compatible: true,
      totalQuantity: '2',
      unit: 'cup',
      lowStock: true,
    });
    expect(linked?.locations).toHaveLength(2);
    expect(text).toMatchObject({
      groupKey: 'name:butter',
      totalQuantity: '3',
      unit: 'tbsp',
    });

    const low = await itemList(server, memberCookie, { lowStock: 'true' });
    expect(low.items.some((item) => item.foodId === foodId)).toBe(true);
    expect(low.items.some((item) => item.foodId === null)).toBe(false);
  });

  it('consumes compatible units, rejects incompatible units, and will not go below zero', async () => {
    const server = app.getHttpServer();
    const locations = await locationList(server, memberCookie);
    const fridge = requiredLocation(locations, 'Fridge');
    const freezer = requiredLocation(locations, 'Freezer');
    const cups = await createItem(server, memberCookie, {
      name: `${run} milk`,
      quantity: '1',
      unit: 'cup',
      locationId: fridge.id,
    });
    const backup = await createItem(server, memberCookie, {
      name: `${run} milk`,
      quantity: '1',
      unit: 'cup',
      locationId: freezer.id,
    });
    const counted = await createItem(server, memberCookie, {
      name: `${run} eggs`,
      quantity: '4',
      unit: 'each',
      locationId: fridge.id,
    });

    const partial = await request(server)
      .post(`/pantry/items/${cups.id}/consume`)
      .set('Cookie', memberCookie)
      .send({ quantity: '8', unit: 'tbsp' });
    expect(partial.status).toBe(200);
    const partialBody = partial.body as PantryConsumeResponse;
    expect(partialBody.drawn).toEqual([
      expect.objectContaining({
        itemId: cups.id,
        locationId: fridge.id,
        locationName: 'Fridge',
        quantity: '0.5',
        unit: 'cup',
        requestedQuantity: '8',
        requestedUnit: 'tbsp',
      }),
    ]);
    expect(partialBody.items[0]?.quantity).toBe('0.5');

    const tooMuch = await request(server)
      .post(`/pantry/items/${cups.id}/consume`)
      .set('Cookie', memberCookie)
      .send({ quantity: '3', unit: 'cup' });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.message).toBe(
      'Not enough stock. That would take the quantity below zero.',
    );
    const unchanged = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: cups.id },
    });
    expect(unchanged.quantity.toString()).toMatch(/^0\.5(0+)?$/);

    const badUnit = await request(server)
      .post(`/pantry/items/${counted.id}/consume`)
      .set('Cookie', memberCookie)
      .send({ quantity: '1', unit: 'cup' });
    expect(badUnit.status).toBe(400);
    expect(badUnit.body.message).toBe(
      'Cannot consume cup from Fridge because that stock is stored in each, which is not a compatible unit.',
    );
    const eggs = await prisma.pantryItem.findUniqueOrThrow({
      where: { id: counted.id },
    });
    expect(eggs.quantity.toString()).toMatch(/^4(\.0+)?$/);

    const across = await request(server)
      .post('/pantry/consume')
      .set('Cookie', memberCookie)
      .send({ name: `${run} milk`, quantity: '12', unit: 'fl oz' });
    expect(across.status).toBe(200);
    const acrossBody = across.body as PantryConsumeResponse;
    expect(acrossBody.drawn.map((draw) => draw.locationName)).toEqual([
      'Fridge',
      'Freezer',
    ]);
    expect(acrossBody.drawn.map((draw) => draw.quantity)).toEqual(['0.5', '1']);
    const fridgeLeft = acrossBody.items.find((item) => item.id === cups.id);
    const freezerLeft = acrossBody.items.find((item) => item.id === backup.id);
    expect(fridgeLeft?.quantity).toBe('0');
    expect(freezerLeft?.quantity).toBe('0');
  });

  it('filters low stock, expiry, and category, and hides other households', async () => {
    const server = app.getHttpServer();
    const locations = await locationList(server, memberCookie);
    const pantryLocation = locations.locations.find(
      (location) => location.name === 'Kitchen Pantry',
    );
    expect(pantryLocation).toBeDefined();
    const soon = utcDay(2);
    const later = utcDay(30);
    const yesterday = utcDay(-1);
    await createItem(server, memberCookie, {
      name: `${run} yogurt`,
      quantity: '1',
      unit: 'cup',
      locationId: pantryLocation?.id,
      expiresAt: soon,
      lowStockThreshold: '2',
    });
    await createItem(server, memberCookie, {
      name: `${run} rice`,
      quantity: '5',
      unit: 'lb',
      locationId: pantryLocation?.id,
      expiresAt: later,
      lowStockThreshold: '1',
    });
    await createItem(server, memberCookie, {
      name: `${run} cream`,
      quantity: '1',
      unit: 'cup',
      locationId: pantryLocation?.id,
      expiresAt: yesterday,
    });
    const bleach = await createItem(server, memberCookie, {
      name: `${run} bleach`,
      quantity: '1',
      unit: 'cup',
      locationId: pantryLocation?.id,
      categories: ['cleaning'],
    });

    const kitchen = await itemList(server, memberCookie);
    expect(kitchen.items.some((item) => item.id === bleach.id)).toBe(false);
    const cleaning = await itemList(server, memberCookie, {
      category: 'cleaning',
    });
    expect(cleaning.items.map((item) => item.id)).toEqual([bleach.id]);
    expect(cleaning.items[0]?.categories).toEqual(['cleaning']);
    const edible = await itemList(server, memberCookie, { category: 'edible' });
    expect(edible.items.some((item) => item.id === bleach.id)).toBe(false);
    const all = await itemList(server, memberCookie, { category: 'all' });
    expect(all.items.some((item) => item.id === bleach.id)).toBe(true);

    const expiring = await itemList(server, memberCookie, {
      expiringWithinDays: '7',
      category: 'food',
    });
    const expiringNames = expiring.items.map((item) => item.name);
    expect(expiringNames).toContain(`${run} yogurt`);
    expect(expiringNames).toContain(`${run} cream`);
    expect(expiringNames).not.toContain(`${run} rice`);
    expect(expiringNames).not.toContain(`${run} bleach`);

    const low = await itemList(server, memberCookie, {
      lowStock: 'true',
      category: 'food',
    });
    expect(low.items.map((item) => item.name)).toContain(`${run} yogurt`);
    expect(low.items.map((item) => item.name)).not.toContain(`${run} rice`);

    const neighborLocations = await locationList(server, neighborCookie);
    expect(
      neighborLocations.locations.map((location) => location.name),
    ).toEqual(['Pantry', 'Fridge', 'Freezer']);
    expect(
      neighborLocations.locations.some(
        (location) => location.id === pantryLocation?.id,
      ),
    ).toBe(false);
    const hidden = await request(server)
      .get(`/pantry/items/${bleach.id}`)
      .set('Cookie', neighborCookie);
    expect(hidden.status).toBe(404);

    const anonymous = await request(server).get('/pantry/items');
    expect(anonymous.status).toBe(401);
    const outsider = await request(server)
      .get('/pantry/items')
      .set('Cookie', outsiderCookie);
    expect(outsider.status).toBe(403);
    expect(outsider.body.message).toBe(
      'An active household membership is required.',
    );
    const mismatch = await request(server)
      .get('/pantry/items')
      .query({ householdId: otherId })
      .set('Cookie', memberCookie);
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );
  });
});

function utcDay(offset: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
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
): PantryLocationResponse {
  const location = list.locations.find((entry) => entry.name === name);
  if (location === undefined) {
    throw new Error(`Location ${name} was not found.`);
  }
  return location;
}

async function createLocation(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<PantryLocationResponse> {
  const response = await request(server)
    .post('/pantry/locations')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as PantryLocationResponse;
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

async function itemList(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  query: Record<string, string> = {},
): Promise<PantryItemListResponse> {
  const response = await request(server)
    .get('/pantry/items')
    .query(query)
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as PantryItemListResponse;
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
