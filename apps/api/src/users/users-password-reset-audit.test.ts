import { describe, expect, it, vi } from 'vitest';
import { PasswordHasher } from '../auth/password-hasher.js';
import { UsersService } from './users.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';

describe('admin password reset audit', () => {
  it('refuses to reset a password when AuditService is missing', async () => {
    const users = {
      findById: vi.fn(async () => ({
        id: USER_ID,
        email: 'sam@example.com',
        username: 'sam',
        displayName: 'Sam',
      })),
    };
    const passwords = {
      hash: vi.fn(async () => 'hashed'),
    };
    const service = new UsersService(
      {} as never,
      users as never,
      passwords as unknown as PasswordHasher,
    );
    await expect(
      service.resetPassword(USER_ID, { password: 'correct-horse-battery' }),
    ).rejects.toThrow('Password reset requires AuditService.');
  });

  it('records the admin and the affected user without the password', async () => {
    const recorded: unknown[] = [];
    const tx = {
      user: {
        findUnique: vi.fn(async () => ({ id: USER_ID })),
        update: vi.fn(async () => ({ id: USER_ID })),
      },
      session: {
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      authCredential: {
        upsert: vi.fn(async () => ({ id: 'cred-1' })),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<void>) =>
        fn(tx),
      ),
    };
    const users = {
      findById: vi.fn(async () => ({
        id: USER_ID,
        email: 'sam@example.com',
        username: 'sam',
        displayName: 'Sam',
        role: 'MEMBER',
        active: true,
        accountState: 'LOGIN_ENABLED',
        createdAt: new Date('2026-12-25T00:00:00.000Z'),
        updatedAt: new Date('2026-12-25T00:00:00.000Z'),
      })),
    };
    const passwords = {
      hash: vi.fn(async () => 'hashed'),
    };
    const audit = {
      record: vi.fn(async (input: unknown) => {
        recorded.push(input);
      }),
    };
    const service = new UsersService(
      prisma as never,
      users as never,
      passwords as unknown as PasswordHasher,
      audit as never,
    );

    await service.resetPassword(
      USER_ID,
      { password: 'correct-horse-battery' },
      new Date('2026-12-25T12:00:00.000Z'),
      ADMIN_ID,
    );

    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      actor: { userId: ADMIN_ID, kind: 'USER' },
      action: 'ADMIN_ACTION',
      resourceType: 'user',
      resourceId: USER_ID,
      ownerUserId: USER_ID,
      context: 'ADMIN',
      metadata: { adminAction: 'password_reset' },
    });
    expect(JSON.stringify(recorded[0])).not.toContain('correct-horse-battery');
  });
});
