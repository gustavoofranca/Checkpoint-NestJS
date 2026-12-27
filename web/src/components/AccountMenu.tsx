import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, LogOut, User } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../api/api-error';
import { session } from '../session/session-store';
import { useSession } from '../session/use-session';
import { buttonClass } from './Button';
import { ErrorState } from './ErrorState';

const ITEM =
  'flex cursor-default items-center gap-2 rounded-control px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-raised';

// The tab has already forgotten the token, but the cookie may have survived: a reload would sign
// this browser back in.
function signOutFailure(error: unknown): ApiError {
  return new ApiError(
    error instanceof ApiError ? error.status : 0,
    'Sign-out failed: this browser may still be signed in.',
    error instanceof ApiError ? error.requestId : undefined,
  );
}

export function AccountMenu() {
  const state = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [failure, setFailure] = useState<ApiError | null>(null);
  // Signing in again answers the warning about the session that did not end.
  if (failure !== null && state.status === 'signed-in') {
    setFailure(null);
  }

  const signOut = () => {
    session.signOut().then(
      () => {
        setFailure(null);
        void navigate('/');
      },
      (error: unknown) => {
        setFailure(signOutFailure(error));
      },
    );
  };

  if (state.status === 'restoring') {
    return <div className="h-9 w-24 rounded-control bg-surface" aria-hidden />;
  }
  if (state.status === 'signed-out') {
    const onAuthPage = location.pathname === '/sign-in' || location.pathname === '/sign-up';
    const from = encodeURIComponent(
      onAuthPage
        ? (new URLSearchParams(location.search).get('from') ?? '/')
        : location.pathname + location.search,
    );
    return (
      <div className="relative flex shrink-0 items-center gap-2">
        <Link to={`/sign-in?from=${from}`} className={buttonClass('ghost')}>
          Sign in
        </Link>
        <Link to={`/sign-up?from=${from}`} className={`${buttonClass('primary')} max-sm:hidden`}>
          Sign up
        </Link>
        {failure !== null && (
          <div className="absolute top-full right-0 mt-3 w-72 shadow-xl shadow-black/30">
            <ErrorState error={failure} onRetry={signOut} />
          </div>
        )}
      </div>
    );
  }

  const { username } = state.account;
  return (
    // Not modal: a modal menu locks the page's scroll with a <style> element it injects, which the
    // CSP refuses (nginx/default.conf.template). A two-item menu does not need the lock.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className={`${buttonClass('ghost')} shrink-0`}>
        <span className="max-w-32 truncate">{username}</span>
        <ChevronDown size={16} strokeWidth={1.5} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-20 min-w-44 rounded-card border border-border bg-surface p-1"
        >
          <DropdownMenu.Item className={ITEM} onSelect={() => void navigate(`/u/${username}`)}>
            <User size={16} strokeWidth={1.5} aria-hidden />
            Your profile
          </DropdownMenu.Item>
          <DropdownMenu.Item className={ITEM} onSelect={signOut}>
            <LogOut size={16} strokeWidth={1.5} aria-hidden />
            Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
