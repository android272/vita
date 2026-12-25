import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { NotificationService } from '../src/notifications/notification.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the notification tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the notification tests.',
  );
}

const PASSWORD = 'notification-member-password';
const run = crypto.randomUUID().slice(0, 8);
const SECRET_TITLE = `${run} saffron broth`;
const PRIVATE_TITLE = `${run} private cake`;
const HOUSEHOLD_TITLE = `${run} weeknight stew`;

describe('privacy notifications and delivery-time re-authorization', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let notifications: NotificationService;
  let homeId = '';
  let cookId = '';
  let memberId = '';
  let adminId = '';
  let cookCookie = '';
  let memberCookie = '';
  let adminCookie = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Notify ${run} Home`);
    homeId = home.id;

    const cook = await users.create({
      username: `note-cook-${run}`,
      displayName: 'Cook',
      role: 'MEMBER',
      passwordHash,
    });
    const member = await users.create({
      username: `note-member-${run}`,
      displayName: 'Member',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `note-admin-${run}`,
      displayName: 'Admin',
      role: 'ADMIN',
      passwordHash,
    });
    cookId = cook.id;
    memberId = member.id;
    adminId = admin.id;
    await households.addMember({
      userId: cook.id,
      householdId: home.id,
      role: 'MEMBER',
    });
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

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    notifications = app.get(NotificationService);
    cookCookie = await login(app, `note-cook-${run}`, PASSWORD);
    memberCookie = await login(app, `note-member-${run}`, PASSWORD);
    adminCookie = await login(app, `note-admin-${run}`, PASSWORD);

    const enabled = await request(app.getHttpServer())
      .patch('/modules/sample')
      .set('Cookie', adminCookie)
      .send({ enabled: true });
    expect(enabled.status, JSON.stringify(enabled.body)).toBe(200);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      if (homeId !== '') {
        await prisma.notification.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.sampleNote.deleteMany({ where: { householdId: homeId } });
        await prisma.userModulePrivacy.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.recordPrivacyController.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.session.deleteMany({ where: { householdId: homeId } });
        await prisma.householdMember.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.household.deleteMany({ where: { id: homeId } });
      }
      const ids = [cookId, memberId, adminId].filter((id) => id !== '');
      if (ids.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: ids } } });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
      await prisma.instanceModule.updateMany({
        where: { moduleId: 'sample' },
        data: { enabled: false },
      });
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('does not deliver protected content after access is revoked', async () => {
    const noteId = await createNote(HOUSEHOLD_TITLE);
    await notifications.enqueue({
      recipientUserId: memberId,
      householdId: homeId,
      moduleId: 'sample',
      permission: 'sample:read',
      eventName: 'sample.note.saved',
      eventId: `${run}-revoke`,
      resourceType: 'sample-note',
      resourceId: noteId,
    });

    const visible = await request(app.getHttpServer())
      .get('/notifications')
      .set('Cookie', memberCookie);
    expect(visible.status, JSON.stringify(visible.body)).toBe(200);
    expect(JSON.stringify(visible.body)).toContain(HOUSEHOLD_TITLE);

    await prisma.sampleNote.update({
      where: { id: noteId },
      data: { visibility: 'PRIVATE' },
    });

    const revoked = await request(app.getHttpServer())
      .get('/notifications')
      .set('Cookie', memberCookie);
    expect(revoked.status, JSON.stringify(revoked.body)).toBe(200);
    expect(JSON.stringify(revoked.body)).not.toContain(HOUSEHOLD_TITLE);
    const delivered = (
      revoked.body.notifications as Array<{ body: string; title: string }>
    ).find(
      (entry) =>
        entry.body.includes(HOUSEHOLD_TITLE) ||
        entry.title.includes(HOUSEHOLD_TITLE),
    );
    expect(delivered).toBeUndefined();
  });

  it('omits private and Sensitive content from notification previews', async () => {
    const sensitiveId = await createNote(SECRET_TITLE);
    await prisma.sampleNote.update({
      where: { id: sensitiveId },
      data: { sensitivity: 'SENSITIVE' },
    });
    await notifications.enqueue({
      recipientUserId: cookId,
      householdId: homeId,
      moduleId: 'sample',
      permission: 'sample:read',
      eventName: 'sample.note.saved',
      eventId: `${run}-sensitive`,
      resourceType: 'sample-note',
      resourceId: sensitiveId,
    });

    const sensitive = await request(app.getHttpServer())
      .get('/notifications')
      .set('Cookie', cookCookie);
    expect(sensitive.status).toBe(200);
    expect(JSON.stringify(sensitive.body)).not.toContain(SECRET_TITLE);

    const privateId = await createNote(PRIVATE_TITLE);
    await prisma.sampleNote.update({
      where: { id: privateId },
      data: { visibility: 'PRIVATE' },
    });
    await notifications.enqueue({
      recipientUserId: cookId,
      householdId: homeId,
      moduleId: 'sample',
      permission: 'sample:read',
      eventName: 'sample.note.saved',
      eventId: `${run}-private`,
      resourceType: 'sample-note',
      resourceId: privateId,
    });
    const privatePreview = await request(app.getHttpServer())
      .get('/notifications')
      .set('Cookie', cookCookie);
    expect(privatePreview.status).toBe(200);
    expect(JSON.stringify(privatePreview.body)).not.toContain(PRIVATE_TITLE);
  });

  it('never names a Hidden module and drops Disabled module notifications', async () => {
    const noteId = await createNote(`${run} hidden note`);
    await prisma.userModulePrivacy.upsert({
      where: {
        userId_householdId_moduleId: {
          userId: memberId,
          householdId: homeId,
          moduleId: 'sample',
        },
      },
      create: {
        userId: memberId,
        householdId: homeId,
        moduleId: 'sample',
        hidden: true,
        locked: false,
      },
      update: { hidden: true, locked: false },
    });
    await notifications.enqueue({
      recipientUserId: memberId,
      householdId: homeId,
      moduleId: 'sample',
      permission: 'sample:read',
      eventName: 'sample.note.saved',
      eventId: `${run}-hidden`,
      resourceType: 'sample-note',
      resourceId: noteId,
    });
    const hidden = await request(app.getHttpServer())
      .get('/notifications')
      .set('Cookie', memberCookie);
    expect(hidden.status).toBe(200);
    expect(JSON.stringify(hidden.body)).not.toContain('Sample');
    expect(JSON.stringify(hidden.body)).not.toContain(`${run} hidden note`);
    const hiddenRow = (
      hidden.body.notifications as Array<{
        moduleId: string | null;
        discreet: boolean;
      }>
    ).find((entry) => entry.discreet && entry.moduleId === null);
    expect(hiddenRow).toBeDefined();

    await prisma.userModulePrivacy.update({
      where: {
        userId_householdId_moduleId: {
          userId: memberId,
          householdId: homeId,
          moduleId: 'sample',
        },
      },
      data: { hidden: false, locked: true },
    });
    const locked = await request(app.getHttpServer())
      .get('/notifications')
      .set('Cookie', memberCookie);
    expect(locked.status).toBe(200);
    expect(JSON.stringify(locked.body)).not.toContain(`${run} hidden note`);

    const disabled = await request(app.getHttpServer())
      .patch('/modules/sample')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disabled.status).toBe(200);
    const afterDisable = await request(app.getHttpServer())
      .get('/notifications')
      .set('Cookie', memberCookie);
    expect(afterDisable.status).toBe(200);
    expect(JSON.stringify(afterDisable.body)).not.toContain(
      `${run} hidden note`,
    );
    expect(JSON.stringify(afterDisable.body)).not.toContain(HOUSEHOLD_TITLE);
    const enabled = await request(app.getHttpServer())
      .patch('/modules/sample')
      .set('Cookie', adminCookie)
      .send({ enabled: true });
    expect(enabled.status).toBe(200);
  });

  async function createNote(title: string): Promise<string> {
    const created = await request(app.getHttpServer())
      .post('/sample/notes')
      .set('Cookie', cookCookie)
      .send({ title });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return created.body.id as string;
  }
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
  const cookie = response.headers['set-cookie'];
  const header = Array.isArray(cookie) ? cookie[0] : cookie;
  if (header === undefined) {
    throw new Error('Login did not set a session cookie.');
  }
  expect(header).toContain(SESSION_COOKIE_NAME);
  return header;
}
