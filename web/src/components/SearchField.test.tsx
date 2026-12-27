import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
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
