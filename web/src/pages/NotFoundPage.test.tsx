import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, problem } from '../test/fake-api';
import { GamePage } from './GamePage';
import { ProfilePage } from './ProfilePage';

// Slugs and usernames are lowercase. The API answers 400, not 404, to one that cannot exist
// (GameSlugParamDto, UsernameParamDto), so trying again could never work.
describe('an address that names nothing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['/games/Hades', 'GET /api/v1/games/Hades'],
    ['/u/Demo_Ana', 'GET /api/v1/users/Demo_Ana'],
  ])('shows %s as not found', async (path, request) => {
    fakeApi({ [request]: () => problem(400, 'The request contains invalid fields.') });
    const router = createMemoryRouter(
      [
        { path: '/games/:slug', element: <GamePage /> },
        { path: '/u/:username', element: <ProfilePage /> },
      ],
      { initialEntries: [path] },
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'This checkpoint does not exist' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
