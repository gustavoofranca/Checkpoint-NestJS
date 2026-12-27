import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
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

// Three pages: one review, then two, then whatever a third would bring.
function renderReviews() {
  const asked: string[] = [];
  fakeApi({
    'GET /api/v1/games/hades/reviews': (request) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor === null) {
        return json(200, { data: [review('demo_ana')], nextCursor: 'page-2' });
      }
      asked.push(cursor);
      return json(200, { data: [review('demo_bea'), review('demo_cid')], nextCursor: 'page-3' });
    },
  });
  const router = createMemoryRouter([{ path: '/', element: <ReviewList slug="hades" /> }]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return asked;
}

describe('ReviewList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('moves the focus from "Load more" to the first new review', async () => {
    renderReviews();
    const button = await screen.findByRole('button', { name: 'Load more' });

    button.focus();
    await userEvent.setup().keyboard('{Enter}');

    const added = await screen.findByRole('link', { name: 'demo_bea' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(added);
    });
  });

  it('asks for the next page once for two activations before it re-renders', async () => {
    const asked = renderReviews();
    const button = await screen.findByRole('button', { name: 'Load more' });

    act(() => {
      button.click();
      button.click();
    });
    await screen.findByRole('link', { name: 'demo_bea' });

    expect(asked).toEqual(['page-2']);
  });
});
