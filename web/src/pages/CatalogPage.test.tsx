import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gamesQuery } from '../api/queries';
import type { GameSummary } from '../api/types';
import { SearchField } from '../components/SearchField';
import { fakeApi, gate, json, problem } from '../test/fake-api';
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

const CELESTE: GameSummary = { ...HADES, id: '2', slug: 'celeste', title: 'Celeste' };
const TUNIC: GameSummary = { ...HADES, id: '3', slug: 'tunic', title: 'Tunic' };

// jsdom has no IntersectionObserver. This one says nothing until the test scrolls.
function scrollStub() {
  const watching = new Set<() => void>();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly seen: () => void;
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        this.seen = () => {
          report([{ isIntersecting: true }]);
        };
      }
      observe() {
        watching.add(this.seen);
      }
      disconnect() {
        watching.delete(this.seen);
      }
    },
  );
  return () => {
    act(() => {
      for (const seen of watching) {
        seen();
      }
    });
  };
}

// One game a page. `answer` stands in front of each next page: to hold it, or to refuse it.
function pagedApi(
  games: GameSummary[],
  answer: () => Promise<Response | undefined> = () => Promise.resolve(undefined),
) {
  const asked: string[] = [];
  fakeApi({
    'GET /api/v1/genres': () => json(200, { data: [] }),
    'GET /api/v1/games': async (request) => {
      const params = new URL(request.url).searchParams;
      if (params.get('sort') === 'top_rated') {
        return json(200, { data: [], nextCursor: null });
      }
      const cursor = params.get('cursor');
      const index = Number(cursor ?? 0);
      if (cursor !== null) {
        asked.push(cursor);
        const refusal = await answer();
        if (refusal !== undefined) {
          return refusal;
        }
      }
      const nextCursor = index + 1 < games.length ? String(index + 1) : null;
      return json(200, { data: games.slice(index, index + 1), nextCursor });
    },
  });
  return asked;
}

const card = (title: string) => screen.getByRole('heading', { name: title }).closest('a');
const loadMore = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Load more' });

describe('CatalogPage, keyboard focus on "Load more"', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stays on the button while the next page loads, and asks for it once', async () => {
    scrollStub();
    const page = gate();
    const asked = pagedApi([HADES, CELESTE, TUNIC], async () => {
      await page.wait;
      return undefined;
    });
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    const user = userEvent.setup();
    const button = loadMore();

    button.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: 'Loading…' });

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
    page.open();
    await screen.findByRole('heading', { name: 'Celeste' });
    expect(asked).toEqual(['1']);
    // More pages remain: the button stays, and keeps the focus.
    expect(document.activeElement).toBe(button);
  });

  it('asks for the next page once for two activations before it re-renders', async () => {
    scrollStub();
    const asked = pagedApi([HADES, CELESTE, TUNIC]);
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    const button = loadMore();

    act(() => {
      button.click();
      button.click();
    });
    await screen.findByRole('heading', { name: 'Celeste' });

    expect(asked).toEqual(['1']);
  });

  it('moves to the first new game when the button leaves with the last page', async () => {
    scrollStub();
    pagedApi([HADES, CELESTE]);
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });

    loadMore().focus();
    await userEvent.setup().keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Celeste' });

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Celeste'));
    });
  });

  it('moves to the first new game when scrolling loads the last page under the focus', async () => {
    const scroll = scrollStub();
    pagedApi([HADES, CELESTE]);
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });

    loadMore().focus();
    scroll();
    await screen.findByRole('heading', { name: 'Celeste' });

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Celeste'));
    });
  });

  it('leaves the focus alone when scrolling loads pages and it is elsewhere', async () => {
    const scroll = scrollStub();
    pagedApi([HADES, CELESTE]);
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    const sort = screen.getByLabelText('Sort by');

    sort.focus();
    scroll();
    await screen.findByRole('heading', { name: 'Celeste' });

    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(document.activeElement).toBe(sort);
  });

  it('moves to "Try again" when the page fails, and to the new games when the retry works', async () => {
    scrollStub();
    const retry = gate();
    let attempts = 0;
    const asked = pagedApi([HADES, CELESTE], async () => {
      attempts += 1;
      if (attempts === 1) {
        return problem(503, 'Down.');
      }
      await retry.wait;
      return undefined;
    });
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    const user = userEvent.setup();

    loadMore().focus();
    await user.keyboard('{Enter}');
    const tryAgain = await screen.findByRole('button', { name: 'Try again' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(tryAgain);
    });

    act(() => {
      tryAgain.click();
      tryAgain.click();
    });
    await vi.waitFor(() => {
      expect(tryAgain.getAttribute('aria-disabled')).toBe('true');
    });
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(tryAgain);
    retry.open();
    await screen.findByRole('heading', { name: 'Celeste' });

    expect(asked).toEqual(['1', '1']);
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Celeste'));
    });
  });

  it('moves to the last game when a refresh takes the button away', async () => {
    scrollStub();
    let next: string | null = '1';
    fakeApi({
      'GET /api/v1/genres': () => json(200, { data: [] }),
      'GET /api/v1/games': () => json(200, { data: [HADES], nextCursor: next }),
    });
    const { queries } = renderCatalog('/?sort=title');
    await screen.findByRole('heading', { name: 'Hades' });
    loadMore().focus();

    next = null;
    await act(() => queries.refetchQueries({ queryKey: ['games'] }));

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Hades'));
    });
  });
});

describe('CatalogPage, keyboard focus on "Show every game"', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // A search that finds nothing; the whole catalog is answered when the test lets it go. The top
  // rated row comes first in the page and is not the results.
  function emptySearchApi(catalog: () => Promise<Response>) {
    fakeApi({
      'GET /api/v1/genres': () => json(200, { data: [] }),
      'GET /api/v1/games': (request) => {
        const params = new URL(request.url).searchParams;
        if (params.get('sort') === 'top_rated') {
          const rated = { ...TUNIC, rating: { average: 5, count: 1 } };
          return json(200, { data: [rated], nextCursor: null });
        }
        return params.has('q') ? json(200, { data: [], nextCursor: null }) : catalog();
      },
    });
  }

  const found = () => Promise.resolve(json(200, { data: [HADES], nextCursor: null }));

  async function showEveryGame() {
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: 'Show every game' });
    button.focus();
    await user.keyboard('{Enter}');
    return user;
  }

  const heading = () => screen.getByRole('heading', { name: 'Game catalog' });

  it('waits on the heading, then moves to the first result', async () => {
    const catalog = gate();
    emptySearchApi(async () => {
      await catalog.wait;
      return found();
    });
    renderCatalog('/?q=zzz');

    await showEveryGame();

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(heading());
    });
    catalog.open();
    await screen.findByRole('heading', { name: 'Hades' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Hades'));
    });
  });

  it('does not pull the focus back after the visitor has moved it', async () => {
    const catalog = gate();
    emptySearchApi(async () => {
      await catalog.wait;
      return found();
    });
    renderCatalog('/?q=zzz');
    await showEveryGame();
    const sort = screen.getByLabelText('Sort by');

    sort.focus();
    catalog.open();
    await screen.findByRole('heading', { name: 'Hades' });

    expect(document.activeElement).toBe(sort);
  });

  it('moves straight to the first result when the catalog is cached', async () => {
    emptySearchApi(found);
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await queries.infiniteQuery(gamesQuery({ q: '', genre: '', sort: 'newest' }));
    renderCatalog('/?q=zzz', queries);

    await showEveryGame();

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Hades'));
    });
  });

  it('moves to "Try again" when the catalog fails to load', async () => {
    emptySearchApi(() => Promise.resolve(problem(503, 'Down.')));
    renderCatalog('/?q=zzz');

    await showEveryGame();

    const tryAgain = await screen.findByRole('button', { name: 'Try again' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(tryAgain);
    });
  });
});
