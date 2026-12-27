import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen } from '@testing-library/react';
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

describe('Layout sticky header', () => {
  // WCAG 2.4.11. jsdom has no layout, so this holds what the browser needs: whatever takes the
  // focus in the page keeps at least the height of the header above it when scrolled into view.
  it('keeps room above what takes the focus in the page', () => {
    const router = createMemoryRouter([{ element: <Layout />, path: '/' }]);
    render(<RouterProvider router={router} />);
    const bar = screen.getByRole('banner').firstElementChild;
    // Tailwind's h-<n> is n quarters of a rem.
    const headerRem = Number(/(?:^|\s)h-(\d+)(?:\s|$)/.exec(bar?.className ?? '')?.[1]) / 4;

    // Read from disk: Vitest empties stylesheets that are imported.
    const styles = readFileSync(join(import.meta.dirname, '../styles.css'), 'utf8');
    const reserved = Number(
      /main :focus\s*\{\s*scroll-margin-top:\s*([\d.]+)rem/.exec(styles)?.[1],
    );

    expect(headerRem).toBeGreaterThan(0);
    expect(reserved).toBeGreaterThan(headerRem);
    // The header is not part of what that rule selects, and there is no scroll padding on the
    // document: with it, Chrome takes the header's own fields to be hidden, and focusing the
    // search throws a scrolled page back to the top.
    expect(screen.getByRole('main').contains(screen.getByRole('searchbox'))).toBe(false);
    expect(styles).not.toMatch(/scroll-padding(-top)?\s*:/);
  });
});
