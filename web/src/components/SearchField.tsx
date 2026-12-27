import { Search } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

const DEBOUNCE_MS = 300;

// The search lives in the URL (?q=), so a search can be shared and survives a reload. Typing
// updates it after a pause; from another page it opens the catalog.
export function SearchField() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const current = location.pathname === '/' ? (params.get('q') ?? '') : '';
  const [value, setValue] = useState(current);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusOnSlash = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;
      if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', focusOnSlash);
    return () => {
      window.removeEventListener('keydown', focusOnSlash);
    };
  }, []);
  // When the URL changes from elsewhere (a link, the back button), the field follows it. Adjusting
  // state while rendering, instead of in an effect, avoids a second render with the stale value.
  // A new page counts even when neither address has a search: following it drops a search still
  // waiting to be sent, which would otherwise pull the visitor back to the catalog.
  const [synced, setSynced] = useState({ current, pathname: location.pathname });
  if (synced.current !== current || synced.pathname !== location.pathname) {
    setSynced({ current, pathname: location.pathname });
    // The address can be the field's own search, sent trimmed: copying that back would delete
    // the space the visitor has just typed.
    if (current !== value.trim()) {
      setValue(current);
    }
  }

  // A layout effect, so that leaving the page cancels the timer as the new one is committed. A
  // page change is a view transition (Layout), and React keeps passive cleanups until it has
  // finished animating, which is after the timer has fired.
  useLayoutEffect(() => {
    const query = value.trim();
    if (query === current) {
      return;
    }
    const typedOn = window.location.pathname + window.location.search;
    const timer = setTimeout(() => {
      // The browser's address moves before the new page is committed: the visitor has left.
      if (window.location.pathname + window.location.search !== typedOn) {
        return;
      }
      const next = new URLSearchParams(location.pathname === '/' ? params : undefined);
      if (query === '') {
        next.delete('q');
      } else {
        next.set('q', query);
      }
      const search = next.toString();
      void navigate(search === '' ? '/' : `/?${search}`, {
        replace: location.pathname === '/',
        // The visitor may still be typing. flushSync commits the page at once, with no view
        // transition: while one is being captured, what is typed is lost.
        flushSync: true,
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [value, current, params, location.pathname, navigate]);

  return (
    <form
      role="search"
      className="relative w-full max-w-md"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <label htmlFor="search" className="sr-only">
        Search games
      </label>
      <Search
        size={16}
        strokeWidth={1.5}
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
      />
      <input
        ref={input}
        id="search"
        type="search"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
        placeholder="Search games"
        maxLength={64}
        autoComplete="off"
        aria-keyshortcuts="/"
        className="h-9 w-full rounded-control border border-control bg-surface pr-9 pl-9 text-sm text-text transition-colors duration-150 ease-out placeholder:text-muted hover:border-muted"
      />
      <kbd
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-border bg-raised px-1.5 font-sans text-xs text-muted sm:block"
      >
        /
      </kbd>
    </form>
  );
}
