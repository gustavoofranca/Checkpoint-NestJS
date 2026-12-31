import { act, render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { session } from '../session/session-store';
import { fakeApi, json, problem } from '../test/fake-api';
import { AccountMenu } from './AccountMenu';

const ACCOUNT = {
  id: '0199d4a2-0000-7000-8000-000000000001',
  email: 'ana@checkpoint.test',
  username: 'demo_ana',
  role: 'USER',
  createdAt: '2026-10-01T00:00:00.000Z',
};

// A signed-in API whose logout fails until the test says otherwise.
function fakeSessionApi() {
  const api = { logoutFails: true };
  fakeApi({
    'POST /api/v1/auth/login': () =>
      json(200, { accessToken: 'access-1', tokenType: 'Bearer', expiresIn: 900 }),
    'GET /api/v1/auth/me': () => json(200, ACCOUNT),
    'POST /api/v1/auth/logout': () =>
      api.logoutFails ? problem(503, 'Not now.', 'req-5') : new Response(null, { status: 204 }),
  });
  return api;
}

async function signIn() {
  await act(() => session.signIn(ACCOUNT.email, 'correct horse battery staple'));
}

function renderMenu() {
  const router = createMemoryRouter([{ path: '*', element: <AccountMenu /> }], {
    initialEntries: ['/games/hades'],
  });
  render(<RouterProvider router={router} />);
  return router;
}

async function signOutFromMenu(user: UserEvent) {
  screen.getByRole('button', { name: /demo_ana/ }).focus();
  await user.keyboard('{Enter}');
  await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
}

describe('AccountMenu', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says a failed sign-out failed and lets the user try again', async () => {
    const api = fakeSessionApi();
    await signIn();
    const router = renderMenu();
    const user = userEvent.setup();

    await signOutFromMenu(user);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('this browser may still be signed in');
    expect(alert.textContent).toContain('req-5');
    expect(router.state.location.pathname).toBe('/games/hades');

    api.logoutFails = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('drops the warning once someone has signed in again', async () => {
    const api = fakeSessionApi();
    await signIn();
    renderMenu();
    await signOutFromMenu(userEvent.setup());
    await screen.findByRole('alert');

    await signIn();
    api.logoutFails = false;
    await act(() => session.signOut());

    expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Below 640 px the header has no room for both links. jsdom applies no CSS, so this holds the
  // rule that hides it: max-sm:hidden is a media query and wins over the inline-flex every button
  // has; a bare `hidden` comes before it in the built CSS and loses.
  it('leaves "Sign up" out of the header on a phone', async () => {
    const api = fakeSessionApi();
    api.logoutFails = false;
    await act(() => session.signOut());
    renderMenu();

    const classes = screen.getByRole('link', { name: 'Sign up' }).classList;

    expect(classes).toContain('max-sm:hidden');
    expect(classes).not.toContain('hidden');
  });

  // The CSP allows stylesheets from this origin only (nginx/default.conf.template): a <style>
  // element added by a component is refused by the browser and reported as a violation.
  it('adds no style element to the page when the menu opens', async () => {
    fakeSessionApi();
    await signIn();
    renderMenu();

    screen.getByRole('button', { name: /demo_ana/ }).focus();
    await userEvent.setup().keyboard('{Enter}');
    await screen.findByRole('menu');

    expect(document.querySelectorAll('style')).toHaveLength(0);
  });

  it('closes the menu with Escape and gives the keyboard back to its button', async () => {
    fakeSessionApi();
    await signIn();
    renderMenu();
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: /demo_ana/ });
    trigger.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');

    await user.keyboard('{Escape}');

    await vi.waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });
});
