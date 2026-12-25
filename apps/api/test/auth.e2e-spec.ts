import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import {
  hashSessionToken,
  openSessionToken,
} from '../src/auth/session-token.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { stampCreatedAt } from './stamp-created-at.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the auth database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the auth database tests.',
  );
}

const PASSWORD = 'correct-horse-battery';
const EMAIL_SUFFIX = '@auth-test.example';
const USERNAME_PREFIX = 'auth-';
const HOUSEHOLD_PREFIX = 'Auth ';
const INVALID = 'Invalid credentials.';

describe('password authentication', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let users: UserRepository;
  let households: HouseholdRepository;
  let hasher: PasswordHasher;
  const previousLoginMax = process.env.LOGIN_MAX_ATTEMPTS;

  beforeAll(async () => {
    process.env.LOGIN_MAX_ATTEMPTS = '2';
    prisma = new PrismaService();
    await prisma.$connect();
    users = new UserRepository(prisma);
    households = new HouseholdRepository(prisma);
    hasher = new PasswordHasher();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(async () => {
    await removeAuthFixtures(prisma);
  });

  afterAll(async () => {
    if (previousLoginMax === undefined) {
      delete process.env.LOGIN_MAX_ATTEMPTS;
    } else {
      process.env.LOGIN_MAX_ATTEMPTS = previousLoginMax;
    }
    if (prisma !== undefined) {
      await removeAuthFixtures(prisma);
    }
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await prisma.$disconnect();
    }
  });

  it('starts a session for a valid login and keeps the two roles distinct', async () => {
    const home = await households.create(`${HOUSEHOLD_PREFIX}Home`);
    const later = await households.create(`${HOUSEHOLD_PREFIX}Later`);
    await stampCreatedAt(prisma, 'household', [home.id, later.id]);
    const ada = await users.create({
      email: `Ada${EMAIL_SUFFIX}`,
      username: `${USERNAME_PREFIX}ada`,
      displayName: 'Ada',
      role: 'ADMIN',
      passwordHash: await hasher.hash(PASSWORD),
    });
    await households.addMember({
      userId: ada.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: ada.id,
      householdId: later.id,
      role: 'ADMIN',
    });

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: `  ADA${EMAIL_SUFFIX} `, password: PASSWORD });

    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({
      id: ada.id,
      email: `ada${EMAIL_SUFFIX}`,
      username: `${USERNAME_PREFIX}ada`,
      role: 'ADMIN',
      active: true,
    });
    expect(login.body.householdRole).toBe('MEMBER');
    expect(login.body.activeHousehold).toEqual({
      id: home.id,
      name: home.name,
    });
    expect(login.body.memberships).toHaveLength(2);
    const serialized = JSON.stringify(login.body);
    expect(serialized).not.toContain(PASSWORD);
    expect(serialized).not.toContain('passwordHash');

    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: ada.id },
    });
    expect(stored.passwordHash?.startsWith('$argon2id$')).toBe(true);
    expect(stored.passwordHash).toContain('m=19456,t=2,p=1');
    expect(serialized).not.toContain(stored.passwordHash ?? '');

    const header = cookieHeader(login.headers['set-cookie']);
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=Lax/i);
    const pair = sessionCookie(login.headers['set-cookie']);
    const signed = pair.slice(`${SESSION_COOKIE_NAME}=`.length);
    const token = openSessionToken(signed, process.env.SESSION_SECRET ?? '');
    expect(token).not.toBeNull();
    const session = await prisma.session.findFirstOrThrow({
      where: { userId: ada.id },
    });
    expect(session.tokenHash).toBe(hashSessionToken(token ?? ''));
    expect(session.tokenHash).not.toBe(signed);
    expect(session.householdId).toBe(home.id);
    expect(session.revokedAt).toBeNull();
    const ttlMs = 14 * 24 * 60 * 60 * 1000;
    expect(session.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + ttlMs - 60_000,
    );
    expect(session.expiresAt.getTime()).toBeLessThan(
      Date.now() + ttlMs + 60_000,
    );

    const byUsername = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: `${USERNAME_PREFIX}ADA`, password: PASSWORD });
    expect(byUsername.status).toBe(200);
    expect(byUsername.body.user.id).toBe(ada.id);

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', pair);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(ada.id);
    expect(me.body.householdRole).toBe('MEMBER');
  });

  it('uses one generic error for a bad password, an unknown user, and an inactive user', async () => {
    const ada = await users.create({
      email: `ada${EMAIL_SUFFIX}`,
      displayName: 'Ada',
      role: 'MEMBER',
      passwordHash: await hasher.hash(PASSWORD),
    });
    const server = app.getHttpServer();
    const wrongPassword = 'not-the-password';

    const wrong = await request(server)
      .post('/auth/login')
      .send({ identifier: ada.email ?? '', password: wrongPassword });
    const unknown = await request(server)
      .post('/auth/login')
      .send({ identifier: `missing${EMAIL_SUFFIX}`, password: wrongPassword });

    await users.deactivate(ada.id);
    const inactive = await request(server)
      .post('/auth/login')
      .send({ identifier: ada.email ?? '', password: PASSWORD });

    expect(wrong.status).toBe(401);
    expect(wrong.body.message).toBe(INVALID);
    expect(unknown.status).toBe(401);
    expect(unknown.body.message).toBe(INVALID);
    expect(inactive.status).toBe(401);
    expect(inactive.body.message).toBe(INVALID);
    for (const response of [wrong, unknown, inactive]) {
      const text = JSON.stringify(response.body);
      expect(text).not.toContain(wrongPassword);
      expect(text).not.toContain(PASSWORD);
      expect(response.headers['set-cookie']).toBeUndefined();
    }
    expect(await prisma.session.count({ where: { userId: ada.id } })).toBe(0);
  });

  it('rate limits login attempts for one identifier', async () => {
    const email = `locked${EMAIL_SUFFIX}`;
    await users.create({
      email,
      displayName: 'Locked',
      role: 'MEMBER',
      passwordHash: await hasher.hash(PASSWORD),
    });
    const server = app.getHttpServer();

    const first = await request(server)
      .post('/auth/login')
      .send({ identifier: email, password: 'nope' });
    const second = await request(server)
      .post('/auth/login')
      .send({ identifier: email, password: 'nope' });
    const blocked = await request(server)
      .post('/auth/login')
      .send({ identifier: email, password: PASSWORD });

    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toBe(
      'Too many login attempts. Try again later.',
    );
    expect(blocked.headers['retry-after']).toMatch(/^[1-9][0-9]*$/);
    expect(JSON.stringify(blocked.body)).not.toContain(PASSWORD);
    const locked = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await prisma.session.count({ where: { userId: locked.id } })).toBe(
      0,
    );
  });

  it('invalidates the session on logout and leaves another session working', async () => {
    const ada = await users.create({
      username: `${USERNAME_PREFIX}logout`,
      displayName: 'Ada',
      role: 'MEMBER',
      passwordHash: await hasher.hash(PASSWORD),
    });
    const server = app.getHttpServer();
    const first = await login(server, ada.username ?? '', PASSWORD);
    const second = await login(server, ada.username ?? '', PASSWORD);

    const logout = await request(server)
      .post('/auth/logout')
      .set('Cookie', first.cookie);
    expect(logout.status).toBe(204);
    expect(cookieHeader(logout.headers['set-cookie'])).toMatch(
      /vita_session=/i,
    );

    const revoked = await prisma.session.findFirst({
      where: { userId: ada.id, revokedAt: { not: null } },
    });
    expect(revoked).not.toBeNull();

    const closed = await request(server)
      .get('/auth/me')
      .set('Cookie', first.cookie);
    expect(closed.status).toBe(401);
    const open = await request(server)
      .get('/auth/me')
      .set('Cookie', second.cookie);
    expect(open.status).toBe(200);
    expect(open.body.user.id).toBe(ada.id);
  });

  it('guards module changes for anonymous, member, and instance admin', async () => {
    const home = await households.create(`${HOUSEHOLD_PREFIX}Guarded`);
    const admin = await users.create({
      username: `${USERNAME_PREFIX}admin`,
      displayName: 'Admin',
      role: 'ADMIN',
      passwordHash: await hasher.hash(PASSWORD),
    });
    const member = await users.create({
      username: `${USERNAME_PREFIX}member`,
      displayName: 'Member',
      role: 'MEMBER',
      passwordHash: await hasher.hash(PASSWORD),
    });
    await households.addMember({
      userId: admin.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: member.id,
      householdId: home.id,
      role: 'ADMIN',
    });

    const server = app.getHttpServer();
    const anonymous = await request(server)
      .patch('/modules/sample')
      .send({ enabled: true });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    const memberLogin = await login(server, member.username ?? '', PASSWORD);
    expect(memberLogin.body.user.role).toBe('MEMBER');
    expect(memberLogin.body.householdRole).toBe('ADMIN');
    const forbidden = await request(server)
      .patch('/modules/sample')
      .set('Cookie', memberLogin.cookie)
      .send({ enabled: true });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.message).toMatch(/Admin role is required/);

    const adminLogin = await login(server, admin.username ?? '', PASSWORD);
    expect(adminLogin.body.user.role).toBe('ADMIN');
    expect(adminLogin.body.householdRole).toBe('MEMBER');
    const allowed = await request(server)
      .patch('/modules/sample')
      .set('Cookie', adminLogin.cookie)
      .send({ enabled: true });
    expect(allowed.status).toBe(200);
    expect(allowed.body).toMatchObject({ id: 'sample', enabled: true });

    const restored = await request(server)
      .patch('/modules/sample')
      .set('Cookie', adminLogin.cookie)
      .send({ enabled: false });
    expect(restored.status).toBe(200);
  });

  it('moves the active household when that membership is gone', async () => {
    const home = await households.create(`${HOUSEHOLD_PREFIX}First`);
    const later = await households.create(`${HOUSEHOLD_PREFIX}Second`);
    await stampCreatedAt(prisma, 'household', [home.id, later.id]);
    const ada = await users.create({
      username: `${USERNAME_PREFIX}move`,
      displayName: 'Ada',
      role: 'MEMBER',
      passwordHash: await hasher.hash(PASSWORD),
    });
    const firstMembership = await households.addMember({
      userId: ada.id,
      householdId: home.id,
      role: 'ADMIN',
    });
    await households.addMember({
      userId: ada.id,
      householdId: later.id,
      role: 'MEMBER',
    });

    const server = app.getHttpServer();
    const loggedIn = await login(server, ada.username ?? '', PASSWORD);
    expect(loggedIn.body.activeHousehold?.id).toBe(home.id);
    expect(loggedIn.body.householdRole).toBe('ADMIN');

    await prisma.householdMember.delete({ where: { id: firstMembership.id } });
    const me = await request(server)
      .get('/auth/me')
      .set('Cookie', loggedIn.cookie);
    expect(me.status).toBe(200);
    expect(me.body.activeHousehold).toEqual({ id: later.id, name: later.name });
    expect(me.body.householdRole).toBe('MEMBER');
    expect(me.body.user.role).toBe('MEMBER');

    const session = await prisma.session.findFirstOrThrow({
      where: { userId: ada.id, revokedAt: null },
    });
    expect(session.householdId).toBe(later.id);
  });

  it('rejects a missing session on GET /auth/me', async () => {
    const response = await request(app.getHttpServer()).get('/auth/me');
    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Authentication is required.');
  });
});

interface LoginBody {
  user: { id: string; role: string };
  householdRole: string | null;
  activeHousehold: { id: string; name: string } | null;
}

async function login(
  server: Parameters<typeof request>[0],
  identifier: string,
  password: string,
): Promise<{ body: LoginBody; cookie: string }> {
  const response = await request(server)
    .post('/auth/login')
    .send({ identifier, password });
  expect(response.status).toBe(200);
  return {
    body: response.body as LoginBody,
    cookie: sessionCookie(response.headers['set-cookie']),
  };
}

function cookieHeader(setCookie: string | string[] | undefined): string {
  if (Array.isArray(setCookie)) {
    return setCookie.join('\n');
  }
  return setCookie ?? '';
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

async function removeAuthFixtures(prisma: PrismaService): Promise<void> {
  const owned = await prisma.user.findMany({
    where: {
      OR: [
        { username: { startsWith: USERNAME_PREFIX } },
        { email: { endsWith: EMAIL_SUFFIX } },
      ],
    },
    select: { id: true },
  });
  const homes = await prisma.household.findMany({
    where: { name: { startsWith: HOUSEHOLD_PREFIX } },
    select: { id: true },
  });
  const userIds = owned.map((user) => user.id);
  const householdIds = homes.map((household) => household.id);
  if (userIds.length > 0 || householdIds.length > 0) {
    await prisma.session.deleteMany({
      where: {
        OR: [
          ...(userIds.length > 0 ? [{ userId: { in: userIds } }] : []),
          ...(householdIds.length > 0
            ? [{ householdId: { in: householdIds } }]
            : []),
        ],
      },
    });
  }
  if (userIds.length > 0 || householdIds.length > 0) {
    await prisma.householdMember.deleteMany({
      where: {
        OR: [
          ...(userIds.length > 0 ? [{ userId: { in: userIds } }] : []),
          ...(householdIds.length > 0
            ? [{ householdId: { in: householdIds } }]
            : []),
        ],
      },
    });
  }
  if (userIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  if (householdIds.length > 0) {
    await prisma.household.deleteMany({ where: { id: { in: householdIds } } });
  }
}
