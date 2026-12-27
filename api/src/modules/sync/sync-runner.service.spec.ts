import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../prisma/prisma.service';
import { GamesService } from '../games/games.service';
import { type AppDetailsResult, SteamClient } from './steam/steam-client';
import { SYNC_OPTIONS, type SyncOptions, SyncRunner } from './sync-runner.service';
import { type SyncCounts, SyncRunsService } from './sync-runs.service';

const SKIPPED: AppDetailsResult = { outcome: 'rejected', reason: 'no store data' };

const WRITABLE: AppDetailsResult = {
  outcome: 'game',
  game: {
    steamAppId: 1,
    title: 'Hades',
    shortDescription: '',
    headerImageUrl: 'https://shared.akamai.steamstatic.com/header.jpg',
    releaseDate: null,
    developers: [],
    publishers: [],
    isFree: true,
    priceCents: null,
    currency: null,
    genres: [],
  },
};

describe('SyncRunner outcome', () => {
  const runs = { progress: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
  const games = { invalidateCatalog: vi.fn() };
  // Steam requests and progress writes, in the order they happen.
  let events: string[] = [];

  beforeEach(() => {
    vi.resetAllMocks();
    events = [];
  });

  // One app id per answer Steam gives. Only what writing a game without genres touches is faked.
  async function sync(answers: AppDetailsResult[]): Promise<SyncCounts> {
    const pending = [...answers];
    const options: SyncOptions = {
      requestIntervalMs: 0,
      loadAppIds: () => Promise.resolve(answers.map((_, index) => index + 1)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        SyncRunner,
        {
          provide: PrismaService,
          useValue: {
            game: { findUnique: () => Promise.resolve(null) },
            $transaction: () => Promise.resolve(),
          },
        },
        {
          provide: SteamClient,
          useValue: {
            fetchAppDetails: (appId: number) => {
              events.push(`fetch ${String(appId)}`);
              return pending.shift();
            },
          },
        },
        { provide: SyncRunsService, useValue: runs },
        { provide: GamesService, useValue: games },
        { provide: SYNC_OPTIONS, useValue: options },
      ],
    }).compile();
    moduleRef.useLogger(false);
    return moduleRef.get(SyncRunner).run('run-1');
  }

  it('records a run that wrote no game and skipped some as FAILED', async () => {
    const counts = await sync([SKIPPED, SKIPPED]);

    expect(counts).toEqual({ gamesProcessed: 0, gamesFailed: 2 });
    expect(runs.fail).toHaveBeenCalledExactlyOnceWith(
      'run-1',
      { gamesProcessed: 0, gamesFailed: 2 },
      'No game was written: 2 skipped.',
    );
    expect(runs.succeed).not.toHaveBeenCalled();
  });

  it('records a run that wrote a game and skipped another as SUCCEEDED', async () => {
    await sync([WRITABLE, SKIPPED]);

    expect(runs.succeed).toHaveBeenCalledExactlyOnceWith('run-1', {
      gamesProcessed: 1,
      gamesFailed: 1,
    });
    expect(runs.fail).not.toHaveBeenCalled();
    expect(games.invalidateCatalog).toHaveBeenCalledOnce();
  });

  it('writes the counts after each game, before the next one is fetched', async () => {
    runs.progress.mockImplementation((runId: string, counts: SyncCounts) => {
      events.push(
        `${runId}: ${String(counts.gamesProcessed)} written, ${String(counts.gamesFailed)} skipped`,
      );
    });

    await sync([WRITABLE, SKIPPED]);

    expect(events).toEqual([
      'fetch 1',
      'run-1: 1 written, 0 skipped',
      'fetch 2',
      'run-1: 1 written, 1 skipped',
    ]);
  });

  it('still succeeds when a progress write is rejected', async () => {
    runs.progress.mockRejectedValue(new Error('connection lost'));

    const counts = await sync([WRITABLE, WRITABLE]);

    expect(counts).toEqual({ gamesProcessed: 2, gamesFailed: 0 });
    expect(runs.progress).toHaveBeenCalledTimes(2);
    expect(runs.succeed).toHaveBeenCalledExactlyOnceWith('run-1', counts);
    expect(runs.fail).not.toHaveBeenCalled();
  });
});
