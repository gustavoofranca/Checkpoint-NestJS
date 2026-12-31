import { act, fireEvent, render, screen } from '@testing-library/react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeViewTransitions, stubViewTransitions } from '../test/view-transitions';
import { Layout } from './Layout';

// In a browser every change of page is a view transition (Layout), and React leaves passive effects
// and their cleanups until it is over, which is later than the search's debounce.
function renderApp() {
  const router = createBrowserRouter([
    {
      element: <Layout />,
      children: [
        { path: '/', element: <p>Catalog</p> },
        { path: '/games/:slug', element: <p>Game page</p> },
      ],
    },
  ]);
  render(<RouterProvider router={router} />);
  return { router, box: screen.getByRole<HTMLInputElement>('searchbox') };
}

function address() {
  return window.location.pathname + window.location.search;
}

// The whole search at once, with its debounce started: unlike userEvent.type, this does not yield
// to the event loop, where a slow machine could send the search before the page is left.
function search(box: HTMLInputElement, query: string) {
  fireEvent.change(box, { target: { value: query } });
}

// Longer than the debounce and the transitions below.
function wait(ms = 900) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Outside act(): inside it React commits at once, without a view transition.
function likeABrowser(timing: Parameters<typeof stubViewTransitions>[0]) {
  const transitions = stubViewTransitions(timing);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
  return transitions;
}

// Testing Library wraps its events in act(), which would commit the pending page with the letter.
function typeOutsideAct(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

describe('SearchField during a page transition', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    vi.stubGlobal('scrollTo', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    removeViewTransitions();
  });

  describe.each([
    ['the new page is still animating in', { animationMs: 500 }],
    ['the new page is not on screen yet', { captureMs: 500 }],
  ])('while %s', (_, timing) => {
    it('keeps the visitor on the game opened from the catalog', async () => {
      const { router, box } = renderApp();
      search(box, 'game');
      const transitions = likeABrowser(timing);

      await router.navigate('/games/hades');
      await wait();

      expect(transitions).toHaveBeenCalled();
      expect(address()).toBe('/games/hades');
      expect(box.value).toBe('');
    });

    it('goes back from a game page without the search', async () => {
      const { router, box } = renderApp();
      await act(() => router.navigate('/games/hades'));
      search(box, 'game');
      const transitions = likeABrowser(timing);

      window.history.back();
      await wait();

      expect(transitions).toHaveBeenCalled();
      expect(address()).toBe('/');
      expect(box.value).toBe('');
    });
  });

  // From another page the search itself opens the catalog, and the visitor may still be typing. A
  // view transition holds the new page back for a moment, and a letter typed then is lost.
  it('keeps a letter typed while its own search is opening the catalog', async () => {
    const { router, box } = renderApp();
    await act(() => router.navigate('/games/hades'));
    search(box, 'dark');
    const transitions = likeABrowser({ captureMs: 500 });

    await vi.waitFor(() => {
      expect(address()).toBe('/?q=dark');
    });
    typeOutsideAct(box, 'darks');
    await wait();

    expect(box.value).toBe('darks');
    expect(address()).toBe('/?q=darks');
    expect(transitions).not.toHaveBeenCalled();
  });

  // A key can arrive after the browser has moved and before React has rendered the new page. The
  // search it starts records the new address, so only the commit can cancel it.
  it('drops a letter typed before the page the browser moved to is rendered', async () => {
    const { router, box } = renderApp();
    await act(() => router.navigate('/games/hades'));
    const transitions = likeABrowser({ animationMs: 500 });

    // Added after the router's own listener, so the router already has the navigation.
    window.addEventListener(
      'popstate',
      () => {
        typeOutsideAct(box, 'game');
      },
      { once: true },
    );
    window.history.back();
    await wait();

    expect(transitions).toHaveBeenCalled();
    expect(address()).toBe('/');
    expect(box.value).toBe('');
  });
});
