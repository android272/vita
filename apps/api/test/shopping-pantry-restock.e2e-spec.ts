import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  PantryItemListResponse,
  PantryLocationListResponse,
  ShoppingItemResponse,
  ShoppingListResponse,
} from '@vita/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { EventBus } from '../src/events/event-bus.service.js';
import { PantryService } from '../src/modules/pantry/pantry.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the shopping pantry restock tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the shopping pantry restock tests.',
  );
}

const PASSWORD = 'restock-member-password';

describe('shopping pantry restock', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
  let homeId = '';
  let memberId = '';
  let cookId = '';
  let adminId = '';
  let memberCookie = '';
  let cookCookie = '';
  let adminCookie = '';
  let pantryLocationId = '';
  let fridgeLocationId = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Restock ${run} Home`);
    homeId = home.id;

    const member = await users.create({
      username: `restock-a-${run}`,
      displayName: 'Restock member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `restock-b-${run}`,
      displayName: 'Restock cook',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `restock-admin-${run}`,
      displayName: 'Restock admin',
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
      where: { moduleId: { in: ['shopping', 'pantry'] } },
      data: { enabled: true },
    });
    memberCookie = await login(app, member.username ?? '', PASSWORD);
    cookCookie = await login(app, cook.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);

    const locations = await request(app.getHttpServer())
      .get('/pantry/locations')
      .set('Cookie', memberCookie);
    expect(locations.status).toBe(200);
    const body = locations.body as PantryLocationListResponse;
    pantryLocationId =
      body.locations.find((location) => location.name === 'Pantry')?.id ?? '';
    fridgeLocationId =
      body.locations.find((location) => location.name === 'Fridge')?.id ?? '';
    expect(pantryLocationId).not.toBe('');
    expect(fridgeLocationId).not.toBe('');
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      if (homeId !== '') {
        await prisma.pantryRestockAddition.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.pantryRestockEvent.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.pantryItem.deleteMany({ where: { householdId: homeId } });
        await prisma.pantryLocation.updateMany({
          where: { householdId: homeId },
          data: { parentId: null },
        });
        await prisma.pantryLocation.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.shoppingItemVisibleUser.deleteMany({
          where: { item: { householdId: homeId } },
        });
        await prisma.shoppingItem.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.shoppingList.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.householdSetting.deleteMany({
          where: { householdId: homeId },
        });
      }
      const userIds = [memberId, cookId, adminId].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      if (homeId !== '') {
        await prisma.household.deleteMany({ where: { id: homeId } });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('adds a new pantry item when a shopping item is checked off', async () => {
    const server = app.getHttpServer();
    const item = await addNamedItem(server, `${run} oats`);
    const checked = await request(server)
      .post(`/shopping/items/${item.id}/check`)
      .set('Cookie', memberCookie);
    expect(checked.status).toBe(200);

    const stock = await pantryItems(server, memberCookie);
    const created = stock.items.find((row) => row.name === `${run} oats`);
    expect(created).toMatchObject({
      quantity: '2',
      unit: 'kg',
      locationId: pantryLocationId,
    });
  });

  it('merges compatible units into existing stock in the target location', async () => {
    const server = app.getHttpServer();
    await createPantryItem(server, memberCookie, {
      name: `${run} rice`,
      locationId: pantryLocationId,
      quantity: '1',
      unit: 'kg',
    });
    const item = await addNamedItem(server, `${run} rice`, {
      quantity: '500',
      unit: 'g',
    });
    const checked = await request(server)
      .post(`/shopping/items/${item.id}/check`)
      .set('Cookie', memberCookie)
      .send({ restockLocationId: pantryLocationId });
    expect(checked.status).toBe(200);

    const rice = (await pantryItems(server, memberCookie)).items.filter(
      (row) => row.name === `${run} rice`,
    );
    expect(rice).toHaveLength(1);
    expect(rice[0]).toMatchObject({ quantity: '1.5', unit: 'kg' });

    const butter = await addNamedItem(server, `${run} butter`, {
      quantity: '1',
      unit: 'cup',
    });
    await request(server)
      .post(`/shopping/items/${butter.id}/check`)
      .set('Cookie', memberCookie);
    const tbsp = await addNamedItem(server, `${run} butter`, {
      quantity: '16',
      unit: 'tbsp',
    });
    const merged = await request(server)
      .post(`/shopping/items/${tbsp.id}/check`)
      .set('Cookie', memberCookie);
    expect(merged.status).toBe(200);
    const butterRows = (await pantryItems(server, memberCookie)).items.filter(
      (row) => row.name === `${run} butter`,
    );
    expect(butterRows).toHaveLength(1);
    expect(butterRows[0]).toMatchObject({ quantity: '2', unit: 'cup' });
  });

  it('creates a separate entry when units are incompatible', async () => {
    const server = app.getHttpServer();
    await createPantryItem(server, memberCookie, {
      name: `${run} flour`,
      locationId: pantryLocationId,
      quantity: '1',
      unit: 'cup',
    });
    const item = await addNamedItem(server, `${run} flour`, {
      quantity: '100',
      unit: 'g',
    });
    const checked = await request(server)
      .post(`/shopping/items/${item.id}/check`)
      .set('Cookie', memberCookie)
      .send({ restockLocationId: pantryLocationId });
    expect(checked.status).toBe(200);

    const flour = (await pantryItems(server, memberCookie)).items.filter(
      (row) => row.name === `${run} flour`,
    );
    expect(flour).toHaveLength(2);
    expect(flour.map((row) => `${row.quantity} ${row.unit}`).sort()).toEqual([
      '1 cup',
      '100 g',
    ]);
  });

  it('restocks one location and leaves other locations unchanged', async () => {
    const server = app.getHttpServer();
    await createPantryItem(server, memberCookie, {
      name: `${run} beans`,
      locationId: pantryLocationId,
      quantity: '2',
      unit: 'kg',
    });
    await createPantryItem(server, memberCookie, {
      name: `${run} beans`,
      locationId: fridgeLocationId,
      quantity: '1',
      unit: 'kg',
    });

    const selected = await addNamedItem(server, `${run} beans`, {
      quantity: '1',
      unit: 'kg',
    });
    const selectedCheck = await request(server)
      .post(`/shopping/items/${selected.id}/check`)
      .set('Cookie', memberCookie)
      .send({ restockLocationId: fridgeLocationId });
    expect(selectedCheck.status).toBe(200);
    expect(
      quantityAt(
        await pantryItems(server, memberCookie),
        `${run} beans`,
        pantryLocationId,
      ),
    ).toBe('2');
    expect(
      quantityAt(
        await pantryItems(server, memberCookie),
        `${run} beans`,
        fridgeLocationId,
      ),
    ).toBe('2');

    await prisma.pantryItem.updateMany({
      where: {
        householdId: homeId,
        name: `${run} beans`,
        locationId: fridgeLocationId,
      },
      data: { updatedAt: new Date('2026-12-24T12:00:00.000Z') },
    });
    await prisma.pantryItem.updateMany({
      where: {
        householdId: homeId,
        name: `${run} beans`,
        locationId: pantryLocationId,
      },
      data: { updatedAt: new Date('2026-12-01T12:00:00.000Z') },
    });
    const preferred = await addNamedItem(server, `${run} beans`, {
      quantity: '1',
      unit: 'kg',
    });
    const preferredCheck = await request(server)
      .post(`/shopping/items/${preferred.id}/check`)
      .set('Cookie', memberCookie);
    expect(preferredCheck.status).toBe(200);
    expect(
      quantityAt(
        await pantryItems(server, memberCookie),
        `${run} beans`,
        pantryLocationId,
      ),
    ).toBe('2');
    expect(
      quantityAt(
        await pantryItems(server, memberCookie),
        `${run} beans`,
        fridgeLocationId,
      ),
    ).toBe('3');

    const fresh = await addNamedItem(server, `${run} salt`, {
      quantity: '1',
      unit: 'kg',
    });
    const freshCheck = await request(server)
      .post(`/shopping/items/${fresh.id}/check`)
      .set('Cookie', memberCookie);
    expect(freshCheck.status).toBe(200);
    const salt = (await pantryItems(server, memberCookie)).items.find(
      (row) => row.name === `${run} salt`,
    );
    expect(salt?.locationId).toBe(pantryLocationId);
  });

  it('stops restock when the household setting is off or the shopper skips', async () => {
    const server = app.getHttpServer();
    const skipped = await addNamedItem(server, `${run} skip`);
    const skipCheck = await request(server)
      .post(`/shopping/items/${skipped.id}/check`)
      .set('Cookie', memberCookie)
      .send({ skipPantryRestock: true });
    expect(skipCheck.status).toBe(200);
    expect(
      (await pantryItems(server, memberCookie)).items.some(
        (row) => row.name === `${run} skip`,
      ),
    ).toBe(false);

    const turnedOff = await request(server)
      .put('/settings/values/shopping.restockPantry')
      .set('Cookie', adminCookie)
      .send({ value: false });
    expect(turnedOff.status).toBe(200);

    const blocked = await addNamedItem(server, `${run} setting-off`);
    const blockedCheck = await request(server)
      .post(`/shopping/items/${blocked.id}/check`)
      .set('Cookie', memberCookie);
    expect(blockedCheck.status).toBe(200);
    expect(
      (await pantryItems(server, memberCookie)).items.some(
        (row) => row.name === `${run} setting-off`,
      ),
    ).toBe(false);

    const turnedOn = await request(server)
      .put('/settings/values/shopping.restockPantry')
      .set('Cookie', adminCookie)
      .send({ value: true });
    expect(turnedOn.status).toBe(200);
  });

  it('reverses the pantry addition when a bought item is unchecked', async () => {
    const server = app.getHttpServer();
    const item = await addNamedItem(server, `${run} honey`, {
      quantity: '1',
      unit: 'kg',
    });
    const checked = await request(server)
      .post(`/shopping/items/${item.id}/check`)
      .set('Cookie', memberCookie);
    expect(checked.status).toBe(200);
    expect(
      (await pantryItems(server, memberCookie)).items.some(
        (row) => row.name === `${run} honey`,
      ),
    ).toBe(true);

    const unchecked = await request(server)
      .post(`/shopping/items/${item.id}/uncheck`)
      .set('Cookie', memberCookie);
    expect(unchecked.status).toBe(200);
    expect(
      (await pantryItems(server, memberCookie)).items.some(
        (row) => row.name === `${run} honey`,
      ),
    ).toBe(false);
  });

  it('does not restock or reveal PRIVATE or SELECTED_USERS item names', async () => {
    const server = app.getHttpServer();
    const list = await createList(
      server,
      memberCookie,
      `${run} private restock`,
    );
    const privateItem = await request(server)
      .post(`/shopping/lists/${list.id}/items`)
      .set('Cookie', memberCookie)
      .send({
        name: `${run} secret chocolate`,
        quantity: '2',
        unit: 'kg',
        visibility: 'PRIVATE',
      });
    expect(privateItem.status, JSON.stringify(privateItem.body)).toBe(201);
    const selectedItem = await request(server)
      .post(`/shopping/lists/${list.id}/items`)
      .set('Cookie', memberCookie)
      .send({
        name: `${run} selected tea`,
        quantity: '1',
        unit: 'kg',
        visibility: 'SELECTED_USERS',
        visibleUserIds: [cookId],
      });
    expect(selectedItem.status, JSON.stringify(selectedItem.body)).toBe(201);

    const privateChecked = await request(server)
      .post(
        `/shopping/items/${(privateItem.body as ShoppingItemResponse).id}/check`,
      )
      .set('Cookie', memberCookie);
    expect(privateChecked.status).toBe(200);
    const selectedChecked = await request(server)
      .post(
        `/shopping/items/${(selectedItem.body as ShoppingItemResponse).id}/check`,
      )
      .set('Cookie', cookCookie);
    expect(selectedChecked.status).toBe(200);

    const memberStock = await pantryItems(server, memberCookie);
    const cookStock = await pantryItems(server, cookCookie);
    for (const stock of [memberStock, cookStock]) {
      expect(
        stock.items.some((row) => row.name === `${run} secret chocolate`),
      ).toBe(false);
      expect(
        stock.items.some((row) => row.name === `${run} selected tea`),
      ).toBe(false);
      expect(stock.items.some((row) => row.name === 'private-item')).toBe(
        false,
      );
    }

    const householdItem = await addNamedItem(server, `${run} household oats`);
    const householdChecked = await request(server)
      .post(`/shopping/items/${householdItem.id}/check`)
      .set('Cookie', memberCookie);
    expect(householdChecked.status).toBe(200);
    expect(
      (await pantryItems(server, cookCookie)).items.some(
        (row) => row.name === `${run} household oats`,
      ),
    ).toBe(true);
  });

  it('does not add stock twice when the same purchase eventId is delivered again', async () => {
    const server = app.getHttpServer();
    const item = await addNamedItem(server, `${run} yeast`, {
      quantity: '1',
      unit: 'kg',
    });
    const checked = await request(server)
      .post(`/shopping/items/${item.id}/check`)
      .set('Cookie', memberCookie);
    expect(checked.status).toBe(200);
    const before = (await pantryItems(server, memberCookie)).items.find(
      (row) => row.name === `${run} yeast`,
    );
    expect(before?.quantity).toBe('1');

    const recorded = await prisma.pantryRestockEvent.findFirst({
      where: {
        householdId: homeId,
        shoppingItemId: item.id,
        eventName: 'shopping.item.purchased',
      },
    });
    expect(recorded).not.toBeNull();
    const pantry = app.get(PantryService);
    await pantry.restockFromPurchase({
      eventId: recorded?.eventId ?? '',
      householdId: homeId,
      actorUserId: memberId,
      shoppingItemId: item.id,
      foodId: null,
      name: `${run} yeast`,
      quantity: '1',
      unit: 'kg',
      locationId: null,
      expiryDate: null,
      restockRequested: true,
    });
    const events = app.get(EventBus);
    await events.publish({
      moduleId: 'shopping',
      name: 'shopping.item.purchased',
      version: 1,
      payload: {
        eventId: recorded?.eventId ?? '',
        householdId: homeId,
        actorUserId: memberId,
        shoppingItemId: item.id,
        foodId: null,
        name: `${run} yeast`,
        quantity: 1,
        unit: 'kg',
        locationId: null,
        sourceModule: 'shopping',
        restockRequested: true,
        expiryDate: null,
      },
      principal: { kind: 'user', userId: memberId, householdId: homeId },
    });

    const after = (await pantryItems(server, memberCookie)).items.find(
      (row) => row.name === `${run} yeast`,
    );
    expect(after?.quantity).toBe('1');
  });

  it('does not let a member check a PRIVATE item they cannot see', async () => {
    const server = app.getHttpServer();
    const list = await createList(server, memberCookie, `${run} private`);
    const created = await request(server)
      .post(`/shopping/lists/${list.id}/items`)
      .set('Cookie', memberCookie)
      .send({
        name: `${run} secret`,
        quantity: '1',
        unit: 'each',
        visibility: 'PRIVATE',
      });
    expect(created.status).toBe(201);
    const item = created.body as ShoppingItemResponse;

    const hiddenCheck = await request(server)
      .post(`/shopping/items/${item.id}/check`)
      .set('Cookie', cookCookie);
    expect(hiddenCheck.status).toBe(404);

    const ownerCheck = await request(server)
      .post(`/shopping/items/${item.id}/check`)
      .set('Cookie', memberCookie);
    expect(ownerCheck.status).toBe(200);

    const hiddenUncheck = await request(server)
      .post(`/shopping/items/${item.id}/uncheck`)
      .set('Cookie', cookCookie);
    expect(hiddenUncheck.status).toBe(404);
  });

  it('keeps Shopping from importing Pantry code', () => {
    const shoppingDir = join(process.cwd(), 'src/modules/shopping');
    const offenders = readdirSync(shoppingDir)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter((name) => {
        const text = readFileSync(join(shoppingDir, name), 'utf8');
        return (
          /from ['"].*modules\/pantry/.test(text) ||
          /from ['"].*\/pantry\//.test(text)
        );
      });
    expect(offenders).toEqual([]);
  });

  async function addNamedItem(
    server: ReturnType<INestApplication['getHttpServer']>,
    name: string,
    extras: { quantity?: string; unit?: string } = {},
  ): Promise<ShoppingItemResponse> {
    const list = await createList(server, memberCookie, `${name} list`);
    const created = await request(server)
      .post(`/shopping/lists/${list.id}/items`)
      .set('Cookie', memberCookie)
      .send({
        name,
        quantity: extras.quantity ?? '2',
        unit: extras.unit ?? 'kg',
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return created.body as ShoppingItemResponse;
  }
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

async function createPantryItem(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: {
    name: string;
    locationId: string;
    quantity: string;
    unit: string;
  },
): Promise<void> {
  const response = await request(server)
    .post('/pantry/items')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
}

async function pantryItems(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
): Promise<PantryItemListResponse> {
  const response = await request(server)
    .get('/pantry/items')
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as PantryItemListResponse;
}

function quantityAt(
  list: PantryItemListResponse,
  name: string,
  locationId: string,
): string | undefined {
  return list.items.find(
    (row) => row.name === name && row.locationId === locationId,
  )?.quantity;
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
