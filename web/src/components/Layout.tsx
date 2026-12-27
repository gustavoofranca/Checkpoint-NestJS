import { ViewTransition } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { useScrollToTop } from '../lib/use-scroll-to-top';
import { SaveToast } from '../save-indicator/SaveToast';
import { AccountMenu } from './AccountMenu';
import { Wordmark } from './LogoMark';
import { SearchField } from './SearchField';

export function Layout() {
  const { pathname } = useLocation();
  useScrollToTop();
  return (
    <div className="min-h-screen overflow-x-clip">
      <a
        href="#main"
        className="sr-only rounded-control bg-accent px-3 py-2 text-sm font-medium text-bg focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30"
      >
        Skip to content
      </a>
      {/* Named so that a page transition keeps it above the pages (styles.css). Not a rule for
          every header: a name used twice on a page cancels the transition. */}
      <header className="sticky top-0 z-10 border-b border-border bg-bg/95 backdrop-blur [view-transition-name:site-header]">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
          <Link to="/" aria-label="Checkpoint, home" className="shrink-0 rounded-control">
            <Wordmark />
          </Link>
          <div className="flex min-w-0 flex-1 justify-center">
            <SearchField />
          </div>
          <AccountMenu />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8">
        {/* Cross-fade between pages. Keyed by path, so a filter change, which stays on the page,
            does not fade. */}
        <ViewTransition key={pathname} default="page" update="none">
          <Outlet />
        </ViewTransition>
      </main>
      <SaveToast />
    </div>
  );
}
