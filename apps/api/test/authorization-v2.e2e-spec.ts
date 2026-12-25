import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { AccessGrantService } from '../src/authorization/access-grant.service.js';
import { AuthorizationChangeError } from '../src/authorization/authorization-errors.js';
import { AuthorizationService } from '../src/authorization/authorization.service.js';
import { ManagementService } from '../src/authorization/management.service.js';
import { PrivacyControllerService } from '../src/authorization/privacy-controller.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { IdentityService } from '../src/users/identity.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the authorization database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the authorization database tests.',
  );
}

const PASSWORD = 'correct-horse-battery';
const run = crypto.randomUUID().slice(0, 8);
const FOOD_LOG = {
  permissions: ['food_log:read', 'food_log:write'],
  capabilities: [],
  accessProfiles: [],
};

describe('authorization v2', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let authorization: AuthorizationService;
  let grants: AccessGrantService;
  let management: ManagementService;
  let privacy: PrivacyControllerService;
  let identity: IdentityService;
  let homeId = '';
  let ownerId = '';
  let memberId = '';
  let adminId = '';
  let householdAdminId = '';
  let ownerCookie = '';
  let memberCookie = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Authz ${run} Home`);
    homeId = home.id;

    const owner = await users.create({
      username: `authz-owner-${run}`,
      displayName: 'Owner',
      role: 'MEMBER',
      passwordHash,
    });
    const member = await users.create({
      username: `authz-member-${run}`,
      displayName: 'Member',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `authz-admin-${run}`,
      displayName: 'Admin',
      role: 'ADMIN',
      passwordHash,
    });
    const householdAdmin = await users.create({
      username: `authz-hadm-${run}`,
      displayName: 'Household admin',
      role: 'MEMBER',
      passwordHash,
    });
    ownerId = owner.id;
    memberId = member.id;
    adminId = admin.id;
    householdAdminId = householdAdmin.id;
    for (const user of [owner, member, admin]) {
      await households.addMember({
        userId: user.id,
        householdId: home.id,
        role: 'MEMBER',
      });
    }
    await households.addMember({
      userId: householdAdmin.id,
      householdId: home.id,
      role: 'ADMIN',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    authorization = app.get(AuthorizationService);
    grants = app.get(AccessGrantService);
    management = app.get(ManagementService);
    privacy = app.get(PrivacyControllerService);
    identity = app.get(IdentityService);
    ownerCookie = await login(app, `authz-owner-${run}`, PASSWORD);
    memberCookie = await login(app, `authz-member-${run}`, PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const owned = await prisma.user.findMany({
        where: {
          OR: [
            { username: { startsWith: 'authz-' } },
            { displayName: { contains: run } },
          ],
        },
        select: { id: true },
      });
      const ids = owned.map((user) => user.id);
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
        await prisma.managementModuleGrant.deleteMany({
          where: {
            relationship: {
              OR: [
                { managerUserId: { in: ids } },
                { subjectUserId: { in: ids } },
                { grantedById: { in: ids } },
              ],
            },
          },
        });
        await prisma.managementRelationship.deleteMany({
          where: {
            OR: [
              { managerUserId: { in: ids } },
              { subjectUserId: { in: ids } },
              { grantedById: { in: ids } },
            ],
          },
        });
        await prisma.recordPrivacySelectedUser.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.recordPrivacyController.deleteMany({
          where: {
            OR: [
              { privacyControllerUserId: { in: ids } },
              { householdId: homeId },
            ],
          },
        });
        await prisma.session.deleteMany({ where: { userId: { in: ids } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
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

  it('keeps kitchen module checks on the collaborative household default', async () => {
    const decision = await authorization.authorize(
      {
        userId: memberId,
        householdId: homeId,
        moduleId: 'recipes',
        permission: 'recipes:read',
      },
      { activeHouseholdId: homeId },
    );
    expect(decision.allowed).toBe(true);
  });

  it('denies a personal record to a household member without a share', async () => {
    const decision = await authorization.authorize(
      {
        userId: memberId,
        householdId: homeId,
        moduleId: 'food-log',
        permission: 'food_log:read',
        resource: { type: 'food-log-entry', id: 'entry-1' },
        ownership: { scope: 'PERSONAL', ownerUserId: ownerId },
      },
      { activeHouseholdId: homeId },
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'record-hidden',
    });

    const hidden = await request(app.getHttpServer())
      .post('/authorization/shares')
      .set('Cookie', memberCookie)
      .send({
        ownerUserId: ownerId,
        granteeUserId: memberId,
        moduleId: 'food-log',
        profileId: 'view-only',
        permissions: FOOD_LOG.permissions,
      });
    expect(hidden.status).toBe(403);
  });

  it('revokes a share on the next request of an existing session', async () => {
    const created = await grants.sharePersonal({
      actorUserId: ownerId,
      ownerUserId: ownerId,
      granteeUserId: memberId,
      moduleId: 'food-log',
      profileId: 'view-only',
      catalog: FOOD_LOG,
      householdId: homeId,
    });
    const allowed = await authorization.authorize(
      {
        userId: memberId,
        householdId: homeId,
        moduleId: 'food-log',
        permission: 'food_log:read',
        ownership: { scope: 'PERSONAL', ownerUserId: ownerId },
      },
      { activeHouseholdId: homeId },
    );
    expect(allowed.allowed).toBe(true);

    const revoke = await request(app.getHttpServer())
      .post(`/authorization/shares/${created.id}/revoke`)
      .set('Cookie', ownerCookie);
    expect(revoke.status).toBe(200);

    const denied = await authorization.authorize(
      {
        userId: memberId,
        householdId: homeId,
        moduleId: 'food-log',
        permission: 'food_log:read',
        ownership: { scope: 'PERSONAL', ownerUserId: ownerId },
      },
      { activeHouseholdId: homeId },
    );
    expect(denied).toMatchObject({ allowed: false, reason: 'record-hidden' });

    const stillSignedIn = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', memberCookie);
    expect(stillSignedIn.status).toBe(200);
  });

  it('refuses a server admin granting personal access', async () => {
    await expect(
      grants.sharePersonal({
        actorUserId: adminId,
        ownerUserId: ownerId,
        granteeUserId: adminId,
        moduleId: 'food-log',
        profileId: 'collaborate',
        catalog: FOOD_LOG,
      }),
    ).rejects.toBeInstanceOf(AuthorizationChangeError);

    await expect(
      management.grant({
        actorUserId: adminId,
        managerUserId: adminId,
        subjectUserId: ownerId,
        modules: [
          {
            moduleId: 'food-log',
            profileId: 'collaborate',
            catalog: FOOD_LOG,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(AuthorizationChangeError);
  });

  it('stops a manager from expanding or re-delegating authority', async () => {
    const granted = await management.grant({
      actorUserId: ownerId,
      managerUserId: memberId,
      subjectUserId: ownerId,
      canDelegate: false,
      modules: [
        {
          moduleId: 'food-log',
          profileId: 'view-only',
          catalog: FOOD_LOG,
        },
      ],
    });

    await expect(
      management.grant({
        actorUserId: memberId,
        managerUserId: householdAdminId,
        subjectUserId: ownerId,
        modules: [
          {
            moduleId: 'food-log',
            profileId: 'collaborate',
            catalog: FOOD_LOG,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(AuthorizationChangeError);

    await expect(
      grants.sharePersonal({
        actorUserId: memberId,
        ownerUserId: ownerId,
        granteeUserId: householdAdminId,
        moduleId: 'food-log',
        profileId: 'collaborate',
        catalog: FOOD_LOG,
      }),
    ).rejects.toBeInstanceOf(AuthorizationChangeError);

    await management.revoke(ownerId, granted.id);
  });

  it('lets only the privacy controller change private household visibility', async () => {
    await privacy.changeVisibility({
      actorUserId: ownerId,
      householdId: homeId,
      householdRole: 'MEMBER',
      moduleId: 'recipes',
      resourceType: 'recipe',
      resourceId: `recipe-${run}`,
      createdById: ownerId,
      visibility: 'PRIVATE',
    });

    await expect(
      privacy.changeVisibility({
        actorUserId: householdAdminId,
        householdId: homeId,
        householdRole: 'ADMIN',
        moduleId: 'recipes',
        resourceType: 'recipe',
        resourceId: `recipe-${run}`,
        createdById: ownerId,
        visibility: 'HOUSEHOLD',
      }),
    ).rejects.toBeInstanceOf(AuthorizationChangeError);

    const hidden = await authorization.authorize(
      {
        userId: householdAdminId,
        householdId: homeId,
        moduleId: 'recipes',
        permission: 'recipes:read',
        resource: { type: 'recipe', id: `recipe-${run}` },
        ownership: {
          scope: 'HOUSEHOLD',
          householdId: homeId,
          visibility: 'PRIVATE',
          privacyControllerUserId: ownerId,
        },
      },
      { activeHouseholdId: homeId },
    );
    expect(hidden).toMatchObject({ allowed: false, reason: 'record-hidden' });
  });

  it('records initial managers for a non-login identity and flags them at activation', async () => {
    const child = await identity.createIdentity(
      {
        displayName: `Authz child ${run}`,
        householdId: homeId,
        provisioning: { managers: [ownerId] },
      },
      adminId,
    );
    const created = await prisma.managementRelationship.findFirst({
      where: { subjectUserId: child.id, managerUserId: ownerId },
    });
    expect(created?.status).toBe('ACTIVE');

    await identity.activateLogin(child.id, {
      username: `authz-child-${run}`,
      password: PASSWORD,
    });
    const flagged = await prisma.managementRelationship.findFirst({
      where: { id: created?.id },
    });
    expect(flagged?.status).toBe('PENDING_REVIEW');
    expect(flagged?.reviewRequired).toBe(true);
  });
});

async function login(
  app: INestApplication,
  identifier: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ identifier, password });
  expect(response.status).toBe(200);
  const cookie = response.headers['set-cookie'];
  const header = Array.isArray(cookie) ? cookie[0] : cookie;
  if (header === undefined) {
    throw new Error('Login did not set a session cookie.');
  }
  return header;
}
