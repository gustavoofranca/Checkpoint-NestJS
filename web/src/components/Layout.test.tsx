import { act, render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from './Layout';

// jsdom has no layout, so this records the requests to scroll rather than where the page ends up.
const scrollTo = vi.fn();

function renderLayout() {
  const router = createMemoryRouter(
    [
      {
        element: <Layout />,
        children: [
          { path: '/', element: <p>Catalog</p> },
          { path: '/games/:slug', element: <p>Game page</p> },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  // Nothing to do on the first page: after a reload the browser puts the visitor back.
  expect(scrollTo).not.toHaveBeenCalled();
  return router;
}

describe('Layout scroll position', () => {
  beforeEach(() => {
    scrollTo.mockReset();
    vi.stubGlobal('scrollTo', scrollTo);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens a new page at its top', async () => {
    const router = renderLayout();

    await act(() => router.navigate('/games/hades'));

    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
  });

  it('stays put when a filter or a search changes the catalog', async () => {
    const router = renderLayout();

    await act(() => router.navigate('/?genre=action', { replace: true }));
    await act(() => router.navigate('/?genre=action&q=had', { replace: true }));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('leaves back and forward to the browser', async () => {
    const router = renderLayout();
    await act(() => router.navigate('/games/hades'));
    scrollTo.mockClear();

    await act(() => router.navigate(-1));
    await act(() => router.navigate(1));

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
