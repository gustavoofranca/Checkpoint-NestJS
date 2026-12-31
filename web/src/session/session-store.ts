import { ApiError } from '../api/api-error';
import { authApi, expectNoContent, setTokenSource, unwrap } from '../api/client';
import type { AccessToken, Account } from '../api/types';

export type SessionState =
  { status: 'restoring' } | { status: 'signed-out' } | { status: 'signed-in'; account: Account };

// Refresh this long before the access token expires, so requests never carry an expired one.
const REFRESH_MARGIN_MS = 60_000;
// How long to wait before trying a refresh that failed for a passing reason.
const REFRESH_RETRY_MS = 30_000;

// Login, refresh and logout each replace or drop the one refresh cookie that every tab shares, so
// they run one at a time across tabs: two refreshes with the same cookie look like theft to the
// API, which ends the session (docs/adr/0004). A browser without Web Locks runs them directly and
// keeps that risk, which costs a new sign-in and nothing else.
function withCookieLock<T>(task: () => Promise<T>): Promise<T> {
  return 'locks' in navigator ? navigator.locks.request('checkpoint-session', task) : task();
}

// The session lives in memory only (docs/DESIGN.md, Front-end security): the access token in a
// variable, the refresh token in the HttpOnly cookie the browser holds. A reload restores the
// session by calling the refresh endpoint; nothing is written to localStorage or sessionStorage.
export class SessionStore {
  private state: SessionState = { status: 'restoring' };
  private accessToken: string | null = null;
  private expiresAt = 0;
  private refreshing: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly now: () => number = Date.now) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): SessionState => this.state;

  // Who is on screen, or null when nobody is signed in.
  accountId(): string | null {
    return this.state.status === 'signed-in' ? this.state.account.id : null;
  }

  // The token for the next API request, renewed first when it is about to expire.
  readonly tokenForRequest = async (): Promise<string | null> => {
    const askedBy = this.accountId();
    if (this.accessToken !== null && this.now() >= this.expiresAt - REFRESH_MARGIN_MS) {
      await this.refresh();
    }
    // A request made while one account was on screen never leaves with another one's token.
    return this.accountId() === askedBy ? this.accessToken : null;
  };

  // Called once on page load. Without a valid refresh cookie the visitor is simply signed out.
  async restore(): Promise<void> {
    await this.refresh();
    if (this.state.status === 'restoring') {
      this.setState({ status: 'signed-out' });
    }
  }

  signIn(email: string, password: string): Promise<void> {
    return withCookieLock(async () => {
      const token = await unwrap(authApi.POST('/api/v1/auth/login', { body: { email, password } }));
      try {
        await this.adopt(token);
      } catch (error) {
        // The API has already set the cookie: end that session, or a reload would be signed in
        // after the form said otherwise. The failure to report stays the first one.
        await this.endSession().catch(() => undefined);
        throw error;
      }
    });
  }

  async signUp(email: string, username: string, password: string): Promise<void> {
    await unwrap(authApi.POST('/api/v1/auth/register', { body: { email, username, password } }));
    try {
      await this.signIn(email, password);
    } catch (error) {
      // Sending the form again would only be told that the email or username is taken.
      const cause = error instanceof ApiError ? error : undefined;
      throw new ApiError(
        cause?.status ?? 0,
        'Your account was created. Sign in to continue.',
        cause?.requestId,
      );
    }
  }

  signOut(): Promise<void> {
    return withCookieLock(() => this.endSession());
  }

  // Run under the cookie lock. The tab forgets the token whatever the API answers.
  private async endSession(): Promise<void> {
    try {
      await expectNoContent(authApi.POST('/api/v1/auth/logout'));
    } finally {
      this.clear();
    }
  }

  // The token and the account it belongs to change together. Every tab shares the refresh cookie,
  // so a new token may be someone else's: the API says whose it is before it is used.
  private async adopt(token: AccessToken): Promise<void> {
    const account = await unwrap(
      authApi.GET('/api/v1/auth/me', {
        headers: { Authorization: `Bearer ${token.accessToken}` },
      }),
    );
    this.acceptToken(token);
    this.setState({ status: 'signed-in', account });
  }

  // Concurrent callers in this tab share one refresh: the API rotates the cookie on every use.
  private refresh(): Promise<void> {
    this.refreshing ??= withCookieLock(() => this.requestRefresh()).finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async requestRefresh(): Promise<void> {
    try {
      await this.adopt(await unwrap(authApi.POST('/api/v1/auth/refresh')));
    } catch (error) {
      // Only a 401 or a 403 says there is no session. A network failure, a 429 or a 5xx says
      // nothing about it: keep what is on screen and try again, on a timer or on the next request.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        this.clear();
      } else {
        this.refreshIn(REFRESH_RETRY_MS);
      }
    }
  }

  private acceptToken(token: AccessToken): void {
    this.accessToken = token.accessToken;
    this.expiresAt = this.now() + token.expiresIn * 1000;
    this.refreshIn(Math.max(token.expiresIn * 1000 - REFRESH_MARGIN_MS, 0));
  }

  private refreshIn(delayMs: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.refresh();
    }, delayMs);
  }

  private clear(): void {
    clearTimeout(this.timer);
    this.accessToken = null;
    this.expiresAt = 0;
    this.setState({ status: 'signed-out' });
  }

  private setState(state: SessionState): void {
    this.state = state;
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const session = new SessionStore();
setTokenSource(session.tokenForRequest);
