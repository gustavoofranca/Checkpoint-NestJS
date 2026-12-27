import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '../api/types';
import { fakeApi, json } from '../test/fake-api';
import { ReviewList } from './ReviewList';

function review(username: string): Review {
  return {
    id: username,
    rating: 4,
    body: 'A review long enough to be one.',
    createdAt: '2026-10-02T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    author: { username },
  };
}

describe('ReviewList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('moves the focus from "Load more" to the first new review', async () => {
    fakeApi({
      'GET /api/v1/games/hades/reviews': (request) =>
        new URL(request.url).searchParams.has('cursor')
          ? json(200, { data: [review('demo_bea'), review('demo_cid')], nextCursor: null })
          : json(200, { data: [review('demo_ana')], nextCursor: 'page-2' }),
    });
    const router = createMemoryRouter([{ path: '/', element: <ReviewList slug="hades" /> }]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const button = await screen.findByRole('button', { name: 'Load more' });

    button.focus();
    await userEvent.setup().keyboard('{Enter}');

    const added = await screen.findByRole('link', { name: 'demo_bea' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(added);
    });
  });
});
