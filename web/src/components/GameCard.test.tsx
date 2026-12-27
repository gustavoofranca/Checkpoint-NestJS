import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gameQuery } from '../api/queries';
import type { GameDetail } from '../api/types';
import { GamePage } from '../pages/GamePage';
import { fakeApi, json } from '../test/fake-api';
import { removeViewTransitions, stubViewTransitions } from '../test/view-transitions';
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

// Records which images carry the shared name in the two states a browser would snapshot.
function recordViewTransitions() {
  const snapshots: { before: HTMLImageElement[]; after: HTMLImageElement[] }[] = [];
  stubViewTransitions({
    onStart: () => {
      const before = sharedImages();
      return () => {
        snapshots.push({ before, after: sharedImages() });
      };
    },
  });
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
    removeViewTransitions();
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
