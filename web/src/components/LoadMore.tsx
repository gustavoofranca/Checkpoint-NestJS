import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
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
  // Load the next page when the button scrolls into view; the button stays as the fallback. Not
  // while it has the focus: the person is on it, and a page they did not ask for moves nothing.
  automatic?: boolean;
}

const countItems = (list: RefObject<HTMLUListElement | null>) => list.current?.children.length ?? 0;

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
  // The page on its way: where its items start in the list, and whether the person asked for it.
  // None once the load ends.
  const asked = useRef<{ from: number; pressed: boolean } | null>(null);
  const wasLoading = useRef(loading);
  // Counts the times the focus has left the button, to look again at whether it is in view.
  const [departures, setDepartures] = useState(0);

  const load = useCallback(
    (pressed: boolean) => {
      // A press while a page is already on its way asks for that one.
      asked.current = { from: countItems(list), pressed };
      if (!loading) {
        onLoad();
      }
    },
    [list, loading, onLoad],
  );

  // The page the person asked for is in: take them to it, unless they have gone elsewhere. A
  // button that left with it has handed the focus on already (see `leaving`).
  useLayoutEffect(() => {
    const ended = wasLoading.current && !loading;
    wasLoading.current = loading;
    if (asked.current === null) {
      return;
    }
    const { from, pressed } = asked.current;
    const arrived = countItems(list) > from;
    if (!arrived && !ended) {
      return;
    }
    asked.current = null;
    if (pressed && document.activeElement === button.current) {
      focusItem(list.current, from);
    }
  });

  useEffect(() => {
    const element = button.current;
    if (!automatic || !hasMore || loading || element === null) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && document.activeElement !== element) {
          load(false);
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [automatic, hasMore, loading, error, load, departures]);

  // The control with the focus is leaving. It goes to "Try again" after a failure, else to the
  // first new item; with none, to "Load more" if that is back, else to the last item.
  const leaving = (element: HTMLDivElement | null) => () => {
    const from = asked.current?.from ?? -1; // read now: the effect above drops it
    handOnFocus(element, () => {
      if (tryAgain.current !== null) {
        tryAgain.current.focus();
      } else if (!focusItem(list.current, from)) {
        if (button.current !== null) {
          button.current.focus();
        } else {
          focusItem(list.current, countItems(list) - 1);
        }
      }
    });
  };

  const press = () => {
    load(true);
  };

  // Keys: one shared div would drop the focused button before its ref detaches, unseen by `leaving`.

  if (error !== null) {
    return (
      <div key="error" ref={leaving} className="mt-6">
        <ErrorState error={error} onRetry={press} retryRef={tryAgain} retrying={loading} />
      </div>
    );
  }
  if (!hasMore) {
    return null;
  }
  return (
    <div key="more" ref={leaving} className="mt-8 flex justify-center">
      <Button
        ref={button}
        onClick={press}
        onBlur={() => {
          setDepartures((count) => count + 1);
        }}
        aria-disabled={loading}
      >
        {loading ? 'Loading…' : 'Load more'}
      </Button>
    </div>
  );
}
