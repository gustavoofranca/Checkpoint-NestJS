import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { focusItem, handOnFocus } from '../lib/focus';
import { Button } from './Button';
import { ErrorState } from './ErrorState';

interface LoadMoreProps {
  // The list the pages are added to.
  list: RefObject<HTMLUListElement | null>;
  hasMore: boolean;
  // Any fetch of the list, a refresh included: the button waits for it.
  loading: boolean;
  // Why the last attempt at a next page failed: "Try again" then takes the button's place.
  error: Error | null;
  // Must join a fetch already on its way instead of starting another (`cancelRefetch: false`):
  // that is what keeps two activations before a re-render from asking twice.
  onLoad: () => void;
  // Load the next page when the button scrolls into view; the button stays as the fallback.
  automatic?: boolean;
}

export function LoadMore({
  list,
  hasMore,
  loading,
  error,
  onLoad,
  automatic = false,
}: LoadMoreProps) {
  const button = useRef<HTMLButtonElement>(null);
  const tryAgain = useRef<HTMLButtonElement>(null);
  // Where the next page starts in the list. Until one is asked for, at no item.
  const firstNew = useRef(-1);

  const load = useCallback(() => {
    if (loading) {
      return;
    }
    firstNew.current = list.current?.children.length ?? -1;
    onLoad();
  }, [list, loading, onLoad]);

  useEffect(() => {
    const element = button.current;
    if (!automatic || !hasMore || loading || element === null) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          load();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [automatic, hasMore, loading, error, load]);

  // The control with the focus is leaving, however the load was started: the focus goes to "Try
  // again" after a failure, and otherwise to the first item of the new page.
  const leaving = (element: HTMLDivElement | null) =>
    handOnFocus(element, () => {
      if (tryAgain.current !== null) {
        tryAgain.current.focus();
      } else {
        focusItem(list.current, firstNew.current);
      }
    });

  if (error !== null) {
    return (
      <div key="error" ref={leaving} className="mt-6">
        <ErrorState error={error} onRetry={load} retryRef={tryAgain} retrying={loading} />
      </div>
    );
  }
  if (!hasMore) {
    return null;
  }
  return (
    <div key="more" ref={leaving} className="mt-8 flex justify-center">
      <Button ref={button} onClick={load} aria-disabled={loading}>
        {loading ? 'Loading…' : 'Load more'}
      </Button>
    </div>
  );
}
