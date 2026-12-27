import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { saveIndicator } from '../save-indicator/save-indicator';
import { session } from '../session/session-store';
import { api, expectNoContent, orNull, unwrap } from './client';
import type { GameSort, LibraryStatus, Review } from './types';

export const PAGE_SIZE = 20;

// Queries whose answer depends on who is signed in; dropped whenever the account changes, so one
// person never sees another's review form or library after a sign-out in the same tab.
export const ACCOUNT_QUERY_KEYS = ['own-review', 'library-entry', 'library'] as const;

export interface CatalogFilters {
  q: string;
  genre: string;
  sort: GameSort;
}

export const genresQuery = queryOptions({
  queryKey: ['genres'],
  queryFn: () => unwrap(api.GET('/api/v1/genres')),
  staleTime: 5 * 60_000,
});

export const featuredQuery = queryOptions({
  queryKey: ['featured'],
  queryFn: () =>
    unwrap(api.GET('/api/v1/games', { params: { query: { sort: 'top_rated', limit: 8 } } })),
  staleTime: 5 * 60_000,
});

export function gamesQuery(filters: CatalogFilters) {
  return infiniteQueryOptions({
    queryKey: ['games', filters],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/games', {
          params: {
            query: {
              limit: PAGE_SIZE,
              sort: filters.sort,
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...(filters.genre === '' ? {} : { genre: filters.genre }),
              ...(pageParam === null ? {} : { cursor: pageParam }),
            },
          },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function gameQuery(slug: string) {
  return queryOptions({
    queryKey: ['game', slug],
    queryFn: () => unwrap(api.GET('/api/v1/games/{slug}', { params: { path: { slug } } })),
  });
}

export function reviewsQuery(slug: string) {
  return infiniteQueryOptions({
    queryKey: ['reviews', slug],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/games/{slug}/reviews', {
          params: {
            path: { slug },
            query: { limit: 10, ...(pageParam === null ? {} : { cursor: pageParam }) },
          },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function ownReviewQuery(slug: string) {
  return queryOptions({
    queryKey: ['own-review', slug],
    queryFn: () =>
      orNull(api.GET('/api/v1/games/{slug}/reviews/me', { params: { path: { slug } } })),
  });
}

export function libraryEntryQuery(gameId: string) {
  return queryOptions({
    queryKey: ['library-entry', gameId],
    queryFn: () => orNull(api.GET('/api/v1/me/library/{gameId}', { params: { path: { gameId } } })),
  });
}

export function libraryQuery(status: LibraryStatus) {
  return infiniteQueryOptions({
    queryKey: ['library', status],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/me/library', {
          params: {
            query: {
              status,
              limit: PAGE_SIZE,
              ...(pageParam === null ? {} : { cursor: pageParam }),
            },
          },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function profileQuery(username: string) {
  return queryOptions({
    queryKey: ['profile', username],
    queryFn: () => unwrap(api.GET('/api/v1/users/{username}', { params: { path: { username } } })),
  });
}

// Called as a mutation starts. The account queries carry no account in their keys, so an answer
// that arrives after another account took over the screen would be written into its data: the
// callbacks ask this before writing. It is taken per mutation, not per render, because a pending
// mutation is handed the callbacks of later renders.
function sameAccountCheck(): () => boolean {
  const startedBy = session.accountId();
  return () => session.accountId() === startedBy;
}

// A review changes the game's rating, its review list and the author's profile.
function useInvalidateAfterReview(slug: string) {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['game', slug] }),
      client.invalidateQueries({ queryKey: ['reviews', slug] }),
      client.invalidateQueries({ queryKey: ['games'] }),
      client.invalidateQueries({ queryKey: ['featured'] }),
      client.invalidateQueries({ queryKey: ['profile'] }),
    ]);
  };
}

export function useSaveReview(slug: string) {
  const client = useQueryClient();
  const invalidate = useInvalidateAfterReview(slug);
  return useMutation({
    mutationFn: (review: { rating: number; body: string }) =>
      unwrap(
        api.PUT('/api/v1/games/{slug}/reviews/me', { params: { path: { slug } }, body: review }),
      ),
    onMutate: () => {
      saveIndicator.start();
      return { sameAccount: sameAccountCheck() };
    },
    onSettled: (_saved, error) => {
      saveIndicator.finish(error === null);
    },
    onSuccess: async (saved: Review, _review, { sameAccount }) => {
      if (sameAccount()) {
        client.setQueryData(ownReviewQuery(slug).queryKey, saved);
      }
      await invalidate();
    },
  });
}

export function useDeleteReview(slug: string) {
  const client = useQueryClient();
  const invalidate = useInvalidateAfterReview(slug);
  return useMutation({
    mutationFn: () =>
      expectNoContent(
        api.DELETE('/api/v1/games/{slug}/reviews/me', { params: { path: { slug } } }),
      ),
    onMutate: () => {
      saveIndicator.start();
      return { sameAccount: sameAccountCheck() };
    },
    onSettled: (_result, error) => {
      saveIndicator.finish(error === null);
    },
    onSuccess: async (_result, _variables, { sameAccount }) => {
      if (sameAccount()) {
        client.setQueryData(ownReviewQuery(slug).queryKey, null);
      }
      await invalidate();
    },
  });
}

// Optimistic: while a change is on its way the control shows it (the mutation's `variables`), and
// goes back to the saved status if the API refuses it (docs/DESIGN.md, Behaviour). The cache only
// holds what the API answered: a snapshot taken while an earlier change was still on its way would
// roll back to a status that was never saved.
export function useSetLibraryStatus(gameId: string) {
  const client = useQueryClient();
  const key = libraryEntryQuery(gameId).queryKey;
  return useMutation({
    mutationFn: (status: LibraryStatus | null) =>
      status === null
        ? expectNoContent(
            api.DELETE('/api/v1/me/library/{gameId}', { params: { path: { gameId } } }),
          ).then(() => null)
        : unwrap(
            api.PUT('/api/v1/me/library/{gameId}', {
              params: { path: { gameId } },
              body: { status },
            }),
          ),
    onMutate: async () => {
      const sameAccount = sameAccountCheck(); // before any await
      saveIndicator.start();
      // A read already on its way would overwrite the answer to this change with an older one.
      await client.cancelQueries({ queryKey: key });
      return { sameAccount };
    },
    onSuccess: (saved, _status, { sameAccount }) => {
      if (sameAccount()) {
        client.setQueryData(key, saved);
      }
    },
    onSettled: async (_entry, error) => {
      saveIndicator.finish(error === null);
      // Read again, without holding the control: with two changes in flight the answers can come
      // back in another order than the API applied them.
      void client.invalidateQueries({ queryKey: key });
      await client.invalidateQueries({ queryKey: ['library'] });
    },
  });
}
