import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, json, problem } from '../test/fake-api';
import { SessionStore } from './session-store';

const ACCOUNT = {
  id: '0199d4a2-0000-7000-8000-000000000001',
  email: 'ana@checkpoint.test',
  username: 'demo_ana',
  role: 'USER',
  createdAt: '2026-10-01T00:00:00.000Z',
};
const OTHER_ACCOUNT = {
  ...ACCOUNT,
  id: '0199d4a2-0000-7000-8000-000000000002',
  email: 'bia@checkpoint.test',
  username: 'demo_bia',
};
const PASSWORD = 'correct horse battery staple';
const token = (value: string) =>
  json(200, { accessToken: value, tokenType: 'Bearer', expiresIn: 900 });
// Like the API, answers for the owner of the token it gets.
const me = (request: Request) =>
  json(200, request.headers.get('Authorization') === 'Bearer access-bia' ? OTHER_ACCOUNT : ACCOUNT);
// Lets every request that is already on its way reach the fake API.
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 5));
// An answer the test holds back until it says so.
function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}
// jsdom has no Web Locks. One queue per name, shared by every store, as tabs of one browser do.
function fakeLocks() {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request<T>(name: string, task: () => Promise<T>): Promise<T> {
      const result = (queues.get(name) ?? Promise.resolve()).then(task, task);
      queues.set(
        name,
        result.catch(() => undefined),
      );
      return result;
    },
  };
}

describe('SessionStore', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('restores a session from the refresh cookie and loads the account', async () => {
    const calls = fakeApi({
      'POST /api/v1/auth/refresh': () => token('access-1'),
      'GET /api/v1/auth/me': (request) =>
        request.headers.get('Authorization') === 'Bearer access-1'
          ? json(200, ACCOUNT)
          : problem(401, 'no token'),
    });
    const store = new SessionStore();

    await store.restore();

    expect(store.getSnapshot()).toEqual({ status: 'signed-in', account: ACCOUNT });
    expect(calls).toEqual(['POST /api/v1/auth/refresh', 'GET /api/v1/auth/me']);
  });

  it('is signed out when there is no session to restore', async () => {
    fakeApi({ 'POST /api/v1/auth/refresh': () => problem(401, 'The session is invalid.') });
    const store = new SessionStore();

    await store.restore();

    expect(store.getSnapshot()).toEqual({ status: 'signed-out' });
    expect(await store.tokenForRequest()).toBeNull();
  });

  it('shares one refresh between concurrent requests near expiry', async () => {
    let now = 0;
    let refreshes = 0;
    fakeApi({
      'POST /api/v1/auth/login': () => token('access-1'),
      'GET /api/v1/auth/me': () => json(200, ACCOUNT),
      'POST /api/v1/auth/refresh': () => {
        refreshes += 1;
        return token(`access-${String(refreshes + 1)}`);
      },
    });
    const store = new SessionStore(() => now);
    await store.signIn('ana@checkpoint.test', 'correct horse battery staple');

    now = 850_000; // 50 s before the 15-minute token expires
    const tokens = await Promise.all([store.tokenForRequest(), store.tokenForRequest()]);

    expect(refreshes).toBe(1);
    expect(tokens).toEqual(['access-2', 'access-2']);
  });

  it('surfaces a failed sign-in as the API error and stays signed out', async () => {
    fakeApi({
      'POST /api/v1/auth/login': () => problem(401, 'Invalid email or password.', 'req-42'),
    });
    const store = new SessionStore();

    await expect(store.signIn('ana@checkpoint.test', 'wrong')).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password.',
      requestId: 'req-42',
    });
    expect(await store.tokenForRequest()).toBeNull();
  });

  it.each([204, 503])(
    'ends the session a failed sign-in started, whatever the logout answers (%s)',
    async (logoutStatus) => {
      const calls = fakeApi({
        'POST /api/v1/auth/login': () => token('access-1'),
        'GET /api/v1/auth/me': () => problem(500, 'Boom.'),
        'POST /api/v1/auth/logout': () =>
          logoutStatus === 204
            ? new Response(null, { status: 204 })
            : problem(logoutStatus, 'Not now.'),
      });
      const store = new SessionStore();

      // The error reported is the one that stopped the sign-in.
      await expect(store.signIn(ACCOUNT.email, PASSWORD)).rejects.toMatchObject({
        status: 500,
        message: 'Boom.',
      });

      expect(calls).toContain('POST /api/v1/auth/logout');
      expect(store.getSnapshot()).toEqual({ status: 'signed-out' });
      expect(await store.tokenForRequest()).toBeNull();
    },
  );

  it('says the account exists when only the sign-in after the sign-up fails', async () => {
    fakeApi({
      'POST /api/v1/auth/register': () => json(201, ACCOUNT),
      'POST /api/v1/auth/login': () => problem(503, 'Not now.', 'req-7'),
    });
    const store = new SessionStore();

    await expect(store.signUp(ACCOUNT.email, ACCOUNT.username, PASSWORD)).rejects.toMatchObject({
      status: 503,
      message: 'Your account was created. Sign in to continue.',
      requestId: 'req-7',
    });
  });

  it('forgets the token on sign-out even when the API cannot be reached', async () => {
    fakeApi({
      'POST /api/v1/auth/login': () => token('access-1'),
      'GET /api/v1/auth/me': () => json(200, ACCOUNT),
      'POST /api/v1/auth/logout': () => Promise.reject(new TypeError('network down')),
    });
    const store = new SessionStore();
    await store.signIn('ana@checkpoint.test', 'correct horse battery staple');

    await expect(store.signOut()).rejects.toMatchObject({ status: 0 });

    expect(store.getSnapshot()).toEqual({ status: 'signed-out' });
    expect(await store.tokenForRequest()).toBeNull();
  });

  it('follows the shared cookie to another account without lending its token to older requests', async () => {
    let now = 0;
    fakeApi({
      'POST /api/v1/auth/login': () => token('access-ana'),
      'GET /api/v1/auth/me': me,
      // Another tab has signed out and signed in as Bia since: the cookie is hers now.
      'POST /api/v1/auth/refresh': () => token('access-bia'),
    });
    const store = new SessionStore(() => now);
    await store.signIn(ACCOUNT.email, PASSWORD);

    now = 850_000;
    // Asked for while Ana was on screen: it must not leave with Bia's token.
    expect(await store.tokenForRequest()).toBeNull();
    expect(store.getSnapshot()).toEqual({ status: 'signed-in', account: OTHER_ACCOUNT });
    expect(await store.tokenForRequest()).toBe('access-bia');
  });

  it('keeps the old account and token while the owner of a new token is unknown', async () => {
    let now = 0;
    fakeApi({
      'POST /api/v1/auth/login': () => token('access-ana'),
      'GET /api/v1/auth/me': (request) =>
        request.headers.get('Authorization') === 'Bearer access-bia'
          ? Promise.reject(new TypeError('network down'))
          : me(request),
      'POST /api/v1/auth/refresh': () => token('access-bia'),
    });
    const store = new SessionStore(() => now);
    await store.signIn(ACCOUNT.email, PASSWORD);

    now = 850_000;
    expect(await store.tokenForRequest()).toBe('access-ana');
    expect(store.getSnapshot()).toEqual({ status: 'signed-in', account: ACCOUNT });
  });

  it('swaps token and account together when signing in over another account', async () => {
    let logins = 0;
    const meForBia = gate();
    const calls = fakeApi({
      'POST /api/v1/auth/login': () => {
        logins += 1;
        return token(logins === 1 ? 'access-ana' : 'access-bia');
      },
      'GET /api/v1/auth/me': async (request) => {
        if (request.headers.get('Authorization') === 'Bearer access-bia') {
          await meForBia.opened;
        }
        return me(request);
      },
    });
    const store = new SessionStore();
    await store.signIn(ACCOUNT.email, PASSWORD);

    const signingIn = store.signIn(OTHER_ACCOUNT.email, PASSWORD);
    await vi.waitFor(() => {
      expect(calls.filter((call) => call === 'GET /api/v1/auth/me')).toHaveLength(2);
    });
    expect(await store.tokenForRequest()).toBe('access-ana');

    meForBia.open();
    await signingIn;
    expect(await store.tokenForRequest()).toBe('access-bia');
    expect(store.getSnapshot()).toEqual({ status: 'signed-in', account: OTHER_ACCOUNT });
  });

  it.each([429, 500, 502, 503])(
    'stays signed in when the timed refresh gets a %s, and tries again',
    async (status) => {
      let now = 0;
      let down = true;
      fakeApi({
        'POST /api/v1/auth/login': () => token('access-1'),
        'GET /api/v1/auth/me': me,
        'POST /api/v1/auth/refresh': () => (down ? problem(status, 'Not now.') : token('access-2')),
      });
      const store = new SessionStore(() => now);
      await store.signIn(ACCOUNT.email, PASSWORD);

      now = 850_000; // the access token still has 50 s
      expect(await store.tokenForRequest()).toBe('access-1');
      expect(store.getSnapshot()).toEqual({ status: 'signed-in', account: ACCOUNT });

      down = false;
      expect(await store.tokenForRequest()).toBe('access-2');
    },
  );

  it.each([401, 403])('signs out when the refresh is refused with a %s', async (status) => {
    let now = 0;
    fakeApi({
      'POST /api/v1/auth/login': () => token('access-1'),
      'GET /api/v1/auth/me': me,
      'POST /api/v1/auth/refresh': () => problem(status, 'The session is invalid.'),
    });
    const store = new SessionStore(() => now);
    await store.signIn(ACCOUNT.email, PASSWORD);

    now = 850_000;
    expect(await store.tokenForRequest()).toBeNull();
    expect(store.getSnapshot()).toEqual({ status: 'signed-out' });
  });

  it('restores the session later when the API could not answer on page load', async () => {
    vi.useFakeTimers();
    let down = true;
    fakeApi({
      'POST /api/v1/auth/refresh': () => (down ? problem(503, 'Not now.') : token('access-1')),
      'GET /api/v1/auth/me': me,
    });
    const store = new SessionStore();
    await store.restore();
    expect(store.getSnapshot()).toEqual({ status: 'signed-out' });

    down = false;
    await vi.advanceTimersByTimeAsync(30_000);

    await vi.waitFor(() => {
      expect(store.getSnapshot()).toEqual({ status: 'signed-in', account: ACCOUNT });
    });
  });

  it('stops retrying once the user signs out', async () => {
    vi.useFakeTimers();
    const calls = fakeApi({
      'POST /api/v1/auth/refresh': () => problem(503, 'Not now.'),
      'POST /api/v1/auth/logout': () => problem(503, 'Not now.'),
    });
    const store = new SessionStore();
    await store.restore();
    await expect(store.signOut()).rejects.toMatchObject({ status: 503 });

    await vi.advanceTimersByTimeAsync(120_000);

    expect(calls.filter((call) => call === 'POST /api/v1/auth/refresh')).toHaveLength(1);
  });
});

describe('SessionStore across tabs', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { locks: fakeLocks() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lets two tabs refresh at once without the API seeing a reused cookie', async () => {
    let cookie = 'r1';
    let valid = 'r1';
    let revoked = false;
    fakeApi({
      // As in docs/adr/0004: one rotation per cookie, and reuse revokes the family.
      'POST /api/v1/auth/refresh': async () => {
        const presented = cookie;
        await nextTask();
        if (revoked || presented !== valid) {
          revoked = true;
          return problem(401, 'The session is invalid.');
        }
        valid = `${valid}+`;
        cookie = valid;
        return token('access-ana');
      },
      'GET /api/v1/auth/me': me,
    });
    const tabs = [new SessionStore(), new SessionStore()];

    await Promise.all(tabs.map((tab) => tab.restore()));

    expect(revoked).toBe(false);
    expect(tabs.map((tab) => tab.getSnapshot().status)).toEqual(['signed-in', 'signed-in']);
  });

  it('signs in after a refresh of another tab, so the old cookie cannot replace the new one', async () => {
    let cookie = 'ana';
    const refresh = gate();
    fakeApi({
      'POST /api/v1/auth/refresh': async () => {
        await refresh.opened;
        cookie = 'ana';
        return token('access-ana');
      },
      'POST /api/v1/auth/login': () => {
        cookie = 'bia';
        return token('access-bia');
      },
      'GET /api/v1/auth/me': me,
    });

    const restoring = new SessionStore().restore();
    const signingIn = new SessionStore().signIn(OTHER_ACCOUNT.email, PASSWORD);
    await nextTask();
    refresh.open();
    await Promise.all([restoring, signingIn]);

    expect(cookie).toBe('bia');
  });

  it('stays signed out when asked to sign out while a refresh is in flight', async () => {
    let now = 0;
    const refresh = gate();
    fakeApi({
      'POST /api/v1/auth/login': () => token('access-ana'),
      'GET /api/v1/auth/me': me,
      'POST /api/v1/auth/refresh': async () => {
        await refresh.opened;
        return token('access-ana');
      },
      'POST /api/v1/auth/logout': () => new Response(null, { status: 204 }),
    });
    const store = new SessionStore(() => now);
    await store.signIn(ACCOUNT.email, PASSWORD);

    now = 850_000;
    const request = store.tokenForRequest();
    const signingOut = store.signOut();
    await nextTask();
    refresh.open();
    await Promise.all([request, signingOut]);

    expect(store.getSnapshot()).toEqual({ status: 'signed-out' });
    expect(await store.tokenForRequest()).toBeNull();
  });
});
