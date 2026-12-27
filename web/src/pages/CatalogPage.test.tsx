import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameSummary } from '../api/types';
import { SearchField } from '../components/SearchField';
import { fakeApi, json, problem } from '../test/fake-api';
import { CatalogPage } from './CatalogPage';

const HADES: GameSummary = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'hades',
  title: 'Hades',
  headerImageUrl: 'https://images.checkpoint.test/hades.jpg',
  releaseDate: '2020-09-17',
  genres: [],
  rating: { average: 0, count: 0 },
  isFree: true,
  price: null,
};

// The API's rule for q, from ListGamesQueryDto: at least 2 characters after trimming.
function catalogApi() {
  const searches: string[] = [];
  fakeApi({
    'GET /api/v1/genres': () => json(200, { data: [] }),
    'GET /api/v1/games': (request) => {
      const q = new URL(request.url).searchParams.get('q');
      if (q !== null) {
        searches.push(q);
        if (Array.from(q.trim()).length < 2) {
          return problem(400, 'The request contains invalid fields.');
        }
      }
      return json(200, { data: [HADES], nextCursor: null });
    },
  });
  return searches;
}

// The search field sits in the header, above the catalog, as in Layout.
function renderCatalog(path: string) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <>
            <SearchField />
            <CatalogPage />
          </>
        ),
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queries };
}

describe('CatalogPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the catalog on screen while the search is a single letter', async () => {
    const searches = catalogApi();
    const { router, queries } = renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });

    await userEvent.setup().type(screen.getByRole('searchbox'), 'h');
    await vi.waitFor(() => {
      expect(router.state.location.search).toBe('?q=h');
    });
    await vi.waitFor(() => {
      expect(queries.isFetching()).toBe(0);
    });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Hades' })).toBeTruthy();
    expect(searches).toEqual([]);
  });

  // A shared or hand-written address: one letter, one letter between spaces, one emoji (which
  // the API counts as one character although JavaScript gives it a length of two).
  it.each(['/?q=h', '/?q=%20h%20', '/?q=%F0%9F%8E%AE'])(
    'opens %s as the catalog without a search',
    async (path) => {
      const searches = catalogApi();
      renderCatalog(path);

      expect(await screen.findByRole('heading', { name: 'Hades' })).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(searches).toEqual([]);
    },
  );
});
