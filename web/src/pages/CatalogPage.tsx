import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { gamesQuery, genresQuery, type CatalogFilters } from '../api/queries';
import type { GameSort } from '../api/types';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { FeaturedRow } from '../components/FeaturedRow';
import { GameCard, GameCardSkeleton } from '../components/GameCard';
import { LoadMore } from '../components/LoadMore';
import { focusItem, handOnFocus } from '../lib/focus';
import { useDocumentTitle } from '../lib/use-document-title';

const SORTS: readonly { value: GameSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'top_rated', label: 'Top rated' },
  { value: 'title', label: 'Title' },
];

const GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

// The API refuses a search shorter than this (ListGamesQueryDto), so until then there is none.
const MIN_QUERY_LENGTH = 2;

function readFilters(params: URLSearchParams): CatalogFilters {
  const sort = SORTS.find((option) => option.value === params.get('sort'))?.value ?? 'newest';
  const q = (params.get('q') ?? '').trim();
  // Counted as the API counts: in code points, and without the variation selector that follows
  // some emoji (a red heart is two code points and one character).
  const length = Array.from(q.replace(/\uFE0E|\uFE0F/g, '')).length;
  return {
    q: length < MIN_QUERY_LENGTH ? '' : q,
    genre: params.get('genre') ?? '',
    sort,
  };
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  useDocumentTitle(filters.q === '' ? null : `“${filters.q}”`);
  const heading = useRef<HTMLHeadingElement>(null);

  // Filters live in the URL; changing one replaces the history entry instead of adding one.
  const update = (name: 'genre' | 'sort', value: string) => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value === '' || (name === 'sort' && value === 'newest')) {
          next.delete(name);
        } else {
          next.set(name, value);
        }
        return next;
      },
      { replace: true },
    );
  };

  return (
    <>
      {/* On screen while it holds the focus, so that the ring shows. Out of the flow and in the
          page's top padding: nothing under it moves. */}
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-display sr-only rounded-control text-sm font-bold focus:not-sr-only focus:absolute focus:-mt-5 sm:focus:-mt-6"
      >
        Game catalog
      </h1>
      {filters.q === '' && filters.genre === '' && <FeaturedRow />}
      <Filters filters={filters} onChange={update} />
      <Games
        filters={filters}
        heading={heading}
        onClearSearch={() => {
          setParams(new URLSearchParams());
        }}
      />
    </>
  );
}

interface FiltersProps {
  filters: CatalogFilters;
  onChange: (name: 'genre' | 'sort', value: string) => void;
}

function Filters({ filters, onChange }: FiltersProps) {
  const genres = useQuery(genresQuery);
  const chip = (active: boolean) =>
    `h-8 shrink-0 rounded-full border px-3 text-xs font-medium transition-colors duration-150 ease-out ${
      active
        ? 'border-accent bg-accent-tint text-text'
        : 'border-border text-muted hover:border-muted hover:text-text'
    }`;

  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div
        role="group"
        aria-label="Filter by genre"
        className="scrollbar-none -mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"
      >
        <button
          type="button"
          aria-pressed={filters.genre === ''}
          className={chip(filters.genre === '')}
          onClick={() => {
            onChange('genre', '');
          }}
        >
          All genres
        </button>
        {genres.data?.data.map((genre) => (
          <button
            key={genre.slug}
            type="button"
            aria-pressed={filters.genre === genre.slug}
            className={chip(filters.genre === genre.slug)}
            onClick={() => {
              onChange('genre', filters.genre === genre.slug ? '' : genre.slug);
            }}
          >
            {genre.name}
          </button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <label htmlFor="sort" className="text-sm text-muted">
          Sort by
        </label>
        <select
          id="sort"
          value={filters.sort}
          onChange={(event) => {
            onChange('sort', event.target.value);
          }}
          className="h-9 rounded-control border border-control bg-surface px-2 text-sm text-text hover:border-muted"
        >
          {SORTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

// Every state of the list is drawn inside this, so the live region stays on the page while what is
// under it changes: screen readers announce a list that comes up empty.
function Results({ empty, children }: { empty?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <div role="status">{empty}</div>
      {children}
    </>
  );
}

interface GamesProps {
  filters: CatalogFilters;
  // The page's heading, where the focus waits for results that are still on their way.
  heading: RefObject<HTMLHeadingElement | null>;
  onClearSearch: () => void;
}

function Games({ filters, heading, onClearSearch }: GamesProps) {
  const games = useInfiniteQuery(gamesQuery(filters));
  const grid = useRef<HTMLUListElement>(null);
  const tryAgain = useRef<HTMLButtonElement>(null);
  const awaited = useRef(false);

  // The results "Show every game" was waiting for are in. Not if the visitor has moved on.
  useLayoutEffect(() => {
    if (!awaited.current || games.isPending) {
      return;
    }
    awaited.current = false;
    if (document.activeElement !== heading.current) {
      return;
    }
    if (tryAgain.current !== null) {
      tryAgain.current.focus();
    } else {
      focusItem(grid.current, 0);
    }
  });

  // "Show every game" leaves as soon as it works. Its focus goes to the first result, or to the
  // heading until there is one.
  const toResults = () => {
    if (!focusItem(grid.current, 0)) {
      awaited.current = true;
      heading.current?.focus();
    }
  };

  if (games.isPending) {
    return (
      <Results>
        <ul className={GRID} aria-busy>
          {Array.from({ length: 8 }, (_, index) => (
            <GameCardSkeleton key={index} />
          ))}
        </ul>
      </Results>
    );
  }
  // Only a failed first page has nothing to show; a failed refresh or "load more" keeps the pages.
  if (games.isLoadingError) {
    return (
      <Results>
        <ErrorState error={games.error} onRetry={() => void games.refetch()} retryRef={tryAgain} />
      </Results>
    );
  }

  const list = games.data.pages.flatMap((page) => page.data);
  if (list.length === 0) {
    const title =
      filters.q === '' ? 'No games in this genre yet' : `No save data for “${filters.q}”`;
    return (
      <Results
        empty={
          <EmptyState title={title}>
            <Button
              ref={(element) => () => {
                handOnFocus(element, toResults);
              }}
              onClick={onClearSearch}
            >
              Show every game
            </Button>
          </EmptyState>
        }
      />
    );
  }
  return (
    <Results>
      <ul ref={grid} className={GRID}>
        {list.map((game) => (
          <GameCard key={game.id} game={game} />
        ))}
      </ul>
      {/* Waits for any fetch of the list, not only of a next page: a page asked for while the
          cached ones are being refreshed would only join the refresh. Keyed by the list, so a
          press that is still waiting is not carried to another one. */}
      <LoadMore
        key={JSON.stringify(filters)}
        automatic
        list={grid}
        hasMore={games.hasNextPage}
        loading={games.isFetching}
        loadingNext={games.isFetchingNextPage}
        refreshFailed={games.isRefetchError}
        error={games.isFetchNextPageError ? games.error : null}
        onLoad={() => void games.fetchNextPage({ cancelRefetch: false })}
      />
    </Results>
  );
}
