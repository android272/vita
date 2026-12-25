import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { WorkspaceResponse } from '@vita/types';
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
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the platform database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the platform database tests.',
  );
}

const PASSWORD = 'platform-member-password';
const SECRET = 'alice-open-recipe';

describe('platform registries', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
  let homeId = '';
  let otherId = '';
  let aliceId = '';
  let bobId = '';
  let adminId = '';
  let aliceCookie = '';
  let bobCookie = '';
  let adminCookie = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Platform ${run} Home`);
    const other = await households.create(`Platform ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const alice = await users.create({
      username: `platform-a-${run}`,
      displayName: 'Platform Alice',
      role: 'MEMBER',
      passwordHash,
    });
    const bob = await users.create({
      username: `platform-b-${run}`,
      displayName: 'Platform Bob',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `platform-admin-${run}`,
      displayName: 'Platform admin',
      role: 'ADMIN',
      passwordHash,
    });
    aliceId = alice.id;
    bobId = bob.id;
    adminId = admin.id;
    await households.addMember({
      userId: alice.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: bob.id,
      householdId: other.id,
      role: 'MEMBER',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await prisma.instanceModule.updateMany({
      where: { moduleId: { in: ['recipes', 'pantry'] } },
      data: { enabled: true },
    });
    aliceCookie = await login(app, alice.username ?? '', PASSWORD);
    bobCookie = await login(app, bob.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const userIds = [aliceId, bobId, adminId].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.workspaceState.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.sampleNote.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await prisma.household.deleteMany({
          where: { id: { in: householdIds } },
        });
      }
      await prisma.instanceModule.updateMany({
        where: { moduleId: 'sample' },
        data: { enabled: false },
      });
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

  it('requires a session for commands, widgets, search, and workspace', async () => {
    const server = app.getHttpServer();
    expect((await request(server).get('/commands')).status).toBe(401);
    expect((await request(server).get('/widgets')).status).toBe(401);
    expect((await request(server).get('/search')).status).toBe(401);
    expect((await request(server).get('/workspace/recipes')).status).toBe(401);
  });

  it('lists kitchen widgets, no module commands, and requires a search query', async () => {
    const server = app.getHttpServer();
    const commands = await request(server)
      .get('/commands')
      .set('Cookie', aliceCookie);
    const widgets = await request(server)
      .get('/widgets')
      .set('Cookie', aliceCookie);
    const search = await request(server)
      .get('/search')
      .set('Cookie', aliceCookie);
    expect(commands.status).toBe(200);
    expect(commands.body).toEqual([]);
    expect(widgets.status).toBe(200);
    expect(
      (widgets.body as Array<{ id: string }>).map((widget) => widget.id),
    ).toEqual(['food-log.recent', 'recipes.recent']);
    expect(search.status).toBe(400);
  });

  it('saves and restores workspace state per user and discards bad JSON', async () => {
    const server = app.getHttpServer();
    const denied = await request(server)
      .put('/workspace/recipes')
      .set('Cookie', aliceCookie)
      .send({
        schemaVersion: 1,
        destination: SECRET,
        selectedRecordId: null,
        tabs: [],
        filters: {},
        sort: null,
        scroll: 0,
        userId: bobId,
      });
    expect(denied.status).toBe(400);

    const saved = await request(server)
      .put('/workspace/recipes')
      .set('Cookie', aliceCookie)
      .send({
        schemaVersion: 1,
        destination: SECRET,
        selectedRecordId: null,
        tabs: ['ingredients'],
        filters: { category: 'soup' },
        sort: null,
        scroll: 4,
      });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({
      status: 'restored',
      state: { destination: SECRET, schemaVersion: 1 },
    });

    const row = await prisma.workspaceState.findFirst({
      where: { userId: aliceId, moduleId: 'recipes' },
    });
    expect(row?.userId).toBe(aliceId);
    expect(row?.workspaceKey).toBe('default');

    const mismatch = await request(server)
      .put('/workspace/recipes')
      .set('Cookie', aliceCookie)
      .send({
        schemaVersion: 1,
        destination: 'should-not-replace',
        selectedRecordId: null,
        tabs: [],
        filters: {},
        sort: null,
        scroll: null,
        householdId: otherId,
      });
    expect(mismatch.status).toBe(403);
    const kept = await prisma.workspaceState.findFirst({
      where: { userId: aliceId, moduleId: 'recipes' },
    });
    expect(kept?.state).toMatchObject({ destination: SECRET });

    const mine = await request(server)
      .get('/workspace/recipes')
      .set('Cookie', aliceCookie);
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({
      status: 'restored',
      state: { destination: SECRET },
    });

    const theirs = await request(server)
      .get('/workspace/recipes')
      .set('Cookie', bobCookie);
    expect(theirs.status).toBe(200);
    expect(JSON.stringify(theirs.body)).not.toContain(SECRET);
    expect((theirs.body as WorkspaceResponse).status).toBe('restored');

    await prisma.workspaceState.update({
      where: { id: row?.id },
      data: {
        schemaVersion: 99,
        state: {
          schemaVersion: 99,
          destination: 'unknown-version-secret',
          selectedRecordId: null,
          tabs: [],
          filters: {},
          sort: null,
          scroll: null,
        },
      },
    });
    const unknown = await request(server)
      .get('/workspace/recipes')
      .set('Cookie', aliceCookie);
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual({
      status: 'landing',
      reason: 'unknown-version',
    });
    expect(JSON.stringify(unknown.body)).not.toContain(
      'unknown-version-secret',
    );

    await prisma.workspaceState.update({
      where: { id: row?.id },
      data: {
        schemaVersion: 1,
        state: ['not', 'a', 'document'],
      },
    });
    const invalid = await request(server)
      .get('/workspace/recipes')
      .set('Cookie', aliceCookie);
    expect(invalid.body).toEqual({ status: 'landing', reason: 'invalid' });

    await prisma.workspaceState.update({
      where: { id: row?.id },
      data: {
        schemaVersion: 1,
        state: {
          schemaVersion: 1,
          destination: SECRET,
          selectedRecordId: null,
          tabs: [],
          filters: { password: 'hunter2' },
          sort: null,
          scroll: null,
        },
      },
    });
    const forbidden = await request(server)
      .get('/workspace/recipes')
      .set('Cookie', aliceCookie);
    expect(forbidden.body).toEqual({ status: 'landing', reason: 'invalid' });
    expect(JSON.stringify(forbidden.body)).not.toContain('hunter2');
    expect(JSON.stringify(forbidden.body)).not.toContain(SECRET);

    const off = await request(server)
      .patch('/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(off.status).toBe(200);
    const disabled = await request(server)
      .get('/workspace/recipes')
      .set('Cookie', aliceCookie);
    expect(disabled.body).toEqual({
      status: 'landing',
      reason: 'unauthorized',
    });
    expect(JSON.stringify(disabled.body)).not.toContain(SECRET);
    const stillThere = await prisma.workspaceState.findFirst({
      where: { userId: aliceId, moduleId: 'recipes' },
    });
    expect(stillThere).not.toBeNull();

    const on = await request(server)
      .patch('/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ enabled: true });
    expect(on.status).toBe(200);
  });

  it('keeps a sample note in its household and drops the module when it is disabled', async () => {
    const server = app.getHttpServer();
    const enabled = await request(server)
      .patch('/modules/sample')
      .set('Cookie', adminCookie)
      .send({ enabled: true });
    expect(enabled.status).toBe(200);

    const created = await request(server)
      .post('/sample/notes')
      .set('Cookie', aliceCookie)
      .send({ title: 'Reference loaf' });
    expect(created.status).toBe(201);
    const noteId = (created.body as { id: string }).id;

    const mine = await request(server)
      .get('/sample/notes')
      .set('Cookie', aliceCookie);
    expect(mine.status).toBe(200);
    expect(mine.body).toEqual({
      notes: [{ id: noteId, title: 'Reference loaf', fileAssetId: null }],
    });

    const theirs = await request(server)
      .get('/sample/notes')
      .set('Cookie', bobCookie);
    expect(theirs.status).toBe(200);
    expect(JSON.stringify(theirs.body)).not.toContain('Reference loaf');

    const commands = await request(server)
      .get('/commands')
      .set('Cookie', aliceCookie);
    expect(
      (commands.body as Array<{ id: string }>).some(
        (command) => command.id === 'sample.remove-note',
      ),
    ).toBe(true);

    const found = await request(server)
      .get('/search')
      .query({ q: 'loaf' })
      .set('Cookie', aliceCookie);
    expect(found.status).toBe(200);
    expect(JSON.stringify(found.body)).toContain('Reference loaf');
    const hidden = await request(server)
      .get('/search')
      .query({ q: 'loaf' })
      .set('Cookie', bobCookie);
    expect(JSON.stringify(hidden.body)).not.toContain('Reference loaf');

    const off = await request(server)
      .patch('/modules/sample')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(off.status).toBe(200);
    const gone = await request(server)
      .get('/commands')
      .set('Cookie', aliceCookie);
    expect(
      (gone.body as Array<{ id: string }>).some((command) =>
        command.id.startsWith('sample.'),
      ),
    ).toBe(false);
    const stored = await prisma.sampleNote.findFirst({
      where: { id: noteId, deletedAt: null },
    });
    expect(stored?.title).toBe('Reference loaf');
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
