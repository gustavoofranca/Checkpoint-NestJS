import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, gate, json, problem } from '../test/fake-api';
import { SignInPage, SignUpPage } from './AuthPages';

function renderSignIn(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <SignInPage /> },
      { path: '*', element: <p>Landed</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

async function signIn() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), 'ana@checkpoint.test');
  await user.type(screen.getByLabelText('Password'), 'correct horse battery staple');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('SignInPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns to the page the visitor came from', async () => {
    fakeApi({
      'POST /api/v1/auth/login': () =>
        json(200, { accessToken: 'a', tokenType: 'Bearer', expiresIn: 900 }),
      'GET /api/v1/auth/me': () =>
        json(200, {
          id: '1',
          email: 'ana@checkpoint.test',
          username: 'demo_ana',
          role: 'USER',
          createdAt: '2026-10-01T00:00:00.000Z',
        }),
    });
    const router = renderSignIn('/sign-in?from=%2Fgames%2Fhades');

    await signIn();

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/games/hades');
    });
  });

  it('never redirects to another site through ?from=', async () => {
    fakeApi({
      'POST /api/v1/auth/login': () =>
        json(200, { accessToken: 'a', tokenType: 'Bearer', expiresIn: 900 }),
      'GET /api/v1/auth/me': () =>
        json(200, {
          id: '1',
          email: 'ana@checkpoint.test',
          username: 'demo_ana',
          role: 'USER',
          createdAt: '2026-10-01T00:00:00.000Z',
        }),
    });
    const router = renderSignIn('/sign-in?from=%2F%2Fevil.example%2Fphish');

    await signIn();

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
  });

  it('shows the generic API message and its request id when the login fails', async () => {
    fakeApi({
      'POST /api/v1/auth/login': () => problem(401, 'Invalid email or password.', 'req-9'),
    });
    renderSignIn('/sign-in');

    await signIn();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Invalid email or password.');
    expect(alert.textContent).toContain('req-9');
  });

  it('validates the fields before calling the API', async () => {
    const calls = fakeApi({});
    renderSignIn('/sign-in');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Enter your email address.')).toBeTruthy();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(calls).toEqual([]);
  });
});

// With nothing moving, a screen reader user hears nothing: the first field at fault takes the
// focus, and is read with its error.
describe('submitting an invalid form', () => {
  const fill = async (values: [label: string, value: string][], button: string) => {
    const user = userEvent.setup();
    for (const [label, value] of values) {
      await user.type(screen.getByLabelText(label), value);
    }
    await user.click(screen.getByRole('button', { name: button }));
  };

  it.each([
    ['Email', []],
    ['Password', [['Email', 'ana@checkpoint.test']]],
  ] as [string, [string, string][]][])('focuses %s on sign-in', async (field, values) => {
    renderSignIn('/sign-in');

    await fill(values, 'Sign in');

    expect(document.activeElement).toBe(screen.getByLabelText(field));
  });

  it.each([
    ['Email', []],
    ['Username', [['Email', 'ana@checkpoint.test']]],
    [
      'Password',
      [
        ['Email', 'ana@checkpoint.test'],
        ['Username', 'demo_ana'],
      ],
    ],
  ] as [string, [string, string][]][])('focuses %s on sign-up', async (field, values) => {
    const router = createMemoryRouter([{ path: '/sign-up', element: <SignUpPage /> }], {
      initialEntries: ['/sign-up'],
    });
    render(<RouterProvider router={router} />);

    await fill(values, 'Create account');

    expect(document.activeElement).toBe(screen.getByLabelText(field));
  });
});

describe('a form on its way', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const forms = [
    {
      name: 'sign-in',
      page: <SignInPage />,
      route: 'POST /api/v1/auth/login',
      idle: 'Sign in',
      busy: 'Signing in…',
      values: [
        ['Email', 'ana@checkpoint.test'],
        ['Password', 'correct horse battery staple'],
      ],
    },
    {
      name: 'sign-up',
      page: <SignUpPage />,
      route: 'POST /api/v1/auth/register',
      idle: 'Create account',
      busy: 'Creating account…',
      values: [
        ['Email', 'ana@checkpoint.test'],
        ['Username', 'demo_ana'],
        ['Password', 'correct horse battery staple'],
      ],
    },
  ];

  // The API refuses every attempt, once the test lets it answer.
  async function filled({ page, route, idle, values }: (typeof forms)[number]) {
    const answer = gate();
    const calls = fakeApi({
      [route]: async () => {
        await answer.wait;
        return problem(401, 'Refused.');
      },
    });
    const router = createMemoryRouter([{ path: '/', element: page }]);
    render(<RouterProvider router={router} />);
    const user = userEvent.setup();
    for (const [label = '', value = ''] of values) {
      await user.type(screen.getByLabelText(label), value);
    }
    const button = screen.getByRole<HTMLButtonElement>('button', { name: idle });
    return { user, button, calls, answer };
  }

  it.each(forms)('$name keeps the focus on its button and is sent once', async (form) => {
    const { user, button, calls, answer } = await filled(form);

    button.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: form.busy });

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
    answer.open();
    await screen.findByRole('alert');
    expect(calls).toEqual([form.route]);

    // Refused: the focus is still there, and the form can be sent again.
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
    await user.keyboard('{Enter}');
    await vi.waitFor(() => {
      expect(calls).toEqual([form.route, form.route]);
    });
  });

  it.each(forms)('$name is sent once for two activations before it re-renders', async (form) => {
    const { button, calls, answer } = await filled(form);

    act(() => {
      button.click();
      button.click();
    });
    answer.open();
    await screen.findByRole('alert');

    expect(calls).toEqual([form.route]);
  });
});
