import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_QUERY_KEYS,
  gameQuery,
  libraryEntryQuery,
  ownReviewQuery,
  reviewsQuery,
} from '../api/queries';
import type { GameDetail, Review } from '../api/types';
import { session } from '../session/session-store';
import { fakeApi, json, problem } from '../test/fake-api';
import { failedRefetch } from '../test/refetch';
import { GamePage } from './GamePage';

const ANA = {
  id: '0199d4a2-0000-7000-8000-000000000001',
  email: 'ana@checkpoint.test',
  username: 'demo_ana',
  role: 'USER',
  createdAt: '2026-10-01T00:00:00.000Z',
};
const BIA = {
  ...ANA,
  id: '0199d4a2-0000-7000-8000-000000000002',
  email: 'bia@checkpoint.test',
  username: 'demo_bia',
};
const PASSWORD = 'correct horse battery staple';

const HADES: GameDetail = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'hades',
  title: 'Hades',
  headerImageUrl: 'https://images.checkpoint.test/hades.jpg',
  releaseDate: '2020-09-17',
  genres: [],
  rating: { average: 0, count: 0 },
  isFree: true,
  price: null,
  shortDescription: 'Escape the underworld.',
  developers: [],
  publishers: [],
};

const REVIEW: Review = {
  id: 'review-1',
  rating: 4,
  body: 'Great run.',
  createdAt: '2026-10-02T00:00:00.000Z',
  updatedAt: '2026-10-02T00:00:00.000Z',
  author: { username: 'demo_caio' },
};

const GET_ENTRY = `GET /api/v1/me/library/${HADES.id}`;
const PUT_ENTRY = `PUT /api/v1/me/library/${HADES.id}`;

type Routes = Parameters<typeof fakeApi>[0];

// The game page of a signed-in visitor, on an API the test can change a route of at any time.
async function gamePage(changes: Routes = {}) {
  let owner = ANA;
  const routes: Routes = {
    'POST /api/v1/auth/login': () =>
      json(200, { accessToken: `access-${owner.username}`, tokenType: 'Bearer', expiresIn: 900 }),
    'GET /api/v1/auth/me': () => json(200, owner),
    'GET /api/v1/games/hades': () => json(200, HADES),
    'GET /api/v1/games/hades/reviews': () => json(200, { data: [REVIEW], nextCursor: null }),
    'GET /api/v1/games/hades/reviews/me': () => problem(404, 'No review yet.'),
    [GET_ENTRY]: () => problem(404, 'Not in the library.'),
    ...changes,
  };
  const calls = fakeApi(routes);
  await session.signIn(owner.email, PASSWORD);

  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/games/:slug', element: <GamePage /> }], {
    initialEntries: ['/games/hades'],
  });
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('textbox', { name: 'Review' });

  // What the app does when a refresh turns out to be another account's: the store adopts it and
  // main.tsx drops the account queries.
  const switchToBia = async () => {
    owner = BIA;
    await act(async () => {
      await session.signIn(BIA.email, PASSWORD);
      for (const key of ACCOUNT_QUERY_KEYS) {
        queries.removeQueries({ queryKey: [key] });
      }
    });
  };
  return { queries, routes, calls, switchToBia };
}

async function statusButton(name: string) {
  const button = await screen.findByRole<HTMLButtonElement>('button', { name });
  await vi.waitFor(() => {
    expect(button.disabled).toBe(false);
  });
  return button;
}

describe('GamePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not show the library error of one account to the next', async () => {
    const { switchToBia } = await gamePage({ [PUT_ENTRY]: () => problem(503, 'Not now.') });
    await userEvent.setup().click(await statusButton('Playing'));
    expect((await screen.findByRole('alert')).textContent).toContain('previous status was kept');

    await switchToBia();

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['the game', 'GET /api/v1/games/hades', gameQuery('hades').queryKey],
    ['the own review', 'GET /api/v1/games/hades/reviews/me', ownReviewQuery('hades').queryKey],
    ['the library entry', GET_ENTRY, libraryEntryQuery(HADES.id).queryKey],
    ['the reviews', 'GET /api/v1/games/hades/reviews', reviewsQuery('hades').queryKey],
  ])('keeps the page and the draft when a refresh of %s fails', async (_what, route, queryKey) => {
    const { queries, routes } = await gamePage();
    await userEvent.setup().type(screen.getByRole('textbox', { name: 'Review' }), 'Half a one');
    await statusButton('Playing');
    await screen.findByText(REVIEW.body);

    routes[route] = () => problem(503, 'Down.');
    await failedRefetch(queries, queryKey);

    expect(screen.queryByRole<HTMLTextAreaElement>('textbox', { name: 'Review' })?.value).toBe(
      'Half a one',
    );
    expect(screen.queryByRole('button', { name: 'Playing' })).not.toBeNull();
    expect(screen.queryByText(REVIEW.body)).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
