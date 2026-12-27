import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LibraryStatus } from '../src/generated/prisma/client';
import { SNAPSHOT_FILE } from '../src/modules/sync/data-files';
import { type CatalogSnapshot, catalogSnapshotSchema } from '../src/modules/sync/catalog-game';
import { PasswordHasher } from '../src/modules/users/password-hasher';
import { DEMO_LIBRARY, DEMO_REVIEWS, DEMO_USERS, seedDatabase } from '../src/prisma/seed-database';
import { createTestPrismaClient, resetDatabase } from './support/database';

describe('seedDatabase with the bundled snapshot', () => {
  const prisma = createTestPrismaClient();
  const hasher = new PasswordHasher();
  const demoPassword = randomBytes(16).toString('hex');
  let snapshot: CatalogSnapshot;
  let demoPasswordHash: string;

  beforeAll(async () => {
    // Parsing it here also proves the committed snapshot passes the seed's validation.
    snapshot = catalogSnapshotSchema.parse(JSON.parse(await readFile(SNAPSHOT_FILE, 'utf8')));
    demoPasswordHash = await hasher.hash(demoPassword);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function rowCounts() {
    return {
      games: await prisma.game.count(),
      genres: await prisma.genre.count(),
      gameGenres: await prisma.gameGenre.count(),
      users: await prisma.user.count(),
      reviews: await prisma.review.count(),
      libraryEntries: await prisma.libraryEntry.count(),
    };
  }

  it('bundles about 200 games', () => {
    expect(snapshot.games.length).toBeGreaterThanOrEqual(180);
  });

  it('loads every game, genre and demo user', async () => {
    const report = await seedDatabase(prisma, snapshot, demoPasswordHash);

    expect(report.games).toBe(snapshot.games.length);
    expect(report.demoUsersCreated).toBe(DEMO_USERS.length);
    expect(await rowCounts()).toEqual({
      games: snapshot.games.length,
      genres: new Set(snapshot.games.flatMap((game) => game.genres)).size,
      gameGenres: snapshot.games.reduce((total, game) => total + game.genres.length, 0),
      users: DEMO_USERS.length,
      reviews: DEMO_REVIEWS.length,
      libraryEntries: DEMO_LIBRARY.length,
    });
  });

  it('leaves the same row counts when run twice', async () => {
    await seedDatabase(prisma, snapshot, demoPasswordHash);
    const afterFirst = await rowCounts();

    const second = await seedDatabase(prisma, snapshot, demoPasswordHash);

    expect(second.demoUsersCreated).toBe(0);
    expect(second.demoReviewsCreated).toBe(0);
    expect(second.demoLibraryEntriesCreated).toBe(0);
    expect(await rowCounts()).toEqual(afterFirst);
  });

  it('keeps ratings and slugs on a re-run while refreshing catalog fields', async () => {
    await seedDatabase(prisma, snapshot, demoPasswordHash);
    const [first] = snapshot.games;
    if (first === undefined) {
      throw new Error('snapshot is empty');
    }
    const before = await prisma.game.update({
      where: { steamAppId: first.steamAppId },
      data: { ratingAverage: 4.5, ratingCount: 2 },
      select: { slug: true },
    });
    const renamed: CatalogSnapshot = {
      ...snapshot,
      games: snapshot.games.map((game) =>
        game.steamAppId === first.steamAppId ? { ...game, title: 'Renamed On Steam' } : game,
      ),
    };

    await seedDatabase(prisma, renamed, demoPasswordHash);

    const after = await prisma.game.findUniqueOrThrow({
      where: { steamAppId: first.steamAppId },
      select: { slug: true, title: true, ratingAverage: true, ratingCount: true },
    });
    expect(after.title).toBe('Renamed On Steam');
    expect(after.slug).toBe(before.slug);
    expect(after.ratingAverage.toString()).toBe('4.5');
    expect(after.ratingCount).toBe(2);
  });

  it('gives every demo-reviewed game the rating of its reviews', async () => {
    const report = await seedDatabase(prisma, snapshot, demoPasswordHash);

    expect(report.demoReviewsCreated).toBe(DEMO_REVIEWS.length);
    for (const steamAppId of new Set(DEMO_REVIEWS.map((review) => review.steamAppId))) {
      const ratings = DEMO_REVIEWS.filter((review) => review.steamAppId === steamAppId).map(
        (review) => review.rating,
      );
      const game = await prisma.game.findUniqueOrThrow({
        where: { steamAppId },
        select: { ratingAverage: true, ratingCount: true },
      });
      const average = ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
      expect(game.ratingCount).toBe(ratings.length);
      expect(game.ratingAverage.toFixed(2)).toBe(average.toFixed(2));
    }
  });

  it('never overwrites a demo review changed in the app', async () => {
    await seedDatabase(prisma, snapshot, demoPasswordHash);
    const [first] = DEMO_REVIEWS;
    if (first === undefined) {
      throw new Error('no demo reviews');
    }
    const where = {
      user: { username: first.username },
      game: { steamAppId: first.steamAppId },
    };
    await prisma.review.updateMany({
      where,
      data: { rating: 1, body: 'Changed my mind entirely.' },
    });

    await seedDatabase(prisma, snapshot, demoPasswordHash);

    expect(
      await prisma.review.findFirstOrThrow({ where, select: { rating: true, body: true } }),
    ).toEqual({
      rating: 1,
      body: 'Changed my mind entirely.',
    });
  });

  it('gives each demo user a library covering every status', async () => {
    const report = await seedDatabase(prisma, snapshot, demoPasswordHash);

    for (const { username } of DEMO_USERS) {
      const entries = await prisma.libraryEntry.findMany({
        where: { user: { username } },
        select: { status: true },
      });
      expect(new Set(entries.map((entry) => entry.status))).toEqual(
        new Set(Object.values(LibraryStatus)),
      );
    }
    expect(report.demoLibraryEntriesCreated).toBe(DEMO_LIBRARY.length);
  });

  it('never overwrites a demo library status changed in the app', async () => {
    await seedDatabase(prisma, snapshot, demoPasswordHash);
    const where = { user: { username: 'demo_ana' }, status: LibraryStatus.BACKLOG };
    const entry = await prisma.libraryEntry.findFirstOrThrow({ where });
    const key = { userId_gameId: { userId: entry.userId, gameId: entry.gameId } };
    await prisma.libraryEntry.update({ where: key, data: { status: LibraryStatus.DROPPED } });

    await seedDatabase(prisma, snapshot, demoPasswordHash);

    const after = await prisma.libraryEntry.findUniqueOrThrow({ where: key });
    expect(after.status).toBe(LibraryStatus.DROPPED);
  });

  it("leaves another user's library untouched", async () => {
    await seedDatabase(prisma, snapshot, demoPasswordHash);
    const player = await prisma.user.create({
      data: { email: 'player@example.test', username: 'player', passwordHash: demoPasswordHash },
    });
    const game = await prisma.game.findFirstOrThrow({ select: { id: true } });
    await prisma.libraryEntry.create({
      data: { userId: player.id, gameId: game.id, status: LibraryStatus.DROPPED },
    });
    const library = () => prisma.libraryEntry.findMany({ where: { userId: player.id } });
    const before = await library();

    await seedDatabase(prisma, snapshot, demoPasswordHash);

    expect(await library()).toEqual(before);
  });

  it('adds no library to an account that only took a demo username', async () => {
    const other = await prisma.user.create({
      data: { email: 'other@example.test', username: 'demo_ana', passwordHash: demoPasswordHash },
    });

    await seedDatabase(prisma, snapshot, demoPasswordHash);

    expect(await prisma.libraryEntry.count({ where: { userId: other.id } })).toBe(0);
  });

  it.each([
    ['username', { email: 'other@example.test', username: 'demo_ana' }],
    ['email', { email: 'ana@checkpoint.test', username: 'other' }],
  ])(
    'writes nothing under an account that only took a demo %s, and seeds the other demo user',
    async (_field, taken) => {
      const other = await prisma.user.create({
        data: { ...taken, passwordHash: demoPasswordHash },
      });

      const report = await seedDatabase(prisma, snapshot, demoPasswordHash);

      expect(await prisma.review.count({ where: { userId: other.id } })).toBe(0);
      expect(await prisma.libraryEntry.count({ where: { userId: other.id } })).toBe(0);
      expect(report).toMatchObject({
        demoUsersCreated: 1,
        demoReviewsCreated: DEMO_REVIEWS.filter((review) => review.username === 'demo_bruno')
          .length,
        demoLibraryEntriesCreated: DEMO_LIBRARY.filter((entry) => entry.username === 'demo_bruno')
          .length,
      });
    },
  );

  it('creates demo users who can sign in with the configured password', async () => {
    await seedDatabase(prisma, snapshot, demoPasswordHash);

    const users = await prisma.user.findMany({ select: { email: true, passwordHash: true } });

    expect(users.map((user) => user.email).sort()).toEqual(
      DEMO_USERS.map((user) => user.email).sort(),
    );
    for (const user of users) {
      expect(await hasher.verify(demoPassword, user.passwordHash)).toBe(true);
    }
  });
});
