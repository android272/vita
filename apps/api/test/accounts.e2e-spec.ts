import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bootstrapHousehold } from '../src/repository/bootstrap-household.js';
import {
  HouseholdMembershipExistsError,
  HouseholdNotFoundError,
  HouseholdRepository,
} from '../src/repository/household.repository.js';
import {
  InstanceSettingNotFoundError,
  InstanceSettingRepository,
} from '../src/repository/instance-setting.repository.js';
import { toUserAccount } from '../src/repository/user-account.js';
import { InvalidUserInputError } from '../src/repository/user-input.js';
import {
  UserAlreadyExistsError,
  UserNotFoundError,
  UserRepository,
} from '../src/repository/user.repository.js';
import { stampCreatedAt } from './stamp-created-at.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the account database tests.',
  );
}

const usernamePrefix = 'acct-';
const emailSuffix = '@accounts-test.example';
const settingPrefix = 'test.accounts.';

describe('accounts', () => {
  let prisma: PrismaService;
  let users: UserRepository;
  let households: HouseholdRepository;
  let settings: InstanceSettingRepository;
  let previousHouseholdName: string | null = null;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    users = new UserRepository(prisma);
    households = new HouseholdRepository(prisma);
    settings = new InstanceSettingRepository(prisma);
    const existing = await prisma.household.findFirst();
    previousHouseholdName = existing?.name ?? null;
  });

  beforeEach(async () => {
    await prisma.instanceSetting.deleteMany({
      where: { key: { startsWith: settingPrefix } },
    });
    await prisma.session.deleteMany();
    await prisma.householdMember.deleteMany();
    await prisma.household.deleteMany();
    const owned = await prisma.user.findMany({
      where: {
        OR: [
          { username: { startsWith: usernamePrefix } },
          { email: { endsWith: emailSuffix } },
        ],
      },
      select: { id: true },
    });
    if (owned.length > 0) {
      const ids = owned.map((user) => user.id);
      await prisma.session.deleteMany({ where: { userId: { in: ids } } });
      await prisma.userDataRecord.deleteMany({
        where: { createdById: { in: ids } },
      });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
  });

  afterAll(async () => {
    if (prisma === undefined) {
      return;
    }
    await prisma.session.deleteMany();
    await prisma.householdMember.deleteMany();
    await prisma.household.deleteMany();
    if (previousHouseholdName !== null) {
      await prisma.household.create({ data: { name: previousHouseholdName } });
    }
    await prisma.$disconnect();
  });

  it('has the account tables after migrate', async () => {
    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('User', 'Household', 'HouseholdMember', 'InstanceSetting')
      ORDER BY table_name
    `;

    expect(tables.map((row) => row.table_name)).toEqual([
      'Household',
      'HouseholdMember',
      'InstanceSetting',
      'User',
    ]);
  });

  it('bootstraps a default household and still allows another household', async () => {
    const created = await bootstrapHousehold(prisma, '  First Home  ');
    const again = await bootstrapHousehold(prisma, 'Second Home');
    const extra = await households.create('  Second Home  ');
    await stampCreatedAt(prisma, 'household', [created.id, extra.id]);

    expect(again.id).toBe(created.id);
    expect(again.name).toBe('First Home');
    expect(extra.id).not.toBe(created.id);
    expect(extra.name).toBe('Second Home');
    expect(await prisma.household.count()).toBe(2);
    expect((await households.findDefault())?.id).toBe(created.id);

    const renamed = await households.rename(created.id, '  Renamed Home  ');
    expect(renamed.id).toBe(created.id);
    expect(renamed.name).toBe('Renamed Home');
    expect((await households.findById(extra.id))?.name).toBe('Second Home');

    await prisma.session.deleteMany();
    await prisma.householdMember.deleteMany();
    await prisma.household.deleteMany();
    await expect(
      households.rename('00000000-0000-4000-8000-000000000099', 'Home'),
    ).rejects.toBeInstanceOf(HouseholdNotFoundError);
    await expect(bootstrapHousehold(prisma, '   ')).rejects.toThrow(
      /Household name is empty/,
    );
  });

  it('resolves a raced bootstrap to the default household', async () => {
    const [left, right] = await Promise.all([
      bootstrapHousehold(prisma, 'Left Home'),
      bootstrapHousehold(prisma, 'Right Home'),
    ]);

    expect(left.id).toBe(right.id);
    expect(right.name).toBe(left.name);
    expect(await prisma.household.count()).toBe(1);
  });

  it('stores memberships separately from the instance role', async () => {
    const home = await households.create('Home');
    const other = await households.create('Other');
    const ada = await users.create({
      email: `Ada${emailSuffix}`,
      username: `${usernamePrefix}ada`,
      displayName: 'Ada',
      role: 'ADMIN',
      passwordHash: 'stored-hash-value',
    });
    const grace = await users.create({
      username: `${usernamePrefix}grace`,
      displayName: 'Grace',
      role: 'MEMBER',
      passwordHash: 'stored-hash-value',
    });

    const adaHome = await households.addMember({
      userId: ada.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    const adaOther = await households.addMember({
      userId: ada.id,
      householdId: other.id,
      role: 'ADMIN',
    });
    const graceHome = await households.addMember({
      userId: grace.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await stampCreatedAt(prisma, 'householdMember', [adaHome.id, graceHome.id]);

    expect(ada.role).toBe('ADMIN');
    expect(adaHome.role).toBe('MEMBER');
    expect(adaOther.role).toBe('ADMIN');
    expect(adaHome.householdId).toBe(home.id);
    expect((await households.findMembership(ada.id, home.id))?.id).toBe(
      adaHome.id,
    );
    expect(
      (await households.listMembers(home.id)).map((row) => row.id),
    ).toEqual([adaHome.id, graceHome.id]);

    const duplicate = households.addMember({
      userId: ada.id,
      householdId: home.id,
      role: 'ADMIN',
    });
    await expect(duplicate).rejects.toBeInstanceOf(
      HouseholdMembershipExistsError,
    );
    expect(await prisma.householdMember.count()).toBe(3);

    await expect(
      prisma.householdMember.create({
        data: {
          userId: ada.id,
          householdId: home.id,
          role: 'ADMIN',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      households.addMember({
        userId: '00000000-0000-4000-8000-000000000088',
        householdId: home.id,
        role: 'MEMBER',
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
    await expect(
      households.addMember({
        userId: ada.id,
        householdId: '00000000-0000-4000-8000-000000000077',
        role: 'MEMBER',
      }),
    ).rejects.toBeInstanceOf(HouseholdNotFoundError);
  });

  it('creates, finds, and deactivates a user', async () => {
    const created = await users.create({
      email: `Ada${emailSuffix}`,
      username: `${usernamePrefix}Ada`,
      displayName: '  Ada Lovelace  ',
      role: 'ADMIN',
      passwordHash: 'stored-hash-value',
    });

    expect(created.email).toBe(`ada${emailSuffix}`);
    expect(created.username).toBe(`${usernamePrefix}ada`);
    expect(created.displayName).toBe('Ada Lovelace');
    expect(created.role).toBe('ADMIN');
    expect(created.active).toBe(true);
    expect(created.passwordHash).toBe('stored-hash-value');
    expect(toUserAccount(created)).not.toHaveProperty('passwordHash');

    expect((await users.findById(created.id))?.id).toBe(created.id);
    expect((await users.findByEmail(`ADA${emailSuffix}`))?.id).toBe(created.id);
    expect((await users.findByUsername(`${usernamePrefix}ADA`))?.id).toBe(
      created.id,
    );

    const inactive = await users.deactivate(created.id);
    expect(inactive.active).toBe(false);
    expect((await users.findById(created.id))?.active).toBe(false);
    expect((await users.findByEmail(`ada${emailSuffix}`))?.active).toBe(false);
    expect((await users.deactivate(created.id)).active).toBe(false);

    expect((await users.reactivate(created.id)).active).toBe(true);
    expect((await users.reactivate(created.id)).active).toBe(true);

    const missingId = '00000000-0000-4000-8000-000000000099';
    await expect(users.deactivate(missingId)).rejects.toBeInstanceOf(
      UserNotFoundError,
    );
    await expect(users.findById('not-a-uuid')).rejects.toBeInstanceOf(
      InvalidUserInputError,
    );
  });

  it('rejects a duplicate identity and allows two users with no email', async () => {
    await users.create({
      email: `shared${emailSuffix}`,
      username: `${usernamePrefix}first`,
      displayName: 'First',
      role: 'MEMBER',
      passwordHash: 'hash-first',
    });

    const duplicateEmail = users.create({
      email: `Shared${emailSuffix}`,
      username: `${usernamePrefix}second`,
      displayName: 'Second',
      role: 'MEMBER',
      passwordHash: 'hash-second',
    });
    await expect(duplicateEmail).rejects.toBeInstanceOf(UserAlreadyExistsError);
    await expect(duplicateEmail).rejects.toMatchObject({ field: 'email' });

    await users.create({
      username: `${usernamePrefix}second`,
      displayName: 'Second',
      role: 'MEMBER',
      passwordHash: 'hash-second',
    });
    const duplicateUsername = users.create({
      username: `${usernamePrefix}SECOND`,
      displayName: 'Third',
      role: 'ADMIN',
      passwordHash: 'hash-third',
    });
    await expect(duplicateUsername).rejects.toMatchObject({
      field: 'username',
    });

    await users.create({
      username: `${usernamePrefix}third`,
      displayName: 'Third',
      role: 'MEMBER',
      passwordHash: 'hash-third',
    });
    const stored = await prisma.user.findMany({
      where: { username: { startsWith: usernamePrefix } },
      orderBy: { username: 'asc' },
    });
    expect(stored.map((user) => user.email)).toEqual([
      `shared${emailSuffix}`,
      null,
      null,
    ]);

    await expect(
      users.create({
        displayName: 'Nobody',
        role: 'MEMBER',
        passwordHash: 'hash-nobody',
      }),
    ).rejects.toBeInstanceOf(InvalidUserInputError);
  });

  it('stores instance settings by key', async () => {
    const key = `${settingPrefix}unitSystem`;
    expect(await settings.findByKey(key)).toBeNull();

    const created = await settings.set(`  ${key}  `, 'metric');
    expect(created.key).toBe(key);
    expect(created.value).toBe('metric');

    const updated = await settings.set(key, { system: 'imperial' });
    expect(updated.id).toBe(created.id);
    expect(updated.value).toEqual({ system: 'imperial' });
    expect(await prisma.instanceSetting.count({ where: { key } })).toBe(1);

    const listed = await settings.list();
    expect(listed.some((row) => row.key === key)).toBe(true);

    const cleared = await settings.set(`${settingPrefix}cleared`, null);
    expect(cleared.value).toBeNull();

    await settings.remove(key);
    expect(await settings.findByKey(key)).toBeNull();
    await expect(settings.remove(key)).rejects.toBeInstanceOf(
      InstanceSettingNotFoundError,
    );
  });
});
