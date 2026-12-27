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
const CUPHEAD: GameSummary = { ...HADES, id: '4', slug: 'cuphead', title: 'Cuphead' };

// jsdom has no IntersectionObserver. Nothing is in view until the test scrolls to the button; from
// then on this one also reports to whoever starts watching, as the real one does.
function scrollStub() {
  const watching = new Set<() => void>();
  let inView = false;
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
        if (inView) {
          setTimeout(() => {
            if (watching.has(this.seen)) {
              this.seen();
            }
          });
        }
      }
      disconnect() {
        watching.delete(this.seen);
      }
    },
  );
  return {
    toButton: () => {
      inView = true;
      act(() => {
        for (const seen of watching) {
          seen();
        }
      });
    },
    away: () => {
      inView = false;
    },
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

  it('stays on the button while the page loads, asks once, then moves to the new game', async () => {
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
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Celeste'));
    });
  });

  it.each(['{Enter}', ' ', 'click'])(
    'moves to the first new game after "%s", with more pages to come',
    async (how) => {
      scrollStub();
      pagedApi([HADES, CELESTE, TUNIC]);
      renderCatalog('/');
      await screen.findByRole('heading', { name: 'Hades' });
      const user = userEvent.setup();

      if (how === 'click') {
        await user.click(loadMore());
      } else {
        loadMore().focus();
        await user.keyboard(how);
      }
      await screen.findByRole('heading', { name: 'Celeste' });

      await vi.waitFor(() => {
        expect(document.activeElement).toBe(card('Celeste'));
      });
      expect(loadMore()).toBeTruthy();
    },
  );

  it('leaves the focus where the visitor moved it while the page was loading', async () => {
    scrollStub();
    const page = gate();
    pagedApi([HADES, CELESTE, TUNIC], async () => {
      await page.wait;
      return undefined;
    });
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    const sort = screen.getByLabelText('Sort by');

    loadMore().focus();
    await userEvent.setup().keyboard('{Enter}');
    act(() => {
      sort.focus();
    });
    page.open();
    await screen.findByRole('heading', { name: 'Celeste' });

    expect(document.activeElement).toBe(sort);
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

  it('does not load by scrolling while the button has the focus, and does once it left', async () => {
    const view = scrollStub();
    const asked = pagedApi([HADES, CELESTE]);
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    const sort = screen.getByLabelText('Sort by');

    loadMore().focus();
    view.toButton();
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(asked).toEqual([]);

    act(() => {
      sort.focus();
    });
    await screen.findByRole('heading', { name: 'Celeste' });

    expect(asked).toEqual(['1']);
    expect(document.activeElement).toBe(sort);
  });

  // A page asked for by scrolling is already on its way when the visitor gets to the button.
  async function scrolledThenOnTheButton(games: GameSummary[]) {
    const view = scrollStub();
    const page = gate();
    const asked = pagedApi(games, async () => {
      await page.wait;
      return undefined;
    });
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    view.toButton();
    const button = await screen.findByRole('button', { name: 'Loading…' });
    view.away();
    button.focus();
    return { asked, button, page };
  }

  it('counts a press on a page already on its way', async () => {
    const { asked, page } = await scrolledThenOnTheButton([HADES, CELESTE, TUNIC]);

    await userEvent.setup().keyboard('{Enter}');
    page.open();
    await screen.findByRole('heading', { name: 'Celeste' });

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Celeste'));
    });
    expect(asked).toEqual(['1']);
  });

  it('stays on the button when a page nobody pressed for arrives', async () => {
    const { button, page } = await scrolledThenOnTheButton([HADES, CELESTE, TUNIC]);

    page.open();
    await screen.findByRole('heading', { name: 'Celeste' });

    expect(document.activeElement).toBe(button);
  });

  it('moves to the first new game when a page on its way takes the button away', async () => {
    const { page } = await scrolledThenOnTheButton([HADES, CELESTE]);

    page.open();
    await screen.findByRole('heading', { name: 'Celeste' });

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Celeste'));
    });
  });

  it('leaves the focus alone when scrolling loads pages and it is elsewhere', async () => {
    const view = scrollStub();
    pagedApi([HADES, CELESTE]);
    renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    const sort = screen.getByLabelText('Sort by');

    sort.focus();
    view.toButton();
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
      'GET /api/v1/games': () => json(200, { data: [HADES, CELESTE], nextCursor: next }),
    });
    const { queries } = renderCatalog('/?sort=title');
    await screen.findByRole('heading', { name: 'Hades' });
    loadMore().focus();

    next = null;
    await act(() => queries.refetchQueries({ queryKey: ['games'] }));

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Celeste'));
    });
  });

  it('moves to "Load more" when a refresh puts it back in place of "Try again"', async () => {
    scrollStub();
    pagedApi([HADES, CELESTE], () => Promise.resolve(problem(503, 'Down.')));
    const { queries } = renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    loadMore().focus();
    await userEvent.setup().keyboard('{Enter}');
    const tryAgain = await screen.findByRole('button', { name: 'Try again' });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(tryAgain);
    });

    await act(() => queries.refetchQueries({ queryKey: ['games'] }));

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(loadMore());
    });
  });

  it('forgets where a page started once it has arrived', async () => {
    scrollStub();
    let afterSecond: string | null = '2';
    fakeApi({
      'GET /api/v1/genres': () => json(200, { data: [] }),
      'GET /api/v1/games': (request) =>
        new URL(request.url).searchParams.has('cursor')
          ? json(200, { data: [TUNIC, CUPHEAD], nextCursor: afterSecond })
          : json(200, { data: [HADES, CELESTE], nextCursor: '1' }),
    });
    const { queries } = renderCatalog('/?sort=title');
    await screen.findByRole('heading', { name: 'Hades' });
    loadMore().focus();
    await userEvent.setup().keyboard('{Enter}');
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Tunic'));
    });
    loadMore().focus();

    afterSecond = null;
    await act(() => queries.refetchQueries({ queryKey: ['games'] }));

    // Nothing new came: the last game, not where the page before this refresh had started.
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(card('Cuphead'));
    });
  });
});

describe('CatalogPage, "Load more" pressed while the list is refreshing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const page = (games: GameSummary[], nextCursor: string | null) =>
    json(200, { data: games, nextCursor });

  // The newest list on screen and a refresh of it on its way, held until the test lets it go; then
  // the person presses the button twice. The list sorted by title is another list, never held.
  async function pressDuringRefresh({
    shown = [HADES],
    refreshed = () => page([HADES], '1'),
    next = () => page([CELESTE], '2'),
  }: {
    shown?: GameSummary[];
    refreshed?: () => Response;
    next?: () => Response;
  } = {}) {
    scrollStub();
    const refresh = gate();
    const asked: string[] = [];
    let held = false;
    fakeApi({
      'GET /api/v1/genres': () => json(200, { data: [] }),
      'GET /api/v1/games': async (request) => {
        const params = new URL(request.url).searchParams;
        if (params.get('sort') === 'top_rated') {
          return page([], null);
        }
        const cursor = params.get('cursor');
        if (cursor !== null) {
          asked.push(cursor);
          return next();
        }
        if (params.get('sort') === 'title') {
          return page([CUPHEAD], '1');
        }
        if (!held) {
          return page(shown, '1');
        }
        await refresh.wait;
        return refreshed();
      },
    });
    const { queries } = renderCatalog('/');
    await screen.findByRole('heading', { name: 'Hades' });
    held = true;
    act(() => {
      void queries.refetchQueries({ queryKey: ['games'] });
    });
    const button = await screen.findByRole('button', { name: 'Loading…' });
    const user = userEvent.setup();
    button.focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');
    expect(asked).toEqual([]);

    const release = async () => {
      refresh.open();
      await vi.waitFor(() => {
        expect(queries.isFetching()).toBe(0);
      });
      // Time for anything the end of the refresh started to be asked for and drawn.
      await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    };
    return { asked, queries, user, release };
  }

  it.each([
    ['the same games', [HADES]],
    ['a game fewer', [HADES, TUNIC]],
  ])(
    'asks for the next page once after a refresh with %s, and moves to the new one',
    async (_what, shown) => {
      const { asked, release } = await pressDuringRefresh({ shown });

      await release();

      expect(asked).toEqual(['1']);
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(card('Celeste'));
      });
    },
  );

  it('does not ask again when that page brings nothing new', async () => {
    const { asked, release } = await pressDuringRefresh({ next: () => page([], '2') });

    await release();

    expect(asked).toEqual(['1']);
  });

  it('moves to what the refresh itself brought, without asking for a page', async () => {
    const { asked, release } = await pressDuringRefresh({
      refreshed: () => page([HADES, TUNIC], '1'),
    });

    await release();

    expect(asked).toEqual([]);
    expect(document.activeElement).toBe(card('Tunic'));
  });

  it('asks for nothing when the refresh fails', async () => {
    const { asked, release } = await pressDuringRefresh({
      refreshed: () => problem(503, 'Down.'),
    });

    await release();

    expect(asked).toEqual([]);
    expect(document.activeElement).toBe(loadMore());
  });

  it('asks for nothing when the refresh finds no further page', async () => {
    const { asked, release } = await pressDuringRefresh({ refreshed: () => page([HADES], null) });

    await release();

    expect(asked).toEqual([]);
    expect(document.activeElement).toBe(card('Hades'));
  });

  it('forgets the press when the catalog changes to another list', async () => {
    const { asked, queries, user, release } = await pressDuringRefresh();
    queries.setQueryData(gamesQuery({ q: '', genre: '', sort: 'title' }).queryKey, {
      pages: [{ data: [CUPHEAD], nextCursor: '1' }],
      pageParams: [null],
    });

    await user.selectOptions(screen.getByLabelText('Sort by'), 'title');
    await screen.findByRole('heading', { name: 'Cuphead' });
    await release();

    expect(asked).toEqual([]);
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
