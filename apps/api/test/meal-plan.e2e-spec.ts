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

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the meal plan database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the meal plan database tests.',
  );
}

const PASSWORD = 'meal-plan-member-password';

interface SlotBody {
  id: string;
  householdId: string;
  name: string;
  sortOrder: number;
  createdById: string | null;
}

interface EntryBody {
  id: string;
  householdId: string;
  date: string;
  slotId: string;
  recipeId: string | null;
  recipe: {
    id: string;
    title: string;
    servings: string;
    moduleId: string;
  } | null;
  title: string | null;
  servings: string;
  note: string | null;
  createdById: string | null;
}

interface PlanBody {
  start: string;
  end: string;
  slots: SlotBody[];
  entries: EntryBody[];
}

describe('meal plan', () => {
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
    const home = await households.create(`Meal plan ${run} Home`);
    const other = await households.create(`Meal plan ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `plan-a-${run}`,
      displayName: 'Meal plan member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `plan-b-${run}`,
      displayName: 'Meal plan cook',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `plan-n-${run}`,
      displayName: 'Meal plan neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `plan-o-${run}`,
      displayName: 'Meal plan outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `plan-admin-${run}`,
      displayName: 'Meal plan admin',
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
      where: { moduleId: 'meal-planning' },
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
        .patch('/modules/meal-planning')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
    }
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.mealPlanEntry.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.mealSlot.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.recipe.deleteMany({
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
      await prisma.instanceModule.updateMany({
        where: { moduleId: 'meal-planning' },
        data: { enabled: true },
      });
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('lists meal planning in GET /modules and keeps routes off while disabled', async () => {
    const server = app.getHttpServer();
    const listed = await request(server).get('/modules');
    expect(listed.status).toBe(200);
    const module = (
      listed.body as Array<{
        id: string;
        enabled: boolean;
        permissions: string[];
        routes?: Array<{ path: string }>;
      }>
    ).find((item) => item.id === 'meal-planning');
    expect(module).toMatchObject({
      enabled: true,
      permissions: ['meal_plan:read', 'meal_plan:write'],
    });
    expect(module?.routes?.map((route) => route.path)).toEqual(['/meal-plan']);

    const slots = await slotByName(server, memberCookie);
    const created = await addEntry(server, memberCookie, {
      date: '2026-04-06',
      slotId: slots.Breakfast?.id,
      title: `${run} kept while disabled`,
    });
    const disable = await request(server)
      .patch('/modules/meal-planning')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disable.status).toBe(200);
    try {
      const closed = await request(server)
        .get('/meal-plan')
        .query({ start: '2026-04-06', end: '2026-04-06' })
        .set('Cookie', memberCookie);
      expect(closed.status).toBe(404);
      expect(closed.body.message).toBe('Module meal-planning is disabled.');
      const stored = await prisma.mealPlanEntry.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(stored.deletedAt).toBeNull();
      expect(stored.title).toBe(`${run} kept while disabled`);
    } finally {
      const enable = await request(server)
        .patch('/modules/meal-planning')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(enable.status).toBe(200);
    }
    const open = await request(server)
      .get('/meal-plan')
      .query({ start: '2026-04-06', end: '2026-04-06' })
      .set('Cookie', memberCookie);
    expect(open.status).toBe(200);
    expect(ids(open.body)).toContain(created.id);
  });

  it('seeds slots and lets a member rename, reorder, and delete an empty slot', async () => {
    const server = app.getHttpServer();
    const seeded = await slotByName(server, memberCookie);
    expect(Object.keys(seeded).sort()).toEqual([
      'Breakfast',
      'Dinner',
      'Lunch',
      'Snacks',
    ]);
    expect(seeded.Breakfast?.sortOrder).toBe(0);
    expect(seeded.Snacks?.sortOrder).toBe(3);
    expect(seeded.Breakfast?.createdById).toBeNull();
    expect(seeded.Breakfast?.householdId).toBe(homeId);

    const created = await request(server)
      .post('/meal-plan/slots')
      .set('Cookie', memberCookie)
      .send({ name: ' Brunch ', sortOrder: 4 });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const brunch = created.body as SlotBody;
    expect(brunch).toMatchObject({
      householdId: homeId,
      name: 'Brunch',
      sortOrder: 4,
      createdById: memberId,
    });

    const renamed = await request(server)
      .patch(`/meal-plan/slots/${brunch.id}`)
      .set('Cookie', cookCookie)
      .send({ name: 'Late breakfast', sortOrder: 10 });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({
      id: brunch.id,
      name: 'Late breakfast',
      sortOrder: 10,
      createdById: memberId,
    });

    const duplicate = await request(server)
      .post('/meal-plan/slots')
      .set('Cookie', memberCookie)
      .send({ name: 'breakfast' });
    expect(duplicate.status).toBe(400);
    expect(duplicate.body.message).toBe(
      'A meal slot with that name already exists.',
    );

    const removed = await request(server)
      .delete(`/meal-plan/slots/${brunch.id}`)
      .set('Cookie', cookCookie);
    expect(removed.status).toBe(204);
    const names = Object.keys(await slotByName(server, memberCookie));
    expect(names).not.toContain('Late breakfast');
    const stored = await prisma.mealSlot.findUniqueOrThrow({
      where: { id: brunch.id },
    });
    expect(stored.deletedAt).toBeInstanceOf(Date);

    const breakfast = (await slotByName(server, memberCookie)).Breakfast;
    const meal = await addEntry(server, memberCookie, {
      date: '2026-04-07',
      slotId: breakfast?.id,
      title: `${run} blocks slot delete`,
    });
    const blocked = await request(server)
      .delete(`/meal-plan/slots/${breakfast?.id ?? ''}`)
      .set('Cookie', memberCookie);
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toBe(
      'Move or delete the meals in this slot before deleting it.',
    );
    const stillThere = await prisma.mealPlanEntry.findUniqueOrThrow({
      where: { id: meal.id },
    });
    expect(stillThere.deletedAt).toBeNull();
    expect(stillThere.slotId).toBe(breakfast?.id);
  });

  it('creates, moves, updates, and lists recipe and free-text entries', async () => {
    const server = app.getHttpServer();
    const slots = await slotByName(server, memberCookie);
    const soup = await createRecipe(server, memberCookie, {
      title: `${run} tomato soup`,
      servings: '4',
    });
    const linked = await addEntry(server, memberCookie, {
      date: '2026-04-13',
      slotId: slots.Dinner?.id,
      recipeId: soup.id,
      servings: '2',
      note: 'Use the Dutch oven',
    });
    expect(linked).toMatchObject({
      householdId: homeId,
      date: '2026-04-13',
      slotId: slots.Dinner?.id,
      recipeId: soup.id,
      title: null,
      servings: '2',
      note: 'Use the Dutch oven',
      createdById: memberId,
      recipe: {
        id: soup.id,
        title: `${run} tomato soup`,
        servings: '4',
        moduleId: 'recipes',
      },
    });
    const freeText = await addEntry(server, memberCookie, {
      date: '2026-04-13',
      slotId: slots.Lunch?.id,
      title: `${run} leftovers`,
    });
    expect(freeText).toMatchObject({
      recipeId: null,
      recipe: null,
      title: `${run} leftovers`,
      servings: '1',
    });

    const listed = await plan(server, memberCookie, '2026-04-13', '2026-04-13');
    expect(listed.slots.map((slot) => slot.name)).toEqual(
      expect.arrayContaining(['Breakfast', 'Lunch', 'Dinner', 'Snacks']),
    );
    expect(idsOf(listed)).toEqual([freeText.id, linked.id]);

    const moved = await request(server)
      .post(`/meal-plan/entries/${linked.id}/move`)
      .set('Cookie', memberCookie)
      .send({ date: '2026-04-14', slotId: slots.Lunch?.id });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body).toMatchObject({
      id: linked.id,
      date: '2026-04-14',
      slotId: slots.Lunch?.id,
      recipeId: soup.id,
    });
    const before = await plan(server, memberCookie, '2026-04-13', '2026-04-13');
    expect(idsOf(before)).toEqual([freeText.id]);
    const after = await plan(server, memberCookie, '2026-04-14', '2026-04-14');
    expect(idsOf(after)).toEqual([linked.id]);

    const edited = await request(server)
      .patch(`/meal-plan/entries/${freeText.id}`)
      .set('Cookie', memberCookie)
      .send({ title: `${run} leftover chili`, note: 'Add crackers' });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      title: `${run} leftover chili`,
      note: 'Add crackers',
      recipeId: null,
    });

    const removed = await request(server)
      .delete(`/meal-plan/entries/${freeText.id}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(204);
    const remaining = await plan(
      server,
      memberCookie,
      '2026-04-13',
      '2026-04-14',
    );
    expect(idsOf(remaining)).toEqual([linked.id]);
    const stored = await prisma.mealPlanEntry.findUniqueOrThrow({
      where: { id: freeText.id },
    });
    expect(stored.deletedAt).toBeInstanceOf(Date);
  });

  it('lets any household member edit and delete any entry', async () => {
    const server = app.getHttpServer();
    const slots = await slotByName(server, memberCookie);
    const created = await addEntry(server, memberCookie, {
      date: '2026-04-20',
      slotId: slots.Breakfast?.id,
      title: `${run} shared oats`,
    });
    const edited = await request(server)
      .patch(`/meal-plan/entries/${created.id}`)
      .set('Cookie', cookCookie)
      .send({ title: `${run} shared oats revised`, servings: 3 });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      title: `${run} shared oats revised`,
      servings: '3',
      createdById: memberId,
    });
    const removed = await request(server)
      .delete(`/meal-plan/entries/${created.id}`)
      .set('Cookie', cookCookie);
    expect(removed.status).toBe(204);
    const stored = await prisma.mealPlanEntry.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(stored.deletedAt).toBeInstanceOf(Date);
    expect(stored.createdById).toBe(memberId);
  });

  it('appends a copied week and does not overwrite entries already there', async () => {
    const server = app.getHttpServer();
    const slots = await slotByName(server, memberCookie);
    const soup = await createRecipe(server, memberCookie, {
      title: `${run} copy soup`,
      servings: 2,
    });
    const monday = await addEntry(server, memberCookie, {
      date: '2026-05-04',
      slotId: slots.Dinner?.id,
      recipeId: soup.id,
      servings: '2',
      note: 'Double batch',
    });
    const wednesday = await addEntry(server, memberCookie, {
      date: '2026-05-06',
      slotId: slots.Lunch?.id,
      title: `${run} omelettes`,
    });
    const existing = await addEntry(server, cookCookie, {
      date: '2026-05-11',
      slotId: slots.Dinner?.id,
      title: `${run} already planned`,
      note: 'Do not replace',
    });

    const sameWeek = await request(server)
      .post('/meal-plan/copy-week')
      .set('Cookie', memberCookie)
      .send({
        sourceWeekStart: '2026-05-04',
        targetWeekStart: '2026-05-04',
      });
    expect(sameWeek.status).toBe(400);
    expect(sameWeek.body.message).toBe('Copy the week onto a different week.');

    const copied = await request(server)
      .post('/meal-plan/copy-week')
      .set('Cookie', memberCookie)
      .send({
        sourceWeekStart: '2026-05-04',
        targetWeekStart: '2026-05-11',
      });
    expect(copied.status, JSON.stringify(copied.body)).toBe(201);
    const body = copied.body as {
      sourceWeekStart: string;
      targetWeekStart: string;
      copied: EntryBody[];
    };
    expect(body.sourceWeekStart).toBe('2026-05-04');
    expect(body.targetWeekStart).toBe('2026-05-11');
    expect(body.copied.map((entry) => entry.date)).toEqual([
      '2026-05-11',
      '2026-05-13',
    ]);
    expect(body.copied.map((entry) => entry.id)).not.toContain(monday.id);
    expect(body.copied.map((entry) => entry.id)).not.toContain(existing.id);
    expect(body.copied[0]).toMatchObject({
      slotId: slots.Dinner?.id,
      recipeId: soup.id,
      servings: '2',
      note: 'Double batch',
      createdById: memberId,
      recipe: { id: soup.id, moduleId: 'recipes' },
    });
    expect(body.copied[1]).toMatchObject({
      slotId: slots.Lunch?.id,
      recipeId: null,
      title: `${run} omelettes`,
      recipe: null,
    });

    const target = await plan(server, memberCookie, '2026-05-11', '2026-05-17');
    expect(idsOf(target)).toEqual([
      existing.id,
      body.copied[0]?.id,
      body.copied[1]?.id,
    ]);
    const kept = target.entries.find((entry) => entry.id === existing.id);
    expect(kept).toMatchObject({
      title: `${run} already planned`,
      note: 'Do not replace',
      createdById: cookId,
    });

    const source = await plan(server, memberCookie, '2026-05-04', '2026-05-10');
    expect(idsOf(source)).toEqual([monday.id, wednesday.id]);
    const sourceRow = await prisma.mealPlanEntry.findUniqueOrThrow({
      where: { id: monday.id },
    });
    expect(sourceRow.deletedAt).toBeNull();
    expect(sourceRow.date.toISOString().slice(0, 10)).toBe('2026-05-04');
  });

  it('hides another household and a recipe that household cannot read', async () => {
    const server = app.getHttpServer();
    const homeSlots = await slotByName(server, memberCookie);
    const otherSlots = await slotByName(server, neighborCookie);
    const own = await addEntry(server, memberCookie, {
      date: '2026-06-01',
      slotId: homeSlots.Dinner?.id,
      title: `${run} home dinner`,
    });
    const theirs = await addEntry(server, neighborCookie, {
      date: '2026-06-01',
      slotId: otherSlots.Dinner?.id,
      title: `${run} other dinner`,
    });
    const homePlan = await plan(
      server,
      memberCookie,
      '2026-06-01',
      '2026-06-01',
    );
    expect(idsOf(homePlan)).toContain(own.id);
    expect(idsOf(homePlan)).not.toContain(theirs.id);
    expect(
      homePlan.entries.every((entry) => entry.householdId === homeId),
    ).toBe(true);

    for (const path of [
      { method: 'patch' as const, url: `/meal-plan/entries/${theirs.id}` },
      { method: 'delete' as const, url: `/meal-plan/entries/${theirs.id}` },
    ]) {
      const response = await request(server)
        [path.method](path.url)
        .set('Cookie', memberCookie)
        .send({ title: `${run} taken over` });
      expect(response.status).toBe(404);
      expect(response.body.message).toBe('Meal plan entry was not found.');
    }
    const moved = await request(server)
      .post(`/meal-plan/entries/${theirs.id}/move`)
      .set('Cookie', memberCookie)
      .send({ date: '2026-06-02' });
    expect(moved.status).toBe(404);
    const stillTheirs = await plan(
      server,
      neighborCookie,
      '2026-06-01',
      '2026-06-01',
    );
    expect(idsOf(stillTheirs)).toContain(theirs.id);

    const neighborRecipe = await createRecipe(server, neighborCookie, {
      title: `${run} neighbor stew`,
      servings: 1,
    });
    const hiddenRecipe = await request(server)
      .post('/meal-plan/entries')
      .set('Cookie', memberCookie)
      .send({
        date: '2026-06-02',
        slotId: homeSlots.Dinner?.id,
        recipeId: neighborRecipe.id,
      });
    expect(hiddenRecipe.status).toBe(400);
    expect(hiddenRecipe.body.message).toBe('Recipe was not found.');

    const formula = await prisma.recipe.create({
      data: {
        householdId: homeId,
        moduleId: 'apothecary',
        title: `${run} honey salve`,
        servings: '1',
        createdById: memberId,
      },
    });
    const formulaMeal = await request(server)
      .post('/meal-plan/entries')
      .set('Cookie', memberCookie)
      .send({
        date: '2026-06-02',
        slotId: homeSlots.Dinner?.id,
        recipeId: formula.id,
      });
    expect(formulaMeal.status).toBe(400);
    expect(formulaMeal.body.message).toBe('Recipe was not found.');
    const storedFormula = await prisma.recipe.findUniqueOrThrow({
      where: { id: formula.id },
    });
    expect(storedFormula.moduleId).toBe('apothecary');
    expect(storedFormula.deletedAt).toBeNull();

    const missing = await request(server)
      .post('/meal-plan/entries')
      .set('Cookie', memberCookie)
      .send({
        date: '2026-06-02',
        slotId: homeSlots.Dinner?.id,
        recipeId: '33333333-3333-4333-8333-333333333333',
      });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe('Recipe was not found.');

    const neither = await request(server)
      .post('/meal-plan/entries')
      .set('Cookie', memberCookie)
      .send({ date: '2026-06-02', slotId: homeSlots.Dinner?.id });
    expect(neither.status).toBe(400);
    expect(neither.body.message).toBe('A meal needs a recipe or a title.');
  });

  it('requires a session and the active household', async () => {
    const server = app.getHttpServer();
    const anonymous = await request(server)
      .get('/meal-plan')
      .query({ start: '2026-06-01', end: '2026-06-07' });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');
    const outsider = await request(server)
      .get('/meal-plan/slots')
      .set('Cookie', outsiderCookie);
    expect(outsider.status).toBe(403);
    expect(outsider.body.message).toBe(
      'An active household membership is required.',
    );
    const mismatch = await request(server)
      .get('/meal-plan')
      .query({ start: '2026-06-01', end: '2026-06-07', householdId: otherId })
      .set('Cookie', memberCookie);
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );
  });
});

async function slotByName(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
): Promise<Record<string, SlotBody>> {
  const response = await request(server)
    .get('/meal-plan/slots')
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  const slots = (response.body as { slots: SlotBody[] }).slots;
  return Object.fromEntries(slots.map((slot) => [slot.name, slot]));
}

async function plan(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  start: string,
  end: string,
): Promise<PlanBody> {
  const response = await request(server)
    .get('/meal-plan')
    .query({ start, end })
    .set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as PlanBody;
}

function ids(body: unknown): string[] {
  return idsOf(body as PlanBody);
}

function idsOf(body: PlanBody): string[] {
  return body.entries.map((entry) => entry.id);
}

async function addEntry(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<EntryBody> {
  const response = await request(server)
    .post('/meal-plan/entries')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as EntryBody;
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
