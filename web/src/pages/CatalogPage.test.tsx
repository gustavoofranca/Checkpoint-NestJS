import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gamesQuery } from '../api/queries';
import type { GameSummary } from '../api/types';
import { SearchField } from '../components/SearchField';
import { fakeApi, json, problem } from '../test/fake-api';
import { failedRefetch } from '../test/refetch';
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

// The API's rule for q, from ListGamesQueryDto: at least 2 characters after trimming, counted by
// validator.js, which does not count a variation selector that follows a character.
function catalogApi() {
  const searches: string[] = [];
  fakeApi({
    'GET /api/v1/genres': () => json(200, { data: [] }),
    'GET /api/v1/games': (request) => {
      const q = new URL(request.url).searchParams.get('q');
      if (q !== null) {
        searches.push(q);
        const counted = q.trim().replace(/([^\uFE0E\uFE0F])[\uFE0E\uFE0F]/g, '$1');
        if (Array.from(counted).length < 2) {
          return problem(400, 'The request contains invalid fields.');
        }
      }
      return json(200, { data: [HADES], nextCursor: null });
    },
  });
  return searches;
}

// jsdom has no IntersectionObserver. This one says that the watched "Load more" button is on screen,
// as it is in a tall window or on coming back to the end of a list.
class AlwaysInView {
  private watching = true;

  constructor(private readonly report: (entries: { isIntersecting: boolean }[]) => void) {}

  observe() {
    setTimeout(() => {
      if (this.watching) {
        this.report([{ isIntersecting: true }]);
      }
    });
  }

  disconnect() {
    this.watching = false;
  }
}

// The search field sits in the header, above the catalog, as in Layout.
function renderCatalog(
  path: string,
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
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

  // A shared or hand-written address: one letter, one letter between spaces, and single emoji that
  // JavaScript counts as longer than the API does: a gamepad, a red heart and a joystick, the last
  // two followed by a variation selector.
  it.each([
    '/?q=h',
    '/?q=%20h%20',
    '/?q=%F0%9F%8E%AE',
    '/?q=%E2%9D%A4%EF%B8%8F',
    '/?q=%F0%9F%95%B9%EF%B8%8F',
  ])('opens %s as the catalog without a search', async (path) => {
    const searches = catalogApi();
    renderCatalog(path);

    expect(await screen.findByRole('heading', { name: 'Hades' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(searches).toEqual([]);
  });

  // Coming back to a list cached a minute ago: it is refreshed, and "Load more" is already in view.
  it.each(['Hades, renamed', HADES.title])(
    'refreshes the cached page to "%s" before loading the next one',
    async (refreshed) => {
      vi.stubGlobal('IntersectionObserver', AlwaysInView);
      fakeApi({
        'GET /api/v1/genres': () => json(200, { data: [] }),
        'GET /api/v1/games': async (request) => {
          const params = new URL(request.url).searchParams;
          if (params.get('sort') === 'top_rated') {
            return json(200, { data: [], nextCursor: null });
          }
          await new Promise((resolve) => setTimeout(resolve, 20));
          return params.has('cursor')
            ? json(200, { data: [{ ...HADES, id: '2', title: 'Celeste' }], nextCursor: null })
            : json(200, { data: [{ ...HADES, title: refreshed }], nextCursor: 'page-2' });
        },
      });
      const queries = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
      });
      queries.setQueryData(
        gamesQuery({ q: '', genre: '', sort: 'newest' }).queryKey,
        { pages: [{ data: [HADES], nextCursor: 'page-2' }], pageParams: [null] },
        { updatedAt: Date.now() - 60_000 },
      );

      renderCatalog('/', queries);

      expect(await screen.findByRole('heading', { name: 'Celeste' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: refreshed })).toBeTruthy();
    },
  );

  it('keeps the cards on screen when a refresh of the list fails', async () => {
    let down = false;
    fakeApi({
      'GET /api/v1/genres': () => json(200, { data: [] }),
      'GET /api/v1/games': () =>
        down ? problem(503, 'Down.') : json(200, { data: [HADES], nextCursor: null }),
    });
    const { queries } = renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });

    down = true;
    await failedRefetch(queries, gamesQuery({ q: '', genre: '', sort: 'newest' }).queryKey);

    expect(screen.queryByRole('heading', { name: 'Hades' })).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Screen readers announce what changes inside a live region that is already on the page.
  it('announces a search that finds nothing', async () => {
    let answer: ((response: Response) => void) | undefined;
    fakeApi({
      'GET /api/v1/genres': () => json(200, { data: [] }),
      'GET /api/v1/games': () => new Promise<Response>((resolve) => (answer = resolve)),
    });
    renderCatalog('/?q=zzzz');
    const region = screen.getByRole('status');
    await vi.waitFor(() => {
      expect(answer).toBeDefined();
    });

    await act(async () => {
      answer?.(json(200, { data: [], nextCursor: null }));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(region.textContent).toContain('No save data for “zzzz”');
    expect(region.isConnected).toBe(true);
  });
});
