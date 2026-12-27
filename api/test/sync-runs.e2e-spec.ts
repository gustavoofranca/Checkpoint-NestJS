import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SyncStatus, SyncTrigger } from '../src/generated/prisma/client';
import { SyncRunsService } from '../src/modules/sync/sync-runs.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './support/database';
import { liveDependencies, testConfig } from './support/test-config';

describe('sync run progress', () => {
  const prisma = new PrismaService(testConfig({ DATABASE_URL: liveDependencies().DATABASE_URL }));
  const runs = new SyncRunsService(prisma);

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  function find(id: string) {
    return prisma.syncRun.findUniqueOrThrow({
      where: { id },
      select: { status: true, gamesProcessed: true, gamesFailed: true },
    });
  }

  it('records the counts of a running sync', async () => {
    const id = await runs.start(SyncTrigger.MANUAL);

    await runs.progress(id, { gamesProcessed: 2, gamesFailed: 1 });

    expect(await find(id)).toEqual({
      status: SyncStatus.RUNNING,
      gamesProcessed: 2,
      gamesFailed: 1,
    });
  });

  it('leaves a finished run as it ended', async () => {
    const id = await runs.start(SyncTrigger.MANUAL);
    await runs.succeed(id, { gamesProcessed: 3, gamesFailed: 1 });

    await runs.progress(id, { gamesProcessed: 2, gamesFailed: 0 });

    expect(await find(id)).toEqual({
      status: SyncStatus.SUCCEEDED,
      gamesProcessed: 3,
      gamesFailed: 1,
    });
  });

  it('leaves a run closed as interrupted unchanged', async () => {
    const id = await runs.start(SyncTrigger.SCHEDULED);
    await runs.failInterrupted();

    await runs.progress(id, { gamesProcessed: 5, gamesFailed: 2 });

    expect(await find(id)).toEqual({
      status: SyncStatus.FAILED,
      gamesProcessed: 0,
      gamesFailed: 0,
    });
  });

  it('does not throw when there is no run to write to', async () => {
    await expect(
      runs.progress(randomUUID(), { gamesProcessed: 1, gamesFailed: 0 }),
    ).resolves.toBeUndefined();
  });
});
