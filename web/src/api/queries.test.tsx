import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { session } from '../session/session-store';
import { fakeApi, json, problem } from '../test/fake-api';
import {
  ACCOUNT_QUERY_KEYS,
  libraryEntryQuery,
  ownReviewQuery,
  useDeleteReview,
  useSaveReview,
  useSetLibraryStatus,
} from './queries';
import type { LibraryEntry, LibraryStatus, Review } from './types';

const ANA = {
  id: '0199d4a2-0000-7000-8000-000000000001',
  email: 'ana@checkpoint.test',
  username: 'demo_ana',
  role: 'USER',
  createdAt: '2026-10-01T00:00:00.000Z',
};
const BIA = {
  ...ANA,
  id: '0199d4a2-0000-7000-8000-000000000002',
  email: 'bia@checkpoint.test',
  username: 'demo_bia',
};
const PASSWORD = 'correct horse battery staple';
const GAME = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'hades',
  title: 'Hades',
  headerImageUrl: 'https://images.checkpoint.test/hades.jpg',
};

function review(username: string, body: string): Review {
  return {
    id: `review-${username}`,
    rating: 4,
    body,
    createdAt: '2026-10-02T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    author: { username },
  };
}
const ANA_REVIEW = review(ANA.username, 'Written by Ana.');
const BIA_REVIEW = review(BIA.username, 'Written by Bia.');

const entry = (status: LibraryStatus): LibraryEntry => ({
  game: GAME,
  status,
  updatedAt: '2026-10-02T00:00:00.000Z',
});

const REVIEW_KEY = ownReviewQuery(GAME.slug).queryKey;
const ENTRY_KEY = libraryEntryQuery(GAME.id).queryKey;
const PUT_REVIEW = `PUT /api/v1/games/${GAME.slug}/reviews/me`;
const DELETE_REVIEW = `DELETE /api/v1/games/${GAME.slug}/reviews/me`;
const PUT_ENTRY = `PUT /api/v1/me/library/${GAME.id}`;

// Signed in as Ana, with every write held until the test lets the API answer. A status change is
// refused unless the test says otherwise.
async function signedInAsAna(statusAnswer = () => problem(503, 'Not now.')) {
  let owner = 'ana';
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const held = (response: () => Response) => async () => {
    await answered;
    return response();
  };
  const calls = fakeApi({
    'POST /api/v1/auth/login': () =>
      json(200, { accessToken: `access-${owner}`, tokenType: 'Bearer', expiresIn: 900 }),
    'GET /api/v1/auth/me': (request) =>
      json(200, request.headers.get('Authorization') === 'Bearer access-bia' ? BIA : ANA),
    [PUT_REVIEW]: held(() => json(200, ANA_REVIEW)),
    [DELETE_REVIEW]: held(() => new Response(null, { status: 204 })),
    [PUT_ENTRY]: held(statusAnswer),
  });
  await session.signIn(ANA.email, PASSWORD);

  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  // What a refresh that returns another account's token does: the store adopts it and main.tsx
  // drops the account queries, once.
  const switchToBia = async () => {
    owner = 'bia';
    await act(() => session.signIn(BIA.email, PASSWORD));
    for (const key of ACCOUNT_QUERY_KEYS) {
      client.removeQueries({ queryKey: [key] });
    }
  };
  const sent = (request: string) =>
    vi.waitFor(() => {
      expect(calls).toContain(request);
    });
  return { client, wrapper, answer, switchToBia, sent };
}

describe('a write that answers after another account took over the screen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not put a saved review into the form of the new account', async () => {
    const { client, wrapper, answer, switchToBia, sent } = await signedInAsAna();
    const { result, rerender } = renderHook(() => useSaveReview(GAME.slug), { wrapper });
    act(() => {
      result.current.mutate({ rating: 4, body: ANA_REVIEW.body });
    });
    await sent(PUT_REVIEW);

    await switchToBia();
    rerender(); // a re-render hands the pending mutation the callbacks of the new render
    client.setQueryData(REVIEW_KEY, BIA_REVIEW); // her refetch answers first
    act(answer);
    await vi.waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(client.getQueryData(REVIEW_KEY)).toEqual(BIA_REVIEW);
  });

  it('does not clear the review of the new account after a delete', async () => {
    const { client, wrapper, answer, switchToBia, sent } = await signedInAsAna();
    const { result, rerender } = renderHook(() => useDeleteReview(GAME.slug), { wrapper });
    act(() => {
      result.current.mutate();
    });
    await sent(DELETE_REVIEW);

    await switchToBia();
    rerender();
    client.setQueryData(REVIEW_KEY, BIA_REVIEW);
    act(answer);
    await vi.waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(client.getQueryData(REVIEW_KEY)).toEqual(BIA_REVIEW);
  });

  it('does not roll a failed status change back into the library of the new account', async () => {
    const { client, wrapper, answer, switchToBia, sent } = await signedInAsAna();
    client.setQueryData(ENTRY_KEY, entry('PLAYING'));
    const { result, rerender } = renderHook(() => useSetLibraryStatus(GAME.id), { wrapper });
    act(() => {
      result.current.mutate('COMPLETED');
    });
    await sent(PUT_ENTRY);

    await switchToBia();
    rerender();
    client.setQueryData(ENTRY_KEY, entry('DROPPED'));
    act(answer);
    await vi.waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(client.getQueryData(ENTRY_KEY)).toEqual(entry('DROPPED'));
  });

  it('does not put a saved status into the library of the new account', async () => {
    const { client, wrapper, answer, switchToBia, sent } = await signedInAsAna(() =>
      json(200, entry('COMPLETED')),
    );
    const { result, rerender } = renderHook(() => useSetLibraryStatus(GAME.id), { wrapper });
    act(() => {
      result.current.mutate('COMPLETED');
    });
    await sent(PUT_ENTRY);

    await switchToBia();
    rerender();
    client.setQueryData(ENTRY_KEY, entry('DROPPED'));
    act(answer);
    await vi.waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(client.getQueryData(ENTRY_KEY)).toEqual(entry('DROPPED'));
  });

  it('still writes the answers while the same account is signed in', async () => {
    const { client, wrapper, answer, sent } = await signedInAsAna();
    client.setQueryData(ENTRY_KEY, entry('PLAYING'));
    const { result } = renderHook(
      () => ({ save: useSaveReview(GAME.slug), status: useSetLibraryStatus(GAME.id) }),
      { wrapper },
    );
    act(() => {
      result.current.save.mutate({ rating: 4, body: ANA_REVIEW.body });
      result.current.status.mutate('COMPLETED');
    });
    await sent(PUT_REVIEW);
    await sent(PUT_ENTRY);
    act(answer);
    await vi.waitFor(() => {
      expect(result.current.save.isSuccess).toBe(true);
      expect(result.current.status.isError).toBe(true);
    });

    expect(client.getQueryData(REVIEW_KEY)).toEqual(ANA_REVIEW);
    expect(client.getQueryData(ENTRY_KEY)).toEqual(entry('PLAYING')); // rolled back
  });

  it('still clears the review after a delete by the same account', async () => {
    const { client, wrapper, answer, sent } = await signedInAsAna();
    client.setQueryData(REVIEW_KEY, ANA_REVIEW);
    const { result } = renderHook(() => useDeleteReview(GAME.slug), { wrapper });
    act(() => {
      result.current.mutate();
    });
    await sent(DELETE_REVIEW);
    act(answer);
    await vi.waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(client.getQueryData(REVIEW_KEY)).toBeNull();
  });
});
