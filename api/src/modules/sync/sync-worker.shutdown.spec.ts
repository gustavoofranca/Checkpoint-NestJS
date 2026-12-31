import { setImmediate } from 'node:timers/promises';
import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { Worker } from 'bullmq';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testConfig } from '../../../test/support/test-config';
import { ConfigModule } from '../../config/config.module';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS_CLIENT } from '../../redis/redis.constants';
import { BullRootModule } from './bull-root.module';
import { SYNC_QUEUE } from './sync-queue';
import { SyncRunsService } from './sync-runs.service';
import { SyncWorkerModule } from './sync-worker.module';

describe('sync worker shutdown', () => {
  afterEach(() => {
    BullModule.workerClass = Worker;
  });

  it('finishes the job in progress before closing Redis and the database', async () => {
    const events: string[] = [];
    const job = Promise.withResolvers<undefined>();

    // Stands in for the BullMQ worker, which needs Redis. Like the real one, close() resolves only
    // after the job in progress ends, and a second call returns the same promise.
    class BusyWorker {
      private closing: Promise<void> | undefined;

      on(): this {
        return this;
      }

      close(): Promise<void> {
        this.closing ??= (async () => {
          events.push('worker closing');
          await job.promise;
          events.push('worker closed');
        })();
        return this.closing;
      }
    }
    BullModule.workerClass = BusyWorker;

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot(testConfig()), BullRootModule, SyncWorkerModule],
    })
      .overrideProvider(getQueueToken(SYNC_QUEUE))
      .useValue({ upsertJobScheduler: () => Promise.resolve() })
      .overrideProvider(SyncRunsService)
      .useValue({ failInterrupted: () => Promise.resolve(0) })
      .overrideProvider(REDIS_CLIENT)
      .useValue({
        status: 'ready',
        quit: () => {
          events.push('redis closed');
          return Promise.resolve('OK');
        },
      })
      .compile();
    moduleRef.useLogger(false);
    await moduleRef.init();
    vi.spyOn(moduleRef.get(PrismaService), '$disconnect').mockImplementation(() => {
      events.push('database disconnected');
      return Promise.resolve();
    });

    const closing = moduleRef.close();
    await vi.waitFor(() => {
      expect(events).toContain('worker closing');
    });
    // Time for any hook that does not wait for the worker to run.
    await setImmediate();
    const whileTheJobRuns = [...events];
    job.resolve(undefined);
    await closing;

    expect(whileTheJobRuns).toEqual(['worker closing']);
    expect(events.slice(0, 2)).toEqual(['worker closing', 'worker closed']);
    expect(events.slice(2).sort()).toEqual(['database disconnected', 'redis closed']);
  });
});
