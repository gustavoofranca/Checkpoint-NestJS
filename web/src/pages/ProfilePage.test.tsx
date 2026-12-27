import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { libraryQuery, profileQuery } from '../api/queries';
import type { LibraryEntry, Profile } from '../api/types';
import { session } from '../session/session-store';
import { fakeApi, json, problem } from '../test/fake-api';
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
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter([{ path: '/u/:username', element: <ProfilePage /> }], {
      initialEntries: ['/u/demo_ana'],
    });
    render(
      <QueryClientProvider client={queries}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await screen.findByRole('link', { name: 'Hades' });

    routes[route] = () => problem(503, 'Down.');
    await failedRefetch(queries, queryKey);

    expect(screen.queryByRole('heading', { name: ANA.username })).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Hades' })).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
