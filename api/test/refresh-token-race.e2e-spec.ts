import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RefreshTokenService } from '../src/modules/auth/tokens/refresh-token.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createUser, resetDatabase } from './support/database';
import { testConfig } from './support/test-config';

// Needs PostgreSQL only: both races are between database transactions.
describe('refresh token revocation racing a rotation', () => {
  const prisma = new PrismaService(testConfig({ DATABASE_URL: process.env.DATABASE_URL }));
  const tokens = new RefreshTokenService(prisma);
  let userId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    userId = (await createUser(prisma)).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function waitForBlockedSessions(expected: number): Promise<void> {
    await vi.waitFor(
      async () => {
        const rows = await prisma.$queryRaw<{ blocked: number }[]>`
          SELECT count(*)::int AS blocked FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        expect(rows[0]?.blocked).toBe(expected);
      },
      { timeout: 3_000 },
    );
  }

  // Locks the owner's row, so the rotation stops at the foreign key check of the successor:
  // inserted, not committed. The revocation starts there; both finish once the lock is released.
  async function revokeDuringRotation<T>(presented: string, revoke: () => Promise<T>) {
    const running = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const rotation = tokens.rotate(presented);
      await waitForBlockedSessions(1);
      const revocation = revoke();
      await waitForBlockedSessions(2);
      return { rotation, revocation };
    });
    return Promise.all([running.rotation, running.revocation]);
  }

  function usableTokens(): Promise<number> {
    return prisma.refreshToken.count({ where: { revokedAt: null } });
  }

  it('logout also revokes the successor that is not committed yet', async () => {
    const session = await tokens.issue(userId);

    const [rotation, owner] = await revokeDuringRotation(session.token, () =>
      tokens.revokeFamilyOf(session.token),
    );

    expect(rotation.outcome).toBe('rotated');
    expect(owner).toBe(userId);
    expect(await usableTokens()).toBe(0);
  });

  it('reuse detection also revokes the successor that is not committed yet', async () => {
    const first = await tokens.issue(userId);
    const second = await tokens.rotate(first.token);
    if (second.outcome !== 'rotated') {
      throw new Error('The first rotation was rejected');
    }

    const [rotation, replay] = await revokeDuringRotation(second.refreshToken.token, () =>
      tokens.rotate(first.token),
    );

    expect(rotation.outcome).toBe('rotated');
    expect(replay.outcome).toBe('rejected');
    expect(await usableTokens()).toBe(0);
  });
});
