import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AuditService } from '../src/audit/audit.service.js';
import { AccessGrantService } from '../src/authorization/access-grant.service.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { IdentityService } from '../src/users/identity.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the audit database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the audit database tests.',
  );
}

const PASSWORD = 'audit-member-password';
const run = crypto.randomUUID().slice(0, 8);

describe('mandatory audit and access history', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let audit: AuditService;
  let grants: AccessGrantService;
  let identity: IdentityService;
  let uploadsDir = '';
  let homeId = '';
  let memberId = '';
  let cookId = '';
  let adminId = '';
  let memberCookie = '';
  let cookCookie = '';
  let adminCookie = '';

  beforeAll(async () => {
    uploadsDir = mkdtempSync(join(tmpdir(), 'vita-audit-'));
    process.env.UPLOADS_DIR = uploadsDir;

    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Audit ${run} Home`);
    homeId = home.id;

    const member = await users.create({
      username: `audit-a-${run}`,
      displayName: 'Audit member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `audit-b-${run}`,
      displayName: 'Audit cook',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `audit-admin-${run}`,
      displayName: 'Audit admin',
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
    audit = app.get(AuditService);
    grants = app.get(AccessGrantService);
    identity = app.get(IdentityService);
    await prisma.instanceModule.updateMany({
      where: { moduleId: { in: ['recipes', 'food-log'] } },
      data: { enabled: true },
    });
    memberCookie = await login(app, `audit-a-${run}`, PASSWORD);
    cookCookie = await login(app, `audit-b-${run}`, PASSWORD);
    adminCookie = await login(app, `audit-admin-${run}`, PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      if (homeId !== '') {
        await prisma.foodLogEntry.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.recipe.deleteMany({ where: { householdId: homeId } });
        await prisma.fileAsset.deleteMany({ where: { householdId: homeId } });
        await prisma.userSetting.deleteMany({ where: { householdId: homeId } });
        await prisma.session.deleteMany({ where: { householdId: homeId } });
        await prisma.householdMember.deleteMany({
          where: { householdId: homeId },
        });
        await prisma.household.deleteMany({ where: { id: homeId } });
      }
      const ids = [memberId, cookId, adminId].filter((id) => id !== '');
      if (ids.length > 0) {
        await prisma.accessGrant.deleteMany({
          where: {
            OR: [
              { grantorUserId: { in: ids } },
              { granteeUserId: { in: ids } },
              { ownerUserId: { in: ids } },
            ],
          },
        });
        await prisma.session.deleteMany({ where: { userId: { in: ids } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
    if (uploadsDir !== '') {
      rmSync(uploadsDir, { recursive: true, force: true });
    }
  });

  it('records creates, updates, deletes, admin actions, downloads, exports, and Sensitive reads', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({
        title: `${run} soup`,
        servings: 2,
        ingredients: [{ quantity: '1', unit: 'cup', name: 'water' }],
      });
    expect(created.status).toBe(201);
    const recipeId = created.body.id as string;

    const listed = await request(server)
      .get(`/recipes/${recipeId}`)
      .set('Cookie', memberCookie);
    expect(listed.status).toBe(200);

    const updated = await request(server)
      .patch(`/recipes/${recipeId}`)
      .set('Cookie', memberCookie)
      .send({ title: `${run} stew` });
    expect(updated.status).toBe(200);

    const entry = await request(server)
      .post('/food-log')
      .set('Cookie', memberCookie)
      .send({
        userId: memberId,
        eatenAt: '2026-12-20T12:00:00.000Z',
        title: `${run} lunch`,
      });
    expect(entry.status).toBe(201);
    const entryId = entry.body.id as string;

    const ownerRead = await request(server)
      .get(`/food-log/${entryId}`)
      .set('Cookie', memberCookie);
    expect(ownerRead.status).toBe(200);
    await grants.sharePersonal({
      actorUserId: memberId,
      ownerUserId: memberId,
      granteeUserId: cookId,
      moduleId: 'food-log',
      profileId: 'view-only',
      catalog: {
        permissions: ['food_log:read', 'food_log:write'],
        capabilities: [],
        accessProfiles: [],
      },
      householdId: homeId,
    });
    const crossRead = await request(server)
      .get(`/food-log/${entryId}`)
      .set('Cookie', cookCookie);
    expect(crossRead.status).toBe(200);

    const png = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 20, g: 40, b: 60 },
      },
    })
      .png()
      .toBuffer();
    const uploaded = await request(server)
      .post('/files')
      .set('Cookie', memberCookie)
      .field('personal', 'true')
      .attach('file', png, { filename: 'audit.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(201);
    const fileId = uploaded.body.id as string;
    const download = await request(server)
      .get(`/files/${fileId}/content`)
      .set('Cookie', memberCookie);
    expect(download.status).toBe(200);

    const reset = await request(server)
      .post(`/users/${cookId}/password`)
      .set('Cookie', adminCookie)
      .send({ password: 'replacement-horse-battery' });
    expect(reset.status).toBe(200);
    cookCookie = await login(
      app,
      `audit-b-${run}`,
      'replacement-horse-battery',
    );

    const provisioned = await identity.createIdentity(
      {
        displayName: `Audit child ${run}`,
        householdId: homeId,
      },
      adminId,
    );
    await identity.activateLogin(
      provisioned.id,
      { username: `audit-child-${run}`, password: PASSWORD },
      adminId,
    );

    await audit.recordExport({
      actor: { userId: memberId, kind: 'USER' },
      resourceType: 'recipe',
      resourceId: recipeId,
      moduleId: 'recipes',
      householdId: homeId,
    });
    await audit.recordRead({
      actor: { userId: memberId, kind: 'USER' },
      resourceType: 'care-note',
      resourceId: crypto.randomUUID(),
      moduleId: 'care',
      householdId: homeId,
      ownerUserId: memberId,
      sensitivity: 'SENSITIVE',
      readKind: 'sensitive',
    });

    const recipeEvents = await prisma.auditEvent.findMany({
      where: { resourceId: recipeId },
    });
    expect(recipeEvents.map((row) => row.action).sort()).toEqual(
      ['CREATED', 'EXPORTED', 'UPDATED'].sort(),
    );
    expect(
      recipeEvents.every(
        (row) => JSON.stringify(row.metadata ?? {}).includes('stew') === false,
      ),
    ).toBe(true);
    expect(
      recipeEvents.every(
        (row) => JSON.stringify(row).includes(`${run} soup`) === false,
      ),
    ).toBe(true);

    const ordinaryReads = await prisma.auditEvent.count({
      where: {
        resourceId: recipeId,
        action: { in: ['PERSONAL_READ', 'SENSITIVE_READ'] },
      },
    });
    expect(ordinaryReads).toBe(0);

    const personalRead = await prisma.auditEvent.findFirst({
      where: {
        resourceId: entryId,
        action: 'PERSONAL_READ',
        actorUserId: cookId,
      },
    });
    expect(personalRead).not.toBeNull();

    const downloadRow = await prisma.auditEvent.findFirst({
      where: { resourceId: fileId, action: 'DOWNLOADED' },
    });
    expect(downloadRow).not.toBeNull();

    const resetRow = await prisma.auditEvent.findFirst({
      where: {
        resourceId: cookId,
        action: 'ADMIN_ACTION',
      },
    });
    expect(resetRow?.metadata).toMatchObject({ adminAction: 'password_reset' });
    expect(resetRow?.metadata).not.toHaveProperty('password');
    expect(JSON.stringify(resetRow ?? {})).not.toContain(
      'replacement-horse-battery',
    );

    const provisionRow = await prisma.auditEvent.findFirst({
      where: {
        resourceId: provisioned.id,
        action: 'ADMIN_ACTION',
      },
    });
    expect(provisionRow).not.toBeNull();

    const sensitive = await prisma.auditEvent.findFirst({
      where: { actorUserId: memberId, action: 'SENSITIVE_READ' },
    });
    expect(sensitive).not.toBeNull();

    const deleted = await request(server)
      .delete(`/recipes/${recipeId}`)
      .set('Cookie', memberCookie);
    expect(deleted.status).toBe(204);
    const deleteRow = await prisma.auditEvent.findFirst({
      where: { resourceId: recipeId, action: 'DELETED' },
    });
    expect(deleteRow).not.toBeNull();
  });

  it('does not write one audit row per ordinary household recipe read', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({ title: `${run} read check`, servings: 1 });
    expect(created.status).toBe(201);
    const recipeId = created.body.id as string;
    await request(server).get(`/recipes/${recipeId}`).set('Cookie', cookCookie);
    await request(server).get(`/recipes/${recipeId}`).set('Cookie', cookCookie);
    const reads = await prisma.auditEvent.count({
      where: {
        resourceId: recipeId,
        action: { in: ['PERSONAL_READ', 'PRIVATE_READ', 'SENSITIVE_READ'] },
      },
    });
    expect(reads).toBe(0);
  });

  it('rejects UPDATE and DELETE against audit rows in PostgreSQL', async () => {
    const row = await prisma.auditEvent.findFirst({
      where: { actorUserId: memberId },
    });
    expect(row).not.toBeNull();
    await expect(
      prisma.$executeRaw`UPDATE "AuditEvent" SET "action" = 'UPDATED' WHERE "id" = ${row!.id}::uuid`,
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.$executeRaw`DELETE FROM "AuditEvent" WHERE "id" = ${row!.id}::uuid`,
    ).rejects.toThrow(/append-only/);
  });

  it('lets a user hide the access-history UI while logging continues', async () => {
    const server = app.getHttpServer();
    const hidden = await request(server)
      .put('/settings/values/core.hideAccessHistory')
      .set('Cookie', memberCookie)
      .send({ value: true });
    expect(hidden.status).toBe(200);

    const before = await prisma.auditEvent.count({
      where: { actorUserId: memberId, action: 'CREATED' },
    });
    const created = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({ title: `${run} hidden ui`, servings: 1 });
    expect(created.status).toBe(201);
    const after = await prisma.auditEvent.count({
      where: { actorUserId: memberId, action: 'CREATED' },
    });
    expect(after).toBe(before + 1);

    const history = await request(server)
      .get('/audit/history')
      .set('Cookie', memberCookie);
    expect(history.status).toBe(200);
    expect(history.body.hidden).toBe(true);
    expect(Array.isArray(history.body.events)).toBe(true);

    const disable = await request(server)
      .put('/settings/values/core.auditEnabled')
      .set('Cookie', adminCookie)
      .send({ value: false });
    expect(disable.status).toBeGreaterThanOrEqual(400);
    expect(audit.loggingEnabled()).toBe(true);
  });

  it('shows a user only their own actions and Personal-record activity', async () => {
    const history = await request(app.getHttpServer())
      .get('/audit/history')
      .set('Cookie', cookCookie);
    expect(history.status).toBe(200);
    const events = history.body.events as Array<{
      actorUserId: string | null;
      ownerUserId: string | null;
      resourceType: string;
    }>;
    expect(
      events.every(
        (event) => event.actorUserId === cookId || event.ownerUserId === cookId,
      ),
    ).toBe(true);
    expect(
      events.some(
        (event) =>
          event.resourceType === 'recipe' && event.actorUserId === memberId,
      ),
    ).toBe(false);
    expect(
      events.some(
        (event) =>
          event.resourceType === 'user' &&
          event.ownerUserId === cookId &&
          event.actorUserId !== cookId,
      ),
    ).toBe(true);
  });

  it('shows an admin password reset in the affected user access history', async () => {
    const resetRows = await prisma.auditEvent.findMany({
      where: {
        resourceId: cookId,
        action: 'ADMIN_ACTION',
        ownerUserId: cookId,
      },
    });
    const resetRow = resetRows.find(
      (row) =>
        row.metadata !== null &&
        typeof row.metadata === 'object' &&
        !Array.isArray(row.metadata) &&
        row.metadata.adminAction === 'password_reset',
    );
    expect(resetRow?.actorUserId).toBe(adminId);
    expect(resetRow?.metadata).toMatchObject({ adminAction: 'password_reset' });

    const history = await request(app.getHttpServer())
      .get('/audit/history')
      .set('Cookie', cookCookie);
    expect(history.status).toBe(200);
    const events = history.body.events as Array<{
      id: string;
      actorUserId: string | null;
      ownerUserId: string | null;
      resourceId: string | null;
      action: string;
    }>;
    expect(
      events.some(
        (event) =>
          event.id === resetRow?.id &&
          event.actorUserId === adminId &&
          event.ownerUserId === cookId &&
          event.action === 'ADMIN_ACTION',
      ),
    ).toBe(true);
  });

  it('re-checks authorization when navigating from an audit entry', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/recipes')
      .set('Cookie', memberCookie)
      .send({ title: `${run} navigate`, servings: 1 });
    expect(created.status).toBe(201);
    const recipeId = created.body.id as string;
    const event = await prisma.auditEvent.findFirst({
      where: { resourceId: recipeId, action: 'CREATED' },
    });
    expect(event).not.toBeNull();

    const open = await request(server)
      .get(`/audit/events/${event!.id}/resource`)
      .set('Cookie', memberCookie);
    expect(open.status).toBe(200);
    expect(open.body).toMatchObject({
      available: true,
      href: `/recipes/${recipeId}`,
      status: 'available',
    });
    expect(JSON.stringify(open.body)).not.toContain(`${run} navigate`);

    const removed = await request(server)
      .delete(`/recipes/${recipeId}`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(204);
    const gone = await request(server)
      .get(`/audit/events/${event!.id}/resource`)
      .set('Cookie', memberCookie);
    expect(gone.status).toBe(200);
    expect(gone.body.available).toBe(false);
    expect(gone.body.status).toBe('deleted');
    expect(gone.body.href).toBeNull();
    expect(JSON.stringify(gone.body)).not.toContain(`${run} navigate`);

    const other = await request(server)
      .get(`/audit/events/${event!.id}/resource`)
      .set('Cookie', cookCookie);
    expect(other.status).toBe(404);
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
