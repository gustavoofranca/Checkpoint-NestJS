import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

// A new page opens at its top. A filter or a search keeps the same path, so the visitor stays
// where they are, and back and forward are left to the browser's own scroll restoration.
// Not react-router's <ScrollRestoration>: it saves positions in sessionStorage (this app stores
// nothing in the browser), and it answers the skip link with the first page's position.
export function useScrollToTop(): void {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const shown = useRef(pathname);
  useLayoutEffect(() => {
    if (shown.current === pathname) {
      return;
    }
    shown.current = pathname;
    if (navigationType !== NavigationType.Pop) {
      window.scrollTo(0, 0);
    }
  }, [pathname, navigationType]);
}
