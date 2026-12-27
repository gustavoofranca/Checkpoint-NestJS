import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { SearchField } from './SearchField';

// As in Layout: the field stays mounted while the pages under it change.
function renderSearch(path = '/') {
  const router = createMemoryRouter(
    [
      {
        element: (
          <>
            <SearchField />
            <Outlet />
          </>
        ),
        children: [
          { path: '/', element: <p>Catalog</p> },
          { path: '/games/:slug', element: <p>Game page</p> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return { router, box: screen.getByRole<HTMLInputElement>('searchbox') };
}

// Longer than the field's debounce, so a pending search has been sent.
function pause() {
  return act(() => new Promise((resolve) => setTimeout(resolve, 450)));
}

describe('SearchField', () => {
  it('keeps the space typed before a pause', async () => {
    const { router, box } = renderSearch();
    const user = userEvent.setup();

    await user.type(box, 'dark ');
    await pause();
    expect(router.state.location.search).toBe('?q=dark');
    await user.type(box, 'souls');
    await pause();

    expect(box.value).toBe('dark souls');
    expect(router.state.location.search).toBe('?q=dark+souls');
  });

  it('does not pull the visitor back from a page opened before the search was sent', async () => {
    const { router, box } = renderSearch('/');

    await userEvent.setup().type(box, 'had');
    await act(() => router.navigate('/games/hades'));
    await pause();

    expect(router.state.location.pathname).toBe('/games/hades');
    expect(box.value).toBe('');
  });

  it('drops a pending search when the visitor goes back', async () => {
    const { router, box } = renderSearch('/');
    await act(() => router.navigate('/games/hades'));

    await userEvent.setup().type(box, 'had');
    await act(() => router.navigate(-1));
    await pause();

    expect(router.state.location.pathname + router.state.location.search).toBe('/');
    expect(box.value).toBe('');
  });

  it('opens the catalog with a search typed on another page', async () => {
    const { router, box } = renderSearch('/games/hades');

    await userEvent.setup().type(box, 'dark ');
    await pause();

    expect(router.state.location.pathname + router.state.location.search).toBe('/?q=dark');
    expect(box.value).toBe('dark ');
  });

  it('follows the address when it changes from elsewhere', async () => {
    const { router, box } = renderSearch('/?q=portal');
    expect(box.value).toBe('portal');

    await act(() => router.navigate('/?q=celeste'));
    expect(box.value).toBe('celeste');
    await act(() => router.navigate(-1));
    expect(box.value).toBe('portal');
    await act(() => router.navigate('/'));

    expect(box.value).toBe('');
  });
});
