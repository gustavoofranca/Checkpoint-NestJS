import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { libraryEntryQuery, useSetLibraryStatus } from '../api/queries';
import { LIBRARY_STATUSES, type GameDetail } from '../api/types';
import { ErrorState } from './ErrorState';
import { STATUS } from './library-status';

export function LibraryStatusControl({ game }: { game: GameDetail }) {
  const entry = useQuery(libraryEntryQuery(game.id));
  const setStatus = useSetLibraryStatus(game.id);
  const heading = useRef<HTMLHeadingElement>(null);

  if (entry.isLoadingError) {
    return <ErrorState error={entry.error} onRetry={() => void entry.refetch()} />;
  }
  // A change still on its way shows at once; otherwise what the API last answered.
  const current = setStatus.isPending ? setStatus.variables : (entry.data?.status ?? null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h2 ref={heading} id="library-status" tabIndex={-1} className="text-sm font-medium">
          In your library
        </h2>
        {current !== null && (
          <button
            type="button"
            className="text-xs text-muted hover:text-text"
            onClick={() => {
              // This button goes away with the status: leave the keyboard next to where it was.
              heading.current?.focus();
              setStatus.mutate(null);
            }}
          >
            Remove
          </button>
        )}
      </div>
      <div role="group" aria-labelledby="library-status" className="grid grid-cols-2 gap-2">
        {LIBRARY_STATUSES.map((status) => {
          const { label, icon: Icon, pressed } = STATUS[status];
          const active = current === status;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={active}
              disabled={entry.isPending}
              onClick={() => {
                if (!active) {
                  setStatus.mutate(status);
                }
              }}
              className={`flex h-10 items-center gap-2 rounded-control border px-3 text-sm font-medium transition-colors duration-150 ease-out active:scale-[0.98] disabled:opacity-50 ${
                active ? pressed : 'border-border text-muted hover:border-muted hover:text-text'
              }`}
            >
              <Icon
                size={16}
                strokeWidth={1.5}
                aria-hidden
                className={active ? 'animate-pop' : undefined}
              />
              {label}
            </button>
          );
        })}
      </div>
      {setStatus.isError && (
        <p role="alert" className="text-xs text-danger">
          {setStatus.error.message} The previous status was kept.
        </p>
      )}
    </div>
  );
}
