import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { libraryQuery, profileQuery } from '../api/queries';
import type { LibraryEntry, Profile } from '../api/types';
import { session } from '../session/session-store';
import { fakeApi, gate, json, problem } from '../test/fake-api';
import { failedRefetch } from '../test/refetch';
import { ProfilePage } from './ProfilePage';

const ANA = {
  id: '0199d4a2-0000-7000-8000-000000000001',
  email: 'ana@checkpoint.test',
  username: 'demo_ana',
  role: 'USER',
  createdAt: '2026-10-01T00:00:00.000Z',
};

const PROFILE: Profile = {
  username: ANA.username,
  joinedAt: ANA.createdAt,
  reviewCount: 0,
  latestReviews: [],
};

const ENTRY: LibraryEntry = {
  game: {
    id: '00000000-0000-4000-8000-000000000001',
    slug: 'hades',
    title: 'Hades',
    headerImageUrl: 'https://images.checkpoint.test/hades.jpg',
  },
  status: 'PLAYING',
  updatedAt: '2026-10-02T00:00:00.000Z',
};

const SECOND_ENTRY: LibraryEntry = {
  ...ENTRY,
  game: { ...ENTRY.game, id: '2', slug: 'celeste', title: 'Celeste' },
};

function renderProfile(
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const router = createMemoryRouter([{ path: '/u/:username', element: <ProfilePage /> }], {
    initialEntries: ['/u/demo_ana'],
  });
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return queries;
}

describe('ProfilePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['the profile', 'GET /api/v1/users/demo_ana', profileQuery(ANA.username).queryKey],
    ['the library', 'GET /api/v1/me/library', libraryQuery('PLAYING').queryKey],
  ])('keeps what is on screen when a refresh of %s fails', async (_what, route, queryKey) => {
    const routes: Parameters<typeof fakeApi>[0] = {
      'POST /api/v1/auth/login': () =>
        json(200, { accessToken: 'a', tokenType: 'Bearer', expiresIn: 900 }),
      'GET /api/v1/auth/me': () => json(200, ANA),
      'GET /api/v1/users/demo_ana': () => json(200, PROFILE),
      'GET /api/v1/me/library': () => json(200, { data: [ENTRY], nextCursor: null }),
    };
    fakeApi(routes);
    await session.signIn(ANA.email, 'correct horse battery staple');
    const queries = renderProfile();
    await screen.findByRole('link', { name: 'Hades' });

    routes[route] = () => problem(503, 'Down.');
    await failedRefetch(queries, queryKey);

    expect(screen.queryByRole('heading', { name: ANA.username })).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Hades' })).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    [8, 5, 'Showing the latest 5 of 8 reviews.'],
    [5, 5, null],
    [2, 2, null],
  ])('with %i reviews and %i listed, notes %s', async (reviewCount, listed, note) => {
    const latestReviews = Array.from({ length: listed }, (_, index) => ({
      game: { slug: `game-${String(index)}`, title: `Game ${String(index)}` },
      rating: 4,
      body: 'A review long enough to be one.',
      createdAt: ANA.createdAt,
    }));
    fakeApi({
      'GET /api/v1/users/demo_ana': () => json(200, { ...PROFILE, reviewCount, latestReviews }),
      'GET /api/v1/me/library': () => json(200, { data: [], nextCursor: null }),
    });

    renderProfile();
    await screen.findByRole('link', { name: 'Game 0' });

    expect(screen.queryByText(/^Showing the latest/)?.textContent ?? null).toBe(note);
  });

  it('keeps the focus while the library loads more, then moves it to the first new game', async () => {
    const page = gate();
    const asked: string[] = [];
    fakeApi({
      'POST /api/v1/auth/login': () =>
        json(200, { accessToken: 'a', tokenType: 'Bearer', expiresIn: 900 }),
      'GET /api/v1/auth/me': () => json(200, ANA),
      'GET /api/v1/users/demo_ana': () => json(200, PROFILE),
      'GET /api/v1/me/library': async (request) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor === null) {
          return json(200, { data: [ENTRY], nextCursor: 'page-2' });
        }
        asked.push(cursor);
        await page.wait;
        return json(200, { data: [SECOND_ENTRY], nextCursor: 'page-3' });
      },
    });
    await session.signIn(ANA.email, 'correct horse battery staple');
    renderProfile();
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: 'Load more' });

    act(() => {
      button.click();
      button.click();
    });
    button.focus();
    await screen.findByRole('button', { name: 'Loading…' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
    page.open();

    const added = await screen.findByRole('link', { name: 'Celeste' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(added);
    });
    expect(asked).toEqual(['page-2']);
  });

  it('asks for the next library page once a refresh that a press joined is over', async () => {
    const refresh = gate();
    const asked: string[] = [];
    let reads = 0;
    fakeApi({
      'POST /api/v1/auth/login': () =>
        json(200, { accessToken: 'a', tokenType: 'Bearer', expiresIn: 900 }),
      'GET /api/v1/auth/me': () => json(200, ANA),
      'GET /api/v1/users/demo_ana': () => json(200, PROFILE),
      'GET /api/v1/me/library': async (request) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor !== null) {
          asked.push(cursor);
          return json(200, { data: [SECOND_ENTRY], nextCursor: null });
        }
        reads += 1;
        if (reads > 1) {
          await refresh.wait;
        }
        return json(200, { data: [ENTRY], nextCursor: 'page-2' });
      },
    });
    await session.signIn(ANA.email, 'correct horse battery staple');
    const queries = renderProfile();
    const button = await screen.findByRole('button', { name: 'Load more' });
    act(() => {
      void queries.refetchQueries({ queryKey: ['library'] });
    });
    await screen.findByRole('button', { name: 'Loading…' });

    button.focus();
    await userEvent.setup().keyboard('{Enter}');
    expect(asked).toEqual([]);
    refresh.open();

    const added = await screen.findByRole('link', { name: 'Celeste' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(added);
    });
    expect(asked).toEqual(['page-2']);
  });
});
