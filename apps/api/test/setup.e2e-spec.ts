import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { GENERATED_PASSWORD_LENGTH } from '../src/auth/password-policy.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { LastActiveAdminError } from '../src/users/last-admin.js';
import { UsersService } from '../src/users/users.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the setup database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the setup database tests.',
  );
}

const STRONG = 'correct-horse-battery-staple';
const EMAIL_SUFFIX = '@setup-test.example';
const USERNAME_PREFIX = 'setup-';
const HOUSEHOLD_PREFIX = 'Setup ';
const GUESSES = [
  'password',
  'password123',
  'admin',
  'changeme',
  'vita',
  'secret',
];

describe('first-run setup and user administration', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let users: UserRepository;
  let households: HouseholdRepository;
  let userAdmin: UsersService;
  let previousHouseholds: string[] = [];
  const previousLoginMax = process.env.LOGIN_MAX_ATTEMPTS;

  beforeAll(async () => {
    process.env.LOGIN_MAX_ATTEMPTS = '30';
    prisma = new PrismaService();
    await prisma.$connect();
    users = new UserRepository(prisma);
    households = new HouseholdRepository(prisma);
    const existing = await prisma.household.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    previousHouseholds = existing.map((household) => household.name);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    userAdmin = app.get(UsersService);
  });

  beforeEach(async () => {
    await resetAccounts(prisma);
  });

  afterAll(async () => {
    if (previousLoginMax === undefined) {
      delete process.env.LOGIN_MAX_ATTEMPTS;
    } else {
      process.env.LOGIN_MAX_ATTEMPTS = previousLoginMax;
    }
    if (prisma !== undefined) {
      await resetAccounts(prisma);
      for (const name of previousHouseholds) {
        await prisma.household.create({ data: { name } });
      }
    }
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await prisma.$disconnect();
    }
  });

  it('completes setup once, then rejects every later call', async () => {
    const server = app.getHttpServer();
    const before = await request(server).get('/setup/status');
    expect(before.status).toBe(200);
    expect(before.body).toEqual({ complete: false });

    const created = await request(server)
      .post('/setup')
      .send({
        email: `Ada${EMAIL_SUFFIX}`,
        username: `${USERNAME_PREFIX}ada`,
        displayName: 'Ada',
        householdName: `${HOUSEHOLD_PREFIX}Home`,
        password: STRONG,
        role: 'MEMBER',
      });

    expect(created.status).toBe(201);
    expect(created.body.user).toMatchObject({
      email: `ada${EMAIL_SUFFIX}`,
      username: `${USERNAME_PREFIX}ada`,
      displayName: 'Ada',
      role: 'ADMIN',
      active: true,
    });
    expect(created.body.household).toMatchObject({
      name: `${HOUSEHOLD_PREFIX}Home`,
    });
    expect(created.body.membership).toMatchObject({
      userId: created.body.user.id,
      householdId: created.body.household.id,
      role: 'ADMIN',
    });
    expect(created.body.password).toBeUndefined();
    expect(JSON.stringify(created.body)).not.toContain(STRONG);
    expect(JSON.stringify(created.body)).not.toContain('passwordHash');

    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: created.body.user.id as string },
    });
    expect(stored.passwordHash?.startsWith('$argon2id$')).toBe(true);
    expect(stored.passwordHash).toContain('m=19456,t=2,p=1');
    expect(stored.passwordHash).not.toContain(STRONG);
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
    expect(await prisma.household.count()).toBe(1);

    const after = await request(server).get('/setup/status');
    expect(after.body).toEqual({ complete: true });

    const again = await request(server)
      .post('/setup')
      .send({
        email: `other${EMAIL_SUFFIX}`,
        username: `${USERNAME_PREFIX}other`,
        displayName: 'Other',
        householdName: `${HOUSEHOLD_PREFIX}Other`,
        password: STRONG,
      });
    expect(again.status).toBe(409);
    expect(again.body.message).toBe('Setup is already complete.');
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
    expect((await households.findDefault())?.name).toBe(
      `${HOUSEHOLD_PREFIX}Home`,
    );

    const cookie = await login(server, `ada${EMAIL_SUFFIX}`, STRONG);
    const me = await request(server).get('/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('ADMIN');
    expect(me.body.householdRole).toBe('ADMIN');
    expect(me.body.activeHousehold.name).toBe(`${HOUSEHOLD_PREFIX}Home`);
  });

  it('names an existing default household and stays closed after that admin is inactive', async () => {
    const server = app.getHttpServer();
    await households.create(`${HOUSEHOLD_PREFIX}Old`);
    const created = await request(server)
      .post('/setup')
      .send({
        username: `${USERNAME_PREFIX}ada`,
        displayName: 'Ada',
        householdName: `${HOUSEHOLD_PREFIX}New`,
        password: STRONG,
      });
    expect(created.status).toBe(201);
    expect(await prisma.household.count()).toBe(1);
    expect(created.body.household.name).toBe(`${HOUSEHOLD_PREFIX}New`);

    await users.deactivate(created.body.user.id as string);
    const status = await request(server).get('/setup/status');
    expect(status.body).toEqual({ complete: true });
    const again = await request(server)
      .post('/setup')
      .send({
        username: `${USERNAME_PREFIX}second`,
        displayName: 'Second',
        householdName: `${HOUSEHOLD_PREFIX}Again`,
        password: STRONG,
      });
    expect(again.status).toBe(409);
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
  });

  it('lets only one of two concurrent setup calls create an admin', async () => {
    const server = app.getHttpServer();
    const [left, right] = await Promise.all([
      request(server).post('/setup').send(setupBody('left')),
      request(server).post('/setup').send(setupBody('right')),
    ]);
    const statuses = [left.status, right.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    const failure = left.status === 409 ? left : right;
    expect(failure.body.message).toBe('Setup is already complete.');
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
    expect(await prisma.household.count()).toBe(1);
    expect(await prisma.householdMember.count()).toBe(1);
  });

  it('never creates a user with a default or guessable password', async () => {
    const server = app.getHttpServer();
    const admin = await request(server)
      .post('/setup')
      .send({
        username: `${USERNAME_PREFIX}ada`,
        displayName: 'Ada',
        householdName: `${HOUSEHOLD_PREFIX}Home`,
      });
    expect(admin.status).toBe(201);
    expect(typeof admin.body.password).toBe('string');
    expect(admin.body.password).toHaveLength(GENERATED_PASSWORD_LENGTH);
    expect(JSON.stringify(admin.body)).not.toContain('passwordHash');
    for (const guess of GUESSES) {
      expect(admin.body.password).not.toBe(guess);
    }

    const adminCookie = await login(
      server,
      `${USERNAME_PREFIX}ada`,
      admin.body.password as string,
    );
    for (const guess of GUESSES) {
      const rejected = await request(server)
        .post('/auth/login')
        .send({ identifier: `${USERNAME_PREFIX}ada`, password: guess });
      expect(rejected.status).toBe(401);
    }

    const weak = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}weak`,
        displayName: 'Weak',
        role: 'MEMBER',
        password: 'changeme',
      });
    expect(weak.status).toBe(400);
    expect(weak.body.message).not.toContain('changeme');
    expect(
      await prisma.user.findUnique({
        where: { username: `${USERNAME_PREFIX}weak` },
      }),
    ).toBeNull();

    const blank = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}blank`,
        displayName: 'Blank',
        role: 'MEMBER',
        password: '',
      });
    expect(blank.status).toBe(400);

    const created = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}sam`,
        displayName: 'Sam',
        role: 'MEMBER',
        householdRole: 'ADMIN',
      });
    expect(created.status).toBe(201);
    expect(created.body.user.role).toBe('MEMBER');
    expect(created.body.membership.role).toBe('ADMIN');
    expect(created.body.password).toHaveLength(GENERATED_PASSWORD_LENGTH);
    expect(created.body.user).not.toHaveProperty('password');
    expect(JSON.stringify(created.body.user)).not.toContain('passwordHash');
    const issued = created.body.password as string;
    for (const guess of [...GUESSES, `${USERNAME_PREFIX}sam`, 'Sam']) {
      expect(issued).not.toBe(guess);
      const rejected = await request(server)
        .post('/auth/login')
        .send({ identifier: `${USERNAME_PREFIX}sam`, password: guess });
      expect(rejected.status).toBe(401);
    }

    const stored = await prisma.user.findUniqueOrThrow({
      where: { username: `${USERNAME_PREFIX}sam` },
    });
    expect(stored.passwordHash?.startsWith('$argon2id$')).toBe(true);
    expect(stored.passwordHash).not.toContain(issued);

    const memberCookie = await login(server, `${USERNAME_PREFIX}sam`, issued);
    const me = await request(server)
      .get('/auth/me')
      .set('Cookie', memberCookie);
    expect(me.body.user.role).toBe('MEMBER');
    expect(me.body.householdRole).toBe('ADMIN');

    const listed = await request(server)
      .get('/users')
      .set('Cookie', adminCookie);
    expect(listed.status).toBe(200);
    expect(JSON.stringify(listed.body)).not.toContain(issued);
    expect(JSON.stringify(listed.body)).not.toContain('passwordHash');
    expect(JSON.stringify(listed.body)).not.toContain(admin.body.password);
  });

  it('rejects user creation before setup and keeps the two roles distinct', async () => {
    const server = app.getHttpServer();
    const early = await request(server)
      .post('/users')
      .send({
        username: `${USERNAME_PREFIX}early`,
        displayName: 'Early',
        role: 'MEMBER',
        password: STRONG,
      });
    expect(early.status).toBe(401);

    await request(server)
      .post('/setup')
      .send({
        username: `${USERNAME_PREFIX}ada`,
        displayName: 'Ada',
        householdName: `${HOUSEHOLD_PREFIX}Home`,
        password: STRONG,
      });
    const adminCookie = await login(server, `${USERNAME_PREFIX}ada`, STRONG);
    const created = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        email: `Sam${EMAIL_SUFFIX}`,
        displayName: 'Sam',
        role: 'ADMIN',
        householdRole: 'MEMBER',
        password: STRONG,
      });
    expect(created.status).toBe(201);
    expect(created.body.password).toBeUndefined();
    expect(created.body.user.role).toBe('ADMIN');
    expect(created.body.membership.role).toBe('MEMBER');

    const memberCookie = await login(server, `sam${EMAIL_SUFFIX}`, STRONG);
    const me = await request(server)
      .get('/auth/me')
      .set('Cookie', memberCookie);
    expect(me.body.user.role).toBe('ADMIN');
    expect(me.body.householdRole).toBe('MEMBER');

    const duplicate = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        email: `sam${EMAIL_SUFFIX}`,
        displayName: 'Sam Again',
        role: 'MEMBER',
        password: STRONG,
      });
    expect(duplicate.status).toBe(409);

    await prisma.session.deleteMany();
    await prisma.householdMember.deleteMany();
    await prisma.household.deleteMany();
    const afterRemoval = await login(server, `${USERNAME_PREFIX}ada`, STRONG);
    const missingHousehold = await request(server)
      .post('/users')
      .set('Cookie', afterRemoval)
      .send({
        username: `${USERNAME_PREFIX}late`,
        displayName: 'Late',
        role: 'MEMBER',
        password: STRONG,
      });
    expect(missingHousehold.status).toBe(409);
    expect(missingHousehold.body.message).toMatch(/default household/i);
    expect(
      await prisma.user.findUnique({
        where: { username: `${USERNAME_PREFIX}late` },
      }),
    ).toBeNull();
  });

  it('forbids anonymous callers and instance members, including household admins', async () => {
    const server = app.getHttpServer();
    const anonymous = await request(server).get('/users');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    await request(server)
      .post('/setup')
      .send({
        username: `${USERNAME_PREFIX}ada`,
        displayName: 'Ada',
        householdName: `${HOUSEHOLD_PREFIX}Home`,
        password: STRONG,
      });
    const adminCookie = await login(server, `${USERNAME_PREFIX}ada`, STRONG);
    const member = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}member`,
        displayName: 'Member',
        role: 'MEMBER',
        householdRole: 'ADMIN',
        password: STRONG,
      });
    expect(member.status).toBe(201);
    const memberCookie = await login(
      server,
      `${USERNAME_PREFIX}member`,
      STRONG,
    );

    for (const call of [
      request(server).get('/users').set('Cookie', memberCookie),
      request(server)
        .post('/users')
        .set('Cookie', memberCookie)
        .send({
          username: `${USERNAME_PREFIX}nope`,
          displayName: 'Nope',
          role: 'MEMBER',
          password: STRONG,
        }),
      request(server)
        .patch(`/users/${member.body.user.id as string}`)
        .set('Cookie', memberCookie)
        .send({ displayName: 'Changed' }),
      request(server)
        .post(`/users/${member.body.user.id as string}/deactivate`)
        .set('Cookie', memberCookie),
      request(server)
        .post(`/users/${member.body.user.id as string}/password`)
        .set('Cookie', memberCookie)
        .send({ password: STRONG }),
    ]) {
      const response = await call;
      expect(response.status).toBe(403);
      expect(response.body.message).toBe('Admin role is required.');
    }
  });

  it('protects the last active admin from demotion and deactivation', async () => {
    const server = app.getHttpServer();
    const first = await request(server).post('/setup').send(setupBody('ada'));
    expect(first.status).toBe(201);
    const cookie = await login(server, `${USERNAME_PREFIX}ada`, STRONG);
    const adminId = first.body.user.id as string;

    const demote = await request(server)
      .patch(`/users/${adminId}`)
      .set('Cookie', cookie)
      .send({ role: 'MEMBER' });
    expect(demote.status).toBe(409);
    expect(demote.body.message).toMatch(/cannot be demoted/);

    const deactivate = await request(server)
      .post(`/users/${adminId}/deactivate`)
      .set('Cookie', cookie);
    expect(deactivate.status).toBe(409);
    expect(deactivate.body.message).toMatch(/cannot be deactivated/);

    const renamed = await request(server)
      .patch(`/users/${adminId}`)
      .set('Cookie', cookie)
      .send({ displayName: 'Ada Lovelace' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({
      displayName: 'Ada Lovelace',
      role: 'ADMIN',
      active: true,
    });

    const second = await request(server)
      .post('/users')
      .set('Cookie', cookie)
      .send({
        username: `${USERNAME_PREFIX}bea`,
        displayName: 'Bea',
        role: 'ADMIN',
        password: STRONG,
      });
    expect(second.status).toBe(201);
    const secondId = second.body.user.id as string;

    const demoted = await request(server)
      .patch(`/users/${secondId}`)
      .set('Cookie', cookie)
      .send({ role: 'MEMBER' });
    expect(demoted.status).toBe(200);
    expect(demoted.body.role).toBe('MEMBER');
    const demoteLast = await request(server)
      .patch(`/users/${adminId}`)
      .set('Cookie', cookie)
      .send({ role: 'MEMBER' });
    expect(demoteLast.status).toBe(409);
    const deactivateLast = await request(server)
      .post(`/users/${adminId}/deactivate`)
      .set('Cookie', cookie);
    expect(deactivateLast.status).toBe(409);

    await userAdmin.update(secondId, { role: 'ADMIN' });
    const raced = await Promise.allSettled([
      userAdmin.update(adminId, { role: 'MEMBER' }),
      userAdmin.update(secondId, { role: 'MEMBER' }),
    ]);
    const succeeded = raced.filter((result) => result.status === 'fulfilled');
    const blocked = raced.filter((result) => result.status === 'rejected');
    expect(succeeded).toHaveLength(1);
    expect(blocked).toHaveLength(1);
    expect(blocked[0]).toMatchObject({
      status: 'rejected',
      reason: expect.any(LastActiveAdminError),
    });
    expect(
      await prisma.user.count({ where: { role: 'ADMIN', active: true } }),
    ).toBe(1);

    const remaining = await prisma.user.findFirstOrThrow({
      where: { role: 'ADMIN', active: true },
    });
    await expect(userAdmin.deactivate(remaining.id)).rejects.toBeInstanceOf(
      LastActiveAdminError,
    );
    expect(
      await prisma.user.count({ where: { role: 'ADMIN', active: true } }),
    ).toBe(1);
  });

  it('revokes sessions on deactivation and does not restore them on reactivation', async () => {
    const server = app.getHttpServer();
    await request(server).post('/setup').send(setupBody('ada'));
    const adminCookie = await login(server, `${USERNAME_PREFIX}ada`, STRONG);
    const member = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}sam`,
        displayName: 'Sam',
        role: 'MEMBER',
        password: STRONG,
      });
    const memberId = member.body.user.id as string;
    const memberCookie = await login(server, `${USERNAME_PREFIX}sam`, STRONG);
    const before = await request(server)
      .get('/auth/me')
      .set('Cookie', memberCookie);
    expect(before.status).toBe(200);

    const deactivated = await request(server)
      .post(`/users/${memberId}/deactivate`)
      .set('Cookie', adminCookie);
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.active).toBe(false);

    const sessions = await prisma.session.findMany({
      where: { userId: memberId },
    });
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);

    const stale = await request(server)
      .get('/auth/me')
      .set('Cookie', memberCookie);
    expect(stale.status).toBe(401);
    const loginWhileInactive = await request(server)
      .post('/auth/login')
      .send({ identifier: `${USERNAME_PREFIX}sam`, password: STRONG });
    expect(loginWhileInactive.status).toBe(401);
    expect(loginWhileInactive.body.message).toBe('Invalid credentials.');

    const reactivated = await request(server)
      .post(`/users/${memberId}/reactivate`)
      .set('Cookie', adminCookie);
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.active).toBe(true);
    const stillStale = await request(server)
      .get('/auth/me')
      .set('Cookie', memberCookie);
    expect(stillStale.status).toBe(401);

    const fresh = await login(server, `${USERNAME_PREFIX}sam`, STRONG);
    const me = await request(server).get('/auth/me').set('Cookie', fresh);
    expect(me.status).toBe(200);
    expect(me.body.user.active).toBe(true);
  });

  it('hashes a reset password with Argon2id and revokes existing sessions', async () => {
    const server = app.getHttpServer();
    await request(server).post('/setup').send(setupBody('ada'));
    const adminCookie = await login(server, `${USERNAME_PREFIX}ada`, STRONG);
    const member = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}sam`,
        displayName: 'Sam',
        role: 'MEMBER',
        password: STRONG,
      });
    const memberId = member.body.user.id as string;
    const memberCookie = await login(server, `${USERNAME_PREFIX}sam`, STRONG);

    const reset = await request(server)
      .post(`/users/${memberId}/password`)
      .set('Cookie', adminCookie)
      .send({});
    expect(reset.status).toBe(200);
    expect(reset.body.password).toHaveLength(GENERATED_PASSWORD_LENGTH);
    expect(reset.body.user).not.toHaveProperty('password');
    expect(JSON.stringify(reset.body)).not.toContain('passwordHash');
    const issued = reset.body.password as string;
    for (const guess of [...GUESSES, STRONG]) {
      expect(issued).not.toBe(guess);
    }

    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: memberId },
    });
    expect(stored.passwordHash?.startsWith('$argon2id$')).toBe(true);
    expect(stored.passwordHash).toContain('m=19456,t=2,p=1');
    expect(stored.passwordHash).not.toContain(issued);
    expect(stored.passwordHash).not.toContain(STRONG);

    const sessions = await prisma.session.findMany({
      where: { userId: memberId },
    });
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);
    const stale = await request(server)
      .get('/auth/me')
      .set('Cookie', memberCookie);
    expect(stale.status).toBe(401);

    const oldPassword = await request(server)
      .post('/auth/login')
      .send({ identifier: `${USERNAME_PREFIX}sam`, password: STRONG });
    expect(oldPassword.status).toBe(401);
    const fresh = await login(server, `${USERNAME_PREFIX}sam`, issued);
    const me = await request(server).get('/auth/me').set('Cookie', fresh);
    expect(me.status).toBe(200);

    const explicit = await request(server)
      .post(`/users/${memberId}/password`)
      .set('Cookie', adminCookie)
      .send({ password: 'another-correct-horse' });
    expect(explicit.status).toBe(200);
    expect(explicit.body.password).toBeUndefined();
    expect(JSON.stringify(explicit.body)).not.toContain(
      'another-correct-horse',
    );
    await login(server, `${USERNAME_PREFIX}sam`, 'another-correct-horse');
  });
});

function setupBody(name: string): {
  email: string;
  username: string;
  displayName: string;
  householdName: string;
  password: string;
} {
  return {
    email: `${name}${EMAIL_SUFFIX}`,
    username: `${USERNAME_PREFIX}${name}`,
    displayName: name,
    householdName: `${HOUSEHOLD_PREFIX}${name}`,
    password: STRONG,
  };
}

async function login(
  server: Parameters<typeof request>[0],
  identifier: string,
  password: string,
): Promise<string> {
  const response = await request(server)
    .post('/auth/login')
    .send({ identifier, password });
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
  const pair = match?.split(';')[0];
  if (pair === undefined || pair === '') {
    throw new Error('Login did not set a session cookie.');
  }
  return pair;
}

async function resetAccounts(prisma: PrismaService): Promise<void> {
  const owned = await prisma.user.findMany({
    where: {
      OR: [
        { role: 'ADMIN' },
        { username: { startsWith: USERNAME_PREFIX } },
        { email: { endsWith: EMAIL_SUFFIX } },
      ],
    },
    select: { id: true },
  });
  const ids = owned.map((user) => user.id);
  await prisma.session.deleteMany();
  await prisma.householdMember.deleteMany();
  await prisma.household.deleteMany();
  if (ids.length > 0) {
    await prisma.userDataRecord.deleteMany({
      where: { createdById: { in: ids } },
    });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
}
