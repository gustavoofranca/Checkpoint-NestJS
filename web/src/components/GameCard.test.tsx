import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gameQuery } from '../api/queries';
import type { GameDetail } from '../api/types';
import { GamePage } from '../pages/GamePage';
import { fakeApi, json } from '../test/fake-api';
import { artTransitionName, GameCard } from './GameCard';

const hades: GameDetail = {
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

function sharedImages(): HTMLImageElement[] {
  return [...document.querySelectorAll('img')].filter(
    (image) => image.style.viewTransitionName === artTransitionName(hades.slug),
  );
}

// jsdom has neither View Transitions nor layout. This stands in for the browser: it records which
// images carry the shared name in the two states a browser would snapshot.
function recordViewTransitions() {
  const snapshots: { before: HTMLImageElement[]; after: HTMLImageElement[] }[] = [];
  // The browser API takes either the DOM update itself or an object holding it.
  const startViewTransition = (argument: (() => unknown) | { update: () => unknown }) => {
    const update = typeof argument === 'function' ? argument : argument.update;
    const before = sharedImages();
    // As in a browser, the update runs after this call has returned.
    const done = Promise.resolve()
      .then(update)
      .then(() => {
        snapshots.push({ before, after: sharedImages() });
      });
    return {
      ready: done,
      finished: done,
      updateCallbackDone: done,
      skipTransition: () => undefined,
    };
  };
  Object.defineProperties(document, {
    startViewTransition: { configurable: true, value: startViewTransition },
    fonts: { configurable: true, value: { status: 'loaded', ready: Promise.resolve() } },
  });
  Object.defineProperties(document.documentElement, {
    getAnimations: { configurable: true, value: () => [] },
    animate: { configurable: true, value: () => ({}) },
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
  return snapshots;
}

// The same game twice on one page, as in the "Top rated" row and in the grid below it.
function renderListedTwice() {
  fakeApi({
    'GET /api/v1/games/hades/reviews': () => json(200, { data: [], nextCursor: null }),
  });
  const snapshots = recordViewTransitions();
  const queries = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  queries.setQueryData(gameQuery(hades.slug).queryKey, hades);
  window.history.replaceState(null, '', '/');
  const router = createBrowserRouter([
    {
      path: '/',
      element: (
        <ul>
          <GameCard game={hades} featured />
          <GameCard game={hades} />
        </ul>
      ),
    },
    { path: '/games/:slug', element: <GamePage /> },
  ]);
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return snapshots;
}

describe('GameCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'startViewTransition');
    Reflect.deleteProperty(document, 'fonts');
    Reflect.deleteProperty(document.documentElement, 'getAnimations');
    Reflect.deleteProperty(document.documentElement, 'animate');
  });

  it('morphs only the opened card into the header, even when the game is listed twice', async () => {
    const snapshots = renderListedTwice();
    const opened = screen.getAllByRole('link')[1]?.querySelector('img');

    // A native click outside act(): inside it React commits at once, without a view transition.
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    screen.getAllByRole('link')[1]?.click();
    await screen.findByRole('heading', { level: 1, name: 'Hades' });

    await vi.waitFor(() => {
      expect(snapshots).toHaveLength(1);
    });
    expect(snapshots[0]?.before).toEqual([opened]);
    expect(snapshots[0]?.after).toHaveLength(1);
  });

  // Opened in another tab: this page stays, and the card must not keep the shared name, or the
  // next card opened here would not be the only one holding it.
  it.each(['ctrlKey', 'metaKey', 'shiftKey', 'altKey'])(
    'leaves no name behind after a click with %s held',
    async (key) => {
      const snapshots = renderListedTwice();
      const opened = screen.getAllByRole('link')[1]?.querySelector('img');
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
      const elsewhere = screen.getAllByRole('link')[0];
      // jsdom cannot open tabs: without this it reports the navigation it does not implement.
      elsewhere?.parentElement?.addEventListener('click', (event) => {
        event.preventDefault();
      });
      elsewhere?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, [key]: true }),
      );

      screen.getAllByRole('link')[1]?.click();
      await screen.findByRole('heading', { level: 1, name: 'Hades' });

      await vi.waitFor(() => {
        expect(snapshots).toHaveLength(1);
      });
      expect(snapshots[0]?.before).toEqual([opened]);
    },
  );
});
