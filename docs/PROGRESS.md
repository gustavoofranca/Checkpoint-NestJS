# Progress log

Updated by the agent at the end of every phase. Newest entry first.

## Template

### P<n> — <phase name> — <date>
- Status: done | partial
- Built:
- Decisions not dictated by the spec:
- Dependencies added (name@version):
- Verification (command → result):
- Known limitations / open questions:

---

### Demo libraries, sync progress and keyboard focus — 2026-12-27
- Status: done; the open items are listed below
- Built:
  - The seed gives both demo users a library of 10 games each, with every status; a re-run keeps
    a status changed in the app
  - A running sync writes its counts after each game, so `GET /admin/sync/runs` shows it moving
  - Fix: demo reviews were written under a real account that held a demo username
  - Web: "Load more", "Show every game" and the sign-in and sign-up buttons keep the keyboard
    focus; a second activation sends nothing
  - Web: a profile says when it lists only the latest reviews
  - Web: "Load more" pressed while the list is refreshing asks for the page once the refresh ends
  - The seed says when it skips a demo user
  - `docs/DEPLOY.md`: publishing behind an edge proxy, with backup, restore, update and the
    removal of a review
  - This closes two open items of the entry below: focus lost after "Show every game" and on
    buttons that wait, and "Load more" during a refresh
- Decisions not dictated by the spec:
  - A demo account is one whose email and username both match. The seed skips a demo user it
    cannot match, for reviews and library alike, instead of aborting
  - Only a `RUNNING` run takes progress counts, and a progress write that fails is logged without
    ending the sync
  - A button that waits takes `aria-disabled` instead of `disabled`, so it stays focusable
  - A press during a refresh is sent when the refresh ends, once; not if the refresh failed, found
    no further page, or the catalog changed to another list meanwhile
  - A page of results the person asked for moves the focus to its first item, even when "Load
    more" stays; scrolling loads nothing while the button has the focus
  - The catalog's screen-reader-only heading is on screen while it has the focus
- Dependencies added (name@version): none
- Verification (command → result):
  - `api/`: `npm test` (144 tests), `typecheck`, `lint`, `build`,
    `prettier --check --end-of-line auto .` → pass
  - `web/`: the same five → pass, 145 tests
  - `test/seed.e2e-spec.ts` and `test/sync-runs.e2e-spec.ts` against PostgreSQL 17, without Redis
    (a temporary config set a placeholder `REDIS_URL`) → 16 of 16
  - The code changes have tests that failed before them, except the heading on screen, which was
    seen failing and then passing in the browser
  - Seed CLI on a throwaway PostgreSQL 17 database → "created 2 demo users, 16 demo reviews and
    20 demo library entries."; again → 0, 0 and 0. With `demo_ana` taken by another account → 1,
    8 and 10, and the line about the skipped demo user
  - `docs/DEPLOY.md`, database work only, on a local PostgreSQL 17: the removal SQL (rolled
    back), the backup, the trial restore and the real restore → as described. After the final
    review: the removal SQL with the review's own game (1 row) and another game's slug (0 rows), the
    restore command with the database present and absent, and the restore block with a stubbed `dc`
    whose `pg_restore` fails → `up` not run
  - Chrome, a build of the web app against a fake API, at 360 and 1280 px, for part of the flows:
    sign-in and sign-up, "Load more" in the catalog, "Show every game", the latest-reviews note,
    and "Load more" on reviews and in the library (these two before its last change); all before
    the change for a press during a refresh
- Known limitations / open questions:
  - Not run: the e2e tests that need Redis (the ones that run a sync among them), Docker and CI
  - `docs/DEPLOY.md` has not been followed on a server: Compose, PostgreSQL 18, Caddy, the nginx
    restart and the edge network are untried
  - A demo review or library entry removed in the app comes back on the next seed
  - Web: not run against the real API; no Firefox, Safari, touch device or screen reader
  - Web: "Load more" pressed during a refresh that then fails asks for no page and has to be
    pressed again
  - Web: "Try again" after a failed first load still drops the focus on the body

---

### Fixes after 1.0.0 — 2026-12-26 to 2026-12-27
- Status: done; the open items are listed below
- Built:
  - Dependency upgrades for the high and critical advisories in `api/` and `web/`
  - 400 instead of 500 for a NUL character in request input; the longest title cursor accepted
  - Logout and reuse detection revoke a rotation in flight (advisory lock per token family,
    `docs/adr/0004`)
  - The database closes after requests and jobs in flight end; the worker drains its job first
  - A sync that skips games and writes none is recorded as `FAILED`
  - `.gitattributes` (LF everywhere) with a repository rule; the e2e global setup runs on Windows
  - Docs corrected: rate limits are per IP or email and per route and count successful logins;
    the 409 on registration is an accepted risk (`docs/SECURITY-REVIEW.md`)
  - Web, session: the token and the account change together, so a tab never shows one account
    while sending another's token, and a late answer is not written into the next account's data;
    login, refresh and logout run one at a time across tabs (Web Locks, `docs/adr/0004`); only a
    401 or 403 from a refresh ends the session; a sign-in that fails after the login ends the
    session it opened; a sign-up whose login fails says the account exists; a failed sign-out is
    reported, with a retry
  - Web, search and navigation: a one-letter search no longer shows an error; the field keeps a
    space typed before a pause; a pending search no longer pulls the visitor back from another
    page; a letter typed while a search opens the catalog is kept; a new page opens at its top;
    automatic "load more" no longer cancels a refresh of the list; a capital letter in a game or
    profile address reads as not found; the header stays above a page transition; opening a game
    in a new tab no longer makes the wrong card morph later
  - Web, library and forms: a failed background refresh keeps the page and the draft; the library
    control shows only what the API answered or the change on its way, and its error does not
    follow into the next account; the save toast reports a failure among overlapping saves;
    keyboard focus is kept after publishing, deleting or removing; a refused submit focuses the
    first field at fault; a search that finds nothing is announced
  - Web, layout: form controls have an edge at 3:1 (`--color-control`, `docs/DESIGN.md`); the
    sticky header no longer hides what takes the focus; "Sign up" stays out of the header on
    phones; the account menu no longer injects a style the CSP blocks
- Decisions not dictated by the spec:
  - react-router 8.5 deprecates its `viewTransition` prop, so transitions use React's
    `<ViewTransition>`; back and forward navigations no longer animate
  - A search is sent with `flushSync`, so the catalog it opens does not animate: what was typed
    while a view transition captured the old page was lost
  - New pages scroll to the top through a hook, not `<ScrollRestoration>`, which saves positions
    in `sessionStorage` and answers the skip link with the first page's position
  - A refresh that returns another account switches the tab to that account
  - The account menu is not modal, so the page can scroll while it is open
- Dependencies added (name@version): none. Upgraded: @nestjs/swagger@12.2.0,
  react-router@8.5.5, vite@8.4.6 (web). Overrides: `prisma > mysql2` 3.27.0,
  `@prisma/config > effect` 3.22.6, `bullmq > semver` 7.8.6
- Verification (command → result):
  - `npm test`, `typecheck`, `lint`, `build`, `prettier --check --end-of-line auto .` → pass in
    both packages; 142 unit tests in `api/` (run on 2026-12-26; no file in `api/` changed since),
    106 in `web/` (2026-12-27)
  - `test/refresh-token-race.e2e-spec.ts` against PostgreSQL 17, without Redis → 2 of 2
  - Fresh clone with `core.autocrlf=true` → no file with CRLF
  - `npm audit --omit=dev` → no high or critical; `api/` keeps 4 moderate, `web/` none
  - Web: each fix has a test that failed before it, except the header above a transition, which
    jsdom cannot show
  - Chrome, a build of the web app against a fake API, for part of the fixes: a pending search is
    dropped when a game or the home page is opened; focus after publishing and deleting a review
    and after an empty submit; focus under the sticky header; "Sign up" at 360 px; no violation
    from the account menu under the CSP of `nginx/default.conf.template`
- Known limitations / open questions:
  - No Redis and no Docker on this machine: the e2e tests that need Redis (every one that boots
    the app, among others) did not run, and no image was built
  - A manual sync still waiting in the queue when the worker starts is marked interrupted and
    then skipped
  - If closing a run fails, it stays `RUNNING` and blocks new syncs until the worker restarts
  - `docker-compose.prod.yml` sets no `stop_grace_period` for the worker: a deploy during a sync
    (a full one takes about 7 minutes) kills it after Docker's default 10 s
  - The curated list schema accepts an empty list, and such a run ends `SUCCEEDED` with 0 games
  - No test covers the id tie-breaker of the review, library and sync run lists
  - Web: not run against the real API or the nginx container; no Firefox, Safari, touch device,
    screen reader, axe or Lighthouse. Not seen in a browser at all: the header above a transition
    and the letter typed while a search opens the catalog
  - Web: `/` focuses the search and cannot be turned off or remapped (WCAG 2.1.4, level A).
    `docs/DESIGN.md` asks for the shortcut, so this is the owner's decision
  - Web: without Web Locks, two tabs refreshing at once still end the session, and a refresh in
    flight can bring a signed-out tab back until its next refresh
  - Web: login, refresh and logout have no timeout of their own, so one that hangs holds up the
    others in every tab
  - Web: once a refresh fails near the end of an access token, each new request tries again at
    once, whatever `Retry-After` says, which can use up the refresh limit
  - Web: a session that could not be restored on page load is retried by the 30-second timer, not
    by the next request
  - Web: if `/auth/me` and the logout that follows it both fail, the sign-in form reports an error
    while the cookie stays, and a reload is signed in
  - Web: the "Sign-out failed" alert cannot be dismissed, and its retry shows no progress
  - Web: sign-in, sign-up and sign-out navigate when the API answers, and can move a visitor who
    has already left the page
  - Web: a search typed on a game page opens the catalog and drops a half-written review; a key
    typed in the search field while another page is opening is dropped
  - Web: a change of account in a tab drops a half-written review without saying why
  - Web: a background refresh that fails says nothing, even a 404 for a game or profile that is
    gone
  - Web: two library changes in flight can leave the older answer on screen if the read that
    follows fails
  - Web: "Load more" on reviews and in the library, pressed while the list is refreshing, cancels
    the refresh
  - Web: changing the sort with the catalog scrolled can jump up while the new list loads
  - Web: an address typed by hand with a `q` over 64 characters or a malformed `genre` shows an
    error box
  - Web: pressing Enter in the field at fault of a sign-in or sign-up form does not announce its
    error
  - Web: focus can still be lost after "Show every game", and on "Load more", "Sign in" and
    "Create account", which are disabled while they wait
  - Web: the empty segments of the display-only rating bar are at about 1.1:1; the bar is hidden
    from screen readers and the number is written next to it
  - Web: one test in `LibraryStatusControl.test.tsx` waits a fixed 10 ms

---

### P10 — Documentation and release — 2026-11-03
- Status: done, except the `v1.0.0` tag, which the author creates
- Built:
  - `README.md` following `docs/DOCUMENTATION.md`, written from the code: quick start, API
    overview with two `curl` examples, engineering notes linking into the code, test and load
    numbers measured on this commit, security summary, ADR list, limitations
  - `LICENSE` (MIT), root `SECURITY.md` (GitHub private vulnerability reporting, now enabled),
    `CHANGELOG.md` (one entry per phase), `docs/adr/README.md` (index of the 11 ADRs)
  - `docker-compose.prod.yml`: one-shot `seed` service under the `seed` profile, run from the
    runtime image as the application role, so the quick start needs only Docker
  - Fix found by the quick start: the `web` service never served. Its tmpfs on
    `/etc/nginx/conf.d` took root ownership from the image directory, nginx (uid 101) could not
    render its template and started with no server. Mounted for uid 101 now, and the service has
    a health check, so `up --wait` fails when nginx serves nothing
- Decisions not dictated by the spec:
  - Architecture diagram in plain text, not Mermaid (author's choice); `DOCUMENTATION.md`
    updated
  - Quick start on the production compose: the same hardened stack a deployment runs, with
    three local settings (`CORS_ORIGINS`, `TRUST_PROXY_HOPS=1`, `ENABLE_DOCS=true`)
  - Swagger UI linked on the API's port (3000): through the web container it gets nginx's CSP
    too, whose `style-src 'self'` blocks Swagger's inline styles. Loosening the app's CSP for
    the docs was not worth it
  - Coverage as a number in the README, not a badge: a static badge goes stale, a live one
    needs an external service
  - `SEED_DEMO_PASSWORD` defaults to empty in the compose file, because Compose interpolates
    services of inactive profiles too; the seed itself refuses an empty password
  - No VPS deployment guide (author's choice): it could not be verified on a real server
- Dependencies added (name@version): none. Tool run once from its image, pinned by digest:
  lycheeverse/lychee:0.24.2
- Verification (command → result):
  - Fresh clone of the branch from GitHub into an empty directory, commands of the README run
    as written with no Node on the path: `up -d --build --wait` → every service healthy in
    1 min 40 s (build included); `--profile seed run --rm seed` → "Seeded 211 games and 12
    genres; created 2 demo users and 16 demo reviews."; again → "created 0 demo users and 0
    demo reviews"
  - `http://localhost:8080/` → 200; `http://localhost:3000/api/v1/docs` → 200;
    `/api/v1/health/ready` → 200
  - README `curl` examples: top rated → 3 games and a `nextCursor`; login then `PUT` review
    of `portal-2` → 200 with the review; `promote-admin.js` → "demo_ana is now ADMIN", then
    `/admin/sync/runs` → 200 for her and 403 for demo_bruno
  - Through nginx: login sets the refresh cookie (`HttpOnly; Secure; SameSite=Strict;
    Path=/api/v1/auth`); refresh with the web origin → 200, without `Origin` → 403
  - Negative control of the health check: the old tmpfs line → `up --wait` exits 1 with
    "container checkpoint-prod-web-1 is unhealthy"; the fixed one → exit 0
  - `npm run test:cov` (api) → 396 of 396; statements 98.08%, lines 98.05%, branches 86.28%;
    web `npm test` → 15 of 15
  - `load/run.sh` (i5-1240P): uncached p95 31.65 ms (258 requests), cached p95 2 ms (6001
    requests at 200/s), 0 errors
  - lychee over every Markdown file, fragments included, `localhost` excluded → 73 OK,
    0 errors, 3 excluded; negative control with a missing anchor → "Cannot find fragment"
- Known limitations / open questions:
  - The web UI was not opened in a browser in this phase (the browser tools were disconnected);
    the HTTP checks above and the P9 browser checks cover it
  - No CI job runs the quick start; the production compose is still checked by hand
  - The `v1.0.0` tag and GitHub Release are left to the author

---

### P9 — Web UI — 2026-11-03
- Status: done
- Built:
  - `web/`: Vite 8, React 19, TypeScript 6 strict, Tailwind 4, TanStack Query 5, React Router 8.
    Catalog (Top rated row, genre chips, sort, debounced search in the URL, infinite scroll with a
    Load more fallback), game page, sign in and sign up, profile with library tabs, 404 and a
    route error page with retry
  - API client typed from `api/openapi.json` (`openapi-typescript` + `openapi-fetch`); CI checks
    the generated types against the document
  - Session in memory: the access token in a variable, restored on load and renewed a minute
    before expiry through the refresh cookie, one refresh shared by concurrent callers; data that
    belongs to an account is dropped from the query cache when the account changes. Lint forbids
    `localStorage`, `sessionStorage` and `dangerouslySetInnerHTML`
  - Identity (`docs/DESIGN.md`, Identity): provisional mark, volt accent, Archivo display type,
    status colours and icons, five-segment rating bar, autosave toast, game header lit by its own
    art, view transitions from card to game page, dot-grid texture
  - `web/Dockerfile`: build, then unprivileged nginx (uid 101) serving the app and forwarding
    `/api`; strict CSP and security headers; `web` service in `docker-compose.prod.yml`
  - API: `GET /games/:slug/reviews/me` and `GET /me/library/:gameId` (own data only, 404 when
    absent; added to SPEC and the authorization matrix); `limit` typed as an integer in OpenAPI
  - Seed: 16 idempotent demo reviews; the rating recompute moved to `rating-aggregate.ts`
  - Screenshots for the README in `docs/screenshots/`
- Decisions not dictated by the spec:
  - One origin: the Vite proxy (development) and nginx (production) forward `/api`, so the refresh
    cookie (`Path=/api/v1/auth`, `SameSite=Strict`) works without CORS and the CSP needs only
    `connect-src 'self'`
  - The two "own" read routes, because the game page needs the caller's review and status
    without paging through every review or the whole library
  - Visual identity chosen by Gustavo from `checkpoint-kit/PLANO-IDENTIDADE-VISUAL.md`: mark A,
    volt `#c8f031`, Archivo, Top rated row; no library composition bar (no API change)
  - Native `select` for sorting; Radix only for the account menu and the profile tabs
  - `openapi-typescript` declares a TypeScript 5 peer; an `overrides` entry lets it use the
    project's TypeScript 6, and its output is checked in CI
  - `eslint-plugin-jsx-a11y` left out (no ESLint 10 support); accessibility proved by Lighthouse
    and by tests that query by role
- Dependencies added (name@version): web: react@19.3.0, react-dom@19.3.0, react-router@8.4.0,
  @tanstack/react-query@5.104.2, openapi-fetch@0.17.0, lucide-react@1.57.0,
  @radix-ui/react-dropdown-menu@2.2.1, @radix-ui/react-tabs@1.2.1,
  @fontsource-variable/inter@5.3.0, @fontsource-variable/archivo@5.3.0; dev: vite@8.3.4,
  @vitejs/plugin-react@6.1.2, typescript@6.0.3, tailwindcss@4.3.3, @tailwindcss/vite@4.3.3,
  openapi-typescript@7.13.0, eslint@10.12.0, @eslint/js@10.0.1, typescript-eslint@8.71.2,
  eslint-plugin-react-hooks@7.1.1, eslint-config-prettier@10.1.8, globals@17.13.0,
  prettier@3.9.10, vitest@5.0.4, jsdom@30.1.2, @testing-library/react@16.3.3,
  @testing-library/dom@10.4.2, @testing-library/user-event@14.6.8, @types/react@19.3.0,
  @types/react-dom@19.3.0, @types/node@24.19.1
- Verification (command → result):
  - A new visitor, in Chrome against the production image: browses and searches, signs up and
    returns to the game page signed in, sets a library status, rates by keyboard, publishes
    (autosave toast "Progress saved"), finds the review on the profile; a reload keeps the session
    with nothing in `localStorage` or `sessionStorage`
  - Lighthouse accessibility: 100 on the catalog, 100 on the game page (signed in, with the
    review form); best practices 100
  - 360 px: no horizontal scroll on the catalog, game, profile, sign-in and 404 pages; the header
    shows the mark alone below 640 px
  - Keyboard: skip link, visible focus ring, rating radio group with arrow keys, `/` focuses the
    search
  - `curl -D -` on the web container: the CSP and security headers are sent; the build has no
    inline script or style and no source maps
  - web: lint, format, typecheck, 15 of 15 tests, build pass; `npm audit --omit=dev` → 0
  - api: `npm run test:cov` → 396 of 396; lines 98.1%, branches 86.3%
- Known limitations / open questions:
  - Lighthouse ran in snapshot mode: navigation mode failed with NO_FCP because the automated
    browser window was not in the foreground
  - Chrome 156 counted the off-screen cards of the Top rated row in the page's scroll width
    although the row is a scroll container; `contain: paint` on the row prevents it. Found only
    once the row had content, after the first 360 px check
  - The view transition from card to game page works only in browsers with View Transitions;
    elsewhere the page changes at once
  - The 401 logged by the browser when an anonymous visitor's session restore finds no cookie is
    expected and stays in the console

---

### P8 — Hardening and review — 2026-10-14
- Status: done, except "CI fully green": the branch is not pushed yet
- Built:
  - `docs/SECURITY-REVIEW.md`: every rule of `docs/SECURITY.md` and `docs/AI-PITFALLS.md` with the
    file that enforces it and the test or check that proves it
  - `api/Dockerfile`: multi-stage, base image pinned by digest; `runtime` target runs as `node`
    with production dependencies only and no source maps (670 MB); `migrate` target for
    `prisma migrate deploy`. `api/.dockerignore`
  - `docker-compose.prod.yml`: PostgreSQL and Redis without published ports, read-only
    containers with all capabilities dropped, a one-shot `migrate` service, the API on
    127.0.0.1 only. `deploy/postgres/10-app-role.sh` creates the role the API and worker use,
    which cannot change the schema
  - CI: `npm audit --omit=dev --audit-level=high`, gitleaks over the full history, a production
    image job (non-root, no development packages, no source maps, no sources or `.env`), CodeQL
    (`codeql.yml`) and Dependabot (`dependabot.yml`)
  - `api/openapi.json` committed, written by `npm run openapi:export` (Nest preview mode, no
    connections); `openapi.e2e-spec.ts` fails while it differs from the served document
  - `load/catalog.js` (k6) and `load/run.sh`
  - Fixes from the review: server header and request timeouts (10 s, 30 s); unhandled
    unique-constraint errors answer 409 instead of 500; Prisma's import extension pinned to
    `.js` (the Docker build produced a client that could not load)
  - New checks: the authorization matrix against the OpenAPI document; `.env.example` against
    the variables read by the code and the compose files; exact npm versions; Actions pinned
    to SHAs (`test/repository-rules.spec.ts`)
  - Constants exported but used only in their own module made private
- Decisions not dictated by the spec:
  - k6 run from its Docker image instead of autocannon from npm: no new dependency
  - The uncached load scenario requests every URL exactly once right after the cache version is
    bumped; the cached one then replays them at 200 requests a second. Random `X-Forwarded-For`
    with `TRUST_PROXY_HOPS=1` keeps the per-IP limit from throttling a single-machine test
  - The runtime image installs with `--omit=dev --omit=optional`: `prisma` and `typescript` are
    optional peers of production packages and survive a plain `--omit=dev`; the optional
    packages left out (msgpackr-extract, pg-cloudflare, oxc-parser bindings) are not used here
  - Migrations run as the database owner from a separate image; the API and worker connect as
    `APP_DB_USER`
  - The OpenAPI drift check is an e2e test rather than a separate CI step, so it also runs locally
- Dependencies added (name@version): none. Tools pinned by digest outside npm: grafana/k6:2.3.0,
  ghcr.io/gitleaks/gitleaks:v8.30.1; GitHub Action github/codeql-action v4.38.3
- Verification (command → result):
  - `npm run test:cov` → 381 of 381; lines 98.2%, branches 86.3%; lint, format, typecheck,
    build pass; `db:drift` → no difference; `npm audit --omit=dev --audit-level=high` → 0
  - `docker build api` → runtime image as uid 1000, no prisma, typescript, vitest, eslint or
    Nest CLI, no `.map` files, no `src` or `.env`
  - Production stack with throwaway credentials (`docker compose -f docker-compose.prod.yml up`)
    → migrations applied, API and worker healthy, `/health/ready` 200, Swagger 404, no host
    port for PostgreSQL or Redis; seed, login (cookie `HttpOnly; Secure; SameSite=Strict`),
    catalog and `/metrics` (401 without the token) work; as the app role `CREATE`, `DROP`,
    `ALTER` and `TRUNCATE` are refused. Stack and volumes removed afterwards
  - `load/run.sh` on the seed dataset (211 games; i5-1240P, 16 threads): uncached p95 39.2 ms
    (bar 200 ms, 258 requests), cached p95 3.5 ms (bar 50 ms, 6001 requests at 200/s), 0 errors
  - gitleaks over the history → 63 commits, no leaks
  - Banned patterns: `grep -rnE "@ts-ignore|@ts-expect-error|eslint-disable|TODO|FIXME|console\.log|as any"
    api/src api/test` → nothing outside the generated client; `any` as a type is a lint error
  - actionlint on the workflows → no findings
- Known limitations / open questions:
  - CI, CodeQL and Dependabot have not run: P5 to P8 are committed locally and not pushed
  - The production compose checks (ports, app role privileges) were run by hand, not by a test
  - The app role can write `_prisma_migrations` (default privileges cover every table)
  - Web-only rules (CSP, nothing secret in the bundle or `localStorage`) wait for P9

---

### P7 — Observability — 2026-10-14
- Status: done
- Built:
  - `GET /api/v1/metrics` (`src/modules/metrics`): HTTP duration histogram by method, route
    pattern and status; cache hit and miss counters; finished sync runs by outcome, sync in
    progress, last run duration and last success time, read from `sync_runs` at scrape time;
    sync queue depth by state; `checkpoint_metrics_source_up` for PostgreSQL and Redis; default
    process metrics. Protected by `METRICS_TOKEN` (`MetricsTokenGuard`); 404 when it is unset
  - Sentry (`src/common/error-reporting/sentry.ts`), only when `SENTRY_DSN` is set: 5xx responses
    tagged with the request id and user id, and failed sync jobs; every data collection category
    off and a `beforeSend` scrubber
  - Audit events (`src/common/logging/audit-log.ts`): register, login success and failure,
    refresh token reuse, logout, admin starting a sync; ids only, request id from the
    request-bound logger
  - Request log line: route pattern and user id added
  - Fix: unexpected errors were logged as "non-Error value thrown" without message or stack,
    because pino-http wraps custom serializers; the serializers now run unwrapped
  - Optional `METRICS_TOKEN` and `SENTRY_DSN` in the environment schema and `.env.example`
  - Tests: `logging.e2e-spec.ts`, `metrics.e2e-spec.ts`, `error-reporting.e2e-spec.ts` (real
    Sentry SDK with a recording transport), a failing sync job through the queue
  - `docs/adr/0011` (metrics, error reporting and audit)
- Decisions not dictated by the spec:
  - Sync metrics come from the database at scrape time: the worker serves no HTTP and the table
    already holds every run
  - `/metrics` accepts only `METRICS_TOKEN`, compared in constant time; user tokens, admin
    included, are refused
  - A source that cannot answer during a scrape is reported by
    `checkpoint_metrics_source_up{source}` = 0 and its series are skipped; the scrape still
    succeeds
  - Sentry's defaults send bodies, cookies, headers, query strings and stack frame variables;
    all are switched off, with a scrubber as a second layer. No tracing
  - 5xx responses are reported, including expected ones such as a 503 from an unavailable
    queue; 4xx are not
  - Audit events are log lines, not a table; a failed login carries the user id only when the
    email matched an account
  - `@prometheus-io/client` instead of `prom-client`: the latter was deprecated in favour of the
    former, which is the same library under the Prometheus organisation
- Dependencies added (name@version): @prometheus-io/client@0.16.1, @sentry/node@11.7.0
- Verification (command → result):
  - `/metrics` → 401 without a token, with a wrong one and with a user access token; 200 Prometheus
    text with `METRICS_TOKEN`; 404 without `METRICS_TOKEN`: `test/metrics.e2e-spec.ts`
  - Forced 500 → the log line carries the request id of the response, the error message and
    stack; the response carries the same id and nothing internal: `test/logging.e2e-spec.ts`
  - A whole session (register, login, `/auth/me`, refresh, logout) → no password, access token,
    refresh cookie or email in the logs: `test/logging.e2e-spec.ts`
  - Every test runs with `SENTRY_DSN` unset; `initSentry` without a DSN leaves the SDK
    uninitialized
  - Sentry event for a 500 → tagged with the request id; no body, query string, cookie or custom
    header value reaches the transport. With both protections removed the same test fails
    (negative control)
  - PostgreSQL and Redis unreachable → `/metrics` answers within 3 s with both sources at 0
  - `npm run test:cov` → 373 of 373; lines 98.2%, branches 86.3%; lint, format, typecheck, build
    pass; `db:drift` → no difference; `npm audit --omit=dev --audit-level=high` → 0
- Known limitations / open questions:
  - Without labels, a gauge always reports a value: `checkpoint_sync_running` reads 0 while its
    source is down, and `checkpoint_sync_last_success_timestamp_seconds` is 0 before the first
    success. `checkpoint_metrics_source_up` tells the cases apart
  - Unknown paths are labelled with Nest's catch-all route (`/api/v1*path`)
  - The worker exposes no metrics of its own; its runs are visible through the table
  - Prometheus and Sentry themselves are not part of the Compose stack

---

### P6 — Catalog sync — 2026-10-13
- Status: done
- Built:
  - `src/modules/sync/steam/steam-client.ts`: fixed host, 10 s timeout, 2 MB cap enforced while
    reading, redirects never followed, retries after 5, 15 and 45 s on 429, 403, 5xx and network
    errors; payloads validated and normalized by the P1 normalizer
  - `SyncRunner`: one app at a time, 2 s apart; bad games are counted in `gamesFailed` and skipped;
    Steam unavailable after the last retry ends the run `FAILED`; the catalog cache is invalidated
    when any game was written
  - `SyncRunsService`: `SyncRun` lifecycle; at most one `RUNNING` row, enforced by the database
    (new `running_lock` column, unique, tied to the status by a CHECK; migration
    `20261013164708_one_running_sync`); runs left `RUNNING` by a stopped worker are marked `FAILED`
    when a worker starts
  - BullMQ queue `catalog-sync`; `SyncProcessor` and the daily job scheduler (04:00 UTC) run only
    in the worker process (`src/worker.ts`, `WorkerModule`, `npm run worker`)
  - `POST /admin/sync` (202 with the run id; 409 while a run is active; 503 if the queue cannot
    take the job within 2 s) and `GET /admin/sync/runs` (cursor pagination), ADMIN only
  - `catalog-writer.ts`: genre upsert, slug choice and game write shared by the seed and the sync;
    curated list loading moved to `src/modules/sync/data-files.ts`
  - Docker Compose `worker` service under the `worker` profile
  - Tests: a local fake Steam HTTP server (`test/support/fake-steam.ts`) for the client, sync,
    admin and worker suites; the admin routes added to the authorization matrix
  - `docs/adr/0009` (appdetails over a curated list), `docs/adr/0010` (separate worker process)
- Decisions not dictated by the spec:
  - Requests 2 s apart, one app per request: Steam publishes no limit, and appdetails answers 400
    to several ids at once (`docs/adr/0009`)
  - The catalog follows the curated list of 211 games, never Steam's full app list
  - One attempt per job instead of job-level retries with backoff: the client already retries
    each request, and a whole-run retry would repeat about 7 minutes of requests
    (`docs/adr/0010`, which records the departure from `docs/ARCHITECTURE.md`)
  - A job carries its run id, and the worker skips a job whose run is no longer `RUNNING`, so a
    run closed because it could not be queued is never reopened
  - Enqueueing gives up after 2 s: BullMQ waits for its Redis connection before any command, so
    without the timeout `POST /admin/sync` would hang while Redis is down
  - A scheduled job that finds a run in progress is skipped with a warning, not queued for later
  - An existing game keeps its slug and rating on refresh; a new game whose slug is taken gets
    `-<appId>` appended
- Dependencies added (name@version): bullmq@6.3.14, @nestjs/bullmq@12.0.0
- Verification (command → result):
  - Normal run, malformed games counted and skipped, 429 then success, full outage → `FAILED`
    with the games written before it kept: `test/sync.e2e-spec.ts`
  - HTML stripped from descriptions; an image from an unlisted host rejected: normalizer and
    sync tests
  - `POST /admin/sync` → 401 without a token, 403 for a USER, 409 while a run is active, 202 for
    an ADMIN; Redis unreachable → 503 within 3 s and the run closed: `test/admin-sync.e2e-spec.ts`
  - A manual run end to end through the queue and the worker; one daily schedule however many
    times the worker starts; the unmodified `WorkerModule` consumes the queue: admin-sync and
    `test/worker.e2e-spec.ts`
  - Real run against Steam, first 10 curated ids (10, 70, 220, 400, 440, 550, 570, 620, 730,
    1250) → `SUCCEEDED`, 10 processed, 0 failed, 20.8 s
  - `docker compose --profile worker up worker` → logs "Daily catalog sync scheduled"
  - `npm run test:cov` → 343 of 343; lines 98.1%, branches 85.2%; lint, format, typecheck, build
    pass; `db:drift` → no difference; `npm audit` → 0
- Known limitations / open questions:
  - Steam's rate limit is unpublished; 2 s apart is a margin over community reports, not a
    guarantee
  - Prices are US list prices in USD
  - The worker is a single process; `failInterrupted` assumes no other worker is running
  - Sync metrics (run duration, games per run) are left to P7

---

### P5 — Cache and rate limiting — 2026-10-13
- Status: done
- Built:
  - `src/redis/cache.service.ts`: cache-aside with versioned keys (`games:v<n>:…`), hit and miss
    counters; applied to `GET /games` (5 min), `/games/:slug` (10 min) and `/genres` (5 min)
  - Review writes invalidate the catalog after their transaction commits
  - Redis client: no offline queue and a 500 ms command timeout, so an unavailable Redis fails
    fast; startup waits up to 2 s for the first connection but does not require it
  - `src/rate-limit`: Redis storage (one Lua script per request), `AppThrottlerGuard` (standard
    `Retry-After`), `@AuthRateLimit()`; limiters `default`, `auth-ip`, `auth-account`
  - `TRUST_PROXY_HOPS` setting for the client IP
  - Tests: `cache.e2e-spec.ts`, `rate-limit.e2e-spec.ts`; tests use Redis database 1, emptied
    before every e2e test
  - `docs/adr/0007` (versioned cache keys), `docs/adr/0008` (rate limiting)
- Decisions not dictated by the spec:
  - Limits: 300 requests a minute per IP everywhere; 30 credential requests per 15 minutes per IP
    on login, register and refresh; 5 per 15 minutes per email on login and register; blocks last
    15 minutes (`docs/adr/0008`)
  - When Redis is down the credential limiters fail closed (503) and the global one fails open
  - Every login attempt counts, not only failed ones: counting failures would need the limiter
    after the Argon2 check, which an attacker could make the server run without limit
  - Own throttler storage instead of `@nest-lab/throttler-storage-redis`: about forty lines, no
    extra package, and the failure mode can differ per limiter
  - List cache keys hash the normalized query; searches that differ only in case share an entry
  - Invalidation is per namespace: one review makes every cached catalog page miss once
  - `X-RateLimit-*` headers are off; only `Retry-After` is sent, on 429
- Dependencies added (name@version): @nestjs/throttler@6.7.1
- Verification (command → result):
  - Second identical `GET /games` → served from the cache: 0 SQL statements, hit counter +1
  - After a review write, `GET /games/:slug` and the `top_rated` list show the new rating; with
    the invalidation call removed the same test fails (negative control)
  - Redis unreachable → `/games`, `/games/:slug`, `/genres` answer 200 in under a second each
  - 6th login for one email within the window → 429 Problem Details, `Retry-After` in seconds
    (1–900); case and spacing variants of the email count together; another email is unaffected
  - 31st credential request from one IP → 429; a spoofed `X-Forwarded-For` does not reset the IP
    count; with `TRUST_PROXY_HOPS=1` the account limit holds across client IPs and IPs count
    separately
  - 301st request a minute to any route → 429
  - Redis unreachable → login 503, catalog 200
  - Storage: counts, blocks past the limit, does not count while blocked, releases after expiry
  - `npm run test:cov` → 287 of 287; lines 97.8%, branches 85.8%; lint, format, typecheck, build
    pass; `db:drift` → no difference; `npm audit --omit=dev` → 0
- Known limitations / open questions:
  - Five failed logins lock an account's login for 15 minutes, which someone else can trigger on
    purpose (`docs/adr/0008`)
  - Cache metrics are counters in memory, exported in P7
  - On 2026-10-13 the development PostgreSQL and Redis volumes turned out to have been recreated
    outside this work; the development database was migrated and seeded again

---

### P4 — Reviews, library, profiles — 2026-10-09
- Status: done
- Built:
  - `src/modules/reviews`: `GET /games/:slug/reviews` (newest first, author username, cursor),
    `PUT` and `DELETE /games/:slug/reviews/me`; each write locks the game row and recomputes
    `rating_average` and `rating_count` in the same transaction
  - `src/modules/library`: `GET /me/library` (status filter, most recently changed first, cursor),
    `PUT` and `DELETE /me/library/:gameId`
  - `GET /users/:username` in `src/modules/users`: username, join date, review count and the 5
    latest reviews, from an explicit select (no email, role or id)
  - Migration with the `(user_id, updated_at, game_id)` index on library entries and
    `(user_id, created_at)` on reviews
  - Tests: `authorization.e2e-spec.ts` (every protected route × no, malformed and expired token),
    `reviews.e2e-spec.ts`, `library.e2e-spec.ts`, `profiles.e2e-spec.ts`
  - `docs/adr/0006` (denormalized ratings); authorization matrix in `api/test/README.md` complete
- Decisions not dictated by the spec:
  - Review writes take `SELECT … FOR UPDATE` on the game row, then recompute the aggregate from
    all reviews (not deltas). The 20-concurrent-reviews test fails 5 times out of 5 without the
    lock and passes with it (`docs/adr/0006`)
  - `PUT /reviews/me` answers 200 for both create and replace, with the review
  - Review list is newest first by `(created_at, id)`; replacing a review keeps its creation date
  - Library list is most recently changed first by `(updated_at, game_id)`
  - Deleting a review the caller does not have, or a game not in the library, answers 404
  - Unknown game on `PUT /me/library/:gameId` is detected from the foreign key (P2003), not by a
    read beforehand
  - A review body is trimmed before validation (10–2000 characters)
  - Profiles show the 5 latest reviews; the spec does not give a number
  - Timestamps used in cursors have millisecond precision because Prisma fills them, the same as
    a JavaScript `Date`; checked on stored rows
- Dependencies added: none
- Verification (command → result):
  - Creates, updates and deletes by three users on two games → stored rating columns equal a fresh
    `round(avg(rating), 2)` and `count(*)` after every step; the game detail shows the new rating
  - Two concurrent PUTs by one user → one review; 20 concurrent reviewers on one game → count 20,
    average 3.00, equal to the fresh aggregate
  - User A's `DELETE …/reviews/me` and `DELETE /me/library/:gameId` leave user B's rows in place;
    A's `PUT`s create A's own rows and leave B's unchanged; A's library lists none of B's entries
  - Every protected route → 401 without a token, with a malformed one and with an expired one
  - Mass assignment: `userId` in a review or library body → 400
  - Profile response parsed with a strict schema (any extra field fails) and contains no email
  - `npm run test:cov` → 266 of 266; lines 98.0%, branches 85.5%; `db:drift` → no difference;
    lint, format, typecheck, build pass
- Known limitations / open questions:
  - Review writes are not rate limited and do not invalidate the catalog cache yet (P5)
  - Branch coverage is close to the 85% floor; the DTO files count decorator-metadata branches
    that tests cannot reach

---

### P3 — Catalog — 2026-10-09
- Status: done
- Built:
  - `src/modules/games`: `GET /games` (title search, genre filter, `newest` / `top_rated` /
    `title` sorts), `GET /games/:slug` (genres, price, rating summary), `GET /genres` (with game
    counts); response DTOs built from explicit selects
  - `src/common/pagination`: cursor encode and decode with schema validation, `toPage`,
    `PaginationQueryDto` (limit 1–50, default 20)
  - `src/common/openapi`: Swagger UI at `/api/v1/docs` and `/api/v1/docs/openapi.json`, off in
    production unless `ENABLE_DOCS=true`; Problem Details documented as
    `application/problem+json`. Every route so far (auth, catalog, health) has a summary, tag,
    request and response DTOs and its error statuses.
  - Migrations: `title_sort` column with its index (backfills existing rows), then the `"C"`
    collation on it
  - `docs/adr/0005` (cursor pagination), `docs/query-plans/catalog.md` (EXPLAIN of each query)
  - Tests: `test/games.e2e-spec.ts` (30), pagination and text unit tests; a query-counting
    Prisma client for the bounded-queries test
- Decisions not dictated by the spec:
  - Default sort `newest`. Games without a release date come first under `newest`: that order
    is a backward scan of the existing index, and announced games at the top of "newest" suit a
    catalog (`docs/adr/0005`)
  - Title sort uses an application-computed key with byte collation, because the database locale
    made the order depend on the image (Alpine sorted "ARK" before "Age")
  - Cursor conditions carry a redundant bound on the sort key so PostgreSQL starts the index scan
    at the cursor; without it a deep page would scan from the start (seen while designing, proven
    by the plans)
  - Cursors are base64url JSON, unsigned, and carry the sort; one from another sort is a 400
  - `GET /genres` returns `{ data }` without a cursor, capped at 100: Steam's genre taxonomy is a
    few dozen entries. This is the one list without pagination.
  - Unknown query parameters (an `offset`, for instance) are rejected with 400 by the global
    whitelist
  - Response shape: `rating: { average, count }`, `price: { amountCents, currency } | null`,
    `releaseDate` as `YYYY-MM-DD`
  - OpenAPI annotations were added to the P2 auth and P0 health routes too, so the document
    is complete; response interfaces became DTO classes for it
- Dependencies added (name@version): @nestjs/swagger@12.0.2
- Verification (command → result):
  - Paging through the whole seed with `limit=7` → every game once and in the order computed
    independently in the test, for each sort and for one genre
  - Invalid cursor, cursor of another sort, `limit=0`, `limit=51`, one-character `q`, unknown
    sort, `offset` → 400 Problem Details
  - `q` with `%`, `_` or a quote matches literally and does not error
  - `GET /games` with `limit=5` and `limit=50` → 3 SQL statements each (games, genre links,
    genres)
  - EXPLAIN of the exact SQL Prisma sends → index scans for every sort, with `Index Cond` on the
    key after a cursor; the search uses the trigram index once sequential scans are not cheaper
    (`docs/query-plans/catalog.md`)
  - `/api/v1/docs/openapi.json` → 200 in test, 404 in production, 200 in production with
    `ENABLE_DOCS=true`; Swagger UI uses no inline script, so helmet's CSP stays strict
  - `npm run test:cov` → 215 of 215; lines 97.9%, branches 87.5%; `db:drift` → no difference;
    lint, format, typecheck, build pass; `npm audit --omit=dev` → 0
- Known limitations / open questions:
  - Existing databases got `title_sort = lower(title)` from the migration; `npm run db:seed`
    writes the exact key (accents and trademark signs removed)
  - Search is a substring filter, not a ranked search; results follow the chosen sort
  - Catalog reads are not cached yet (P5)
  - The committed `openapi.json` and its CI drift check come in P8

---

### P2 — Authentication — 2026-10-09
- Status: done
- Built:
  - `src/modules/auth`: `POST /auth/register`, `/login`, `/refresh`, `/logout`, `GET /auth/me`;
    `AccessTokenService` (JWT), `RefreshTokenService` (rotation, reuse detection), refresh cookie
    helpers, `JwtAuthGuard` and `RolesGuard` registered globally, `TrustedOriginGuard`
  - `src/common/auth`: `@Public()`, `@Roles()`, `@CurrentUser()`, `AuthenticatedUser`
  - `src/modules/users`: `UsersService` (create, credentials lookup, own account), response
    shape built from an explicit field list
  - `cookie-parser` in the pipeline; health endpoints marked `@Public()`
  - Tests: `test/auth.e2e-spec.ts` (38 tests), test-only protected routes, a suite-wide guard
    that fails any e2e test whose responses carry a password hash, token hash or Argon2 string
  - `api/test/README.md` with the test layout and the authorization matrix;
    `docs/adr/0004` (token design)
- Decisions not dictated by the spec:
  - Register answers 409 with one message for a taken email or username ("This email or
    username cannot be used."). Without an email flow, registration cannot fully hide that an
    email exists; the shared message and hashing before the insert keep the signal minimal.
    Rate limiting (P5) is the remaining control.
  - Login on an unknown email verifies the password against a hash computed at startup, so both
    failures cost one Argon2 run (asserted with a spy on the real `PasswordHasher`)
  - Refresh rotation claims the token with a conditional update; a token that cannot be claimed
    because it is revoked counts as reuse. Two concurrent refreshes with one token therefore end
    the session (`docs/adr/0004`)
  - `refresh` and `logout` require an allow-listed `Origin` header (403 otherwise); logout is
    idempotent (204 without a session)
  - Claims are validated after signature checks (`sub` must be a UUID, `role` a known role);
    the role in the token applies until the next refresh
  - `@Roles()` is only for restricting; routes open to every signed-in user carry no decorator
  - Emails are trimmed and lowercased by the DTO; usernames must already be lowercase (400
    otherwise) rather than silently changed
  - JWT issuer `checkpoint-api`, audience `checkpoint`
- Dependencies added (name@version): @nestjs/jwt@12.0.2 (uses jsonwebtoken 9.0.3),
  cookie-parser@1.4.7; dev: @types/cookie-parser@1.4.10
- Verification (command → result):
  - `npm run test:cov` → 174 of 174 tests; lines 97.3%, branches 87.4%
  - Full flow register → login → me → refresh → logout → refresh rejected: passes
  - Reusing a rotated refresh token → 401, and no unrevoked token remains in the family
  - Two concurrent refreshes with one token → statuses [200, 401], family revoked
  - Expired, malformed, other-secret, `alg: none`, HS512, wrong issuer, wrong audience, unknown
    role and missing-subject tokens → 401 with Problem Details
  - `role: "ADMIN"` in the register body → 400, no user created
  - Unknown email and wrong password → same status and body apart from the request id
  - Refresh cookie: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/v1/auth`, 30 days
  - `npm run lint`, `format:check`, `typecheck`, `build` pass; `npm audit --omit=dev` → 0
- Known limitations / open questions:
  - No rate limit on login, register and refresh yet (P5)
  - Authentication events (login failure, reuse detected, logout) are not audit-logged yet,
    except a warning on reuse (P7)
  - A refresh token can only be revoked by family; there is no "sign out everywhere" endpoint,
    which the spec does not ask for
  - Re-throwing a non-unique database error on register is not reachable through the API (the
    DTO enforces the same rules as the CHECK constraints) and stays uncovered

---

### P1 — Database — 2026-10-09
- Status: done
- Built:
  - `prisma/schema.prisma`: the whole data model of `SPEC.md` (8 models, 4 enums), snake_case
    tables and columns, `timestamptz`, `numeric(3,2)`, `char(3)`, one index per filter and sort
  - `prisma/migrations/…_init`: generated migration plus commented raw SQL for `pg_trgm` and 17
    CHECK constraints (email lowercase, username format, slug format, token hash format, list
    columns not null, price and currency pairing, rating ranges, review body length, sync counts)
  - `prisma/data/steam-app-ids.json` (211 curated games, with names for review) and
    `steam-snapshot.json`, built from Steam's appdetails on 2026-10-09: 211 of 211 accepted
  - `src/modules/sync`: zod schema for appdetails, normalization (HTML stripped, lengths capped,
    image hosts allow-listed, list price), release date parser; reused by the P6 sync
  - `src/prisma/seed-database.ts` and `npm run db:seed`: idempotent seed of games, genres and two
    demo users; keeps slugs and ratings on re-runs
  - `src/modules/users`: `PasswordHasher` (native Argon2id) and `promoteToAdmin`, with
    `npm run admin:promote -- <email>`
  - `src/cli`: compiled entry points for the seed, the promotion and the snapshot builder
  - Test database: tests derive `<name>_test` from `DATABASE_URL`; a global setup creates and
    migrates it. This removes the P0 limitation of e2e tests using the development database.
  - CI: migrations on the empty database, drift check, built CLIs run (seed twice, promote)
  - `docs/adr/0002` (UUID v7) and `docs/adr/0003` (native Argon2id)
- Decisions not dictated by the spec:
  - UUID v7 from Prisma's `@default(uuid(7))`, not Node or PostgreSQL 18 (`docs/adr/0002`)
  - Argon2id from `node:crypto` (Node 24.7+), PHC strings, OWASP minimum m=19 MiB t=2 p=1,
    checked against RFC 9106's test vector (`docs/adr/0003`); `engines` raised to `>=24.7`
  - CLI entry points live in `src/cli` and are compiled, instead of `prisma/seed.ts` run through
    a TypeScript runner: `admin:promote` must run in the production image, which only has `dist`,
    and no runner dependency is needed
  - The CLIs read only `DATABASE_URL` (plus `SEED_DEMO_PASSWORD` for the seed), not the API's
    whole environment; same validation and error format through `parseEnvironment`
  - Demo users `demo_ana` and `demo_bruno` on the reserved `.test` domain; their password comes
    from `SEED_DEMO_PASSWORD`, so none is committed. Existing users are never overwritten.
  - Extra index `(title, id)` for the `title` sort; SPEC lists indexes only for the other two
  - `RefreshToken.replacedById` is a unique self-relation with `ON DELETE SET NULL`
  - Slugs: legal marks dropped, NFKD, ASCII words with hyphens, capped at 100; on a collision
    the lowest app id keeps the plain slug, others get `-<appId>`; slugs never change on re-seed
  - Price is Steam's list price (`initial`), not the discounted one, so a snapshot taken during a
    sale does not freeze the sale price
  - Drift check compares a freshly migrated database with the schema
    (`--from-config-datasource`), which needs no shadow database; proven to flag a schema change
  - `prisma.config.ts` became `prisma.config.mts` so `import.meta` is valid; it loads the root
    `.env` because the Prisma 7 CLI no longer does
  - Logs: errors are serialized to type, message, code and stack only. Prisma attaches
    PostgreSQL's "Failing row contains (...)" detail, password hashes included, to an enumerable
    `meta` field, and pino's default serializer copied it into the log (found while writing the
    constraint tests; fixed in `src/common/logging/serialize-error.ts`, with a test)
- Dependencies added: none
- Verification (command → result):
  - `prisma migrate deploy` against a database that did not exist → created and migrated
  - `npm run db:drift` → `No difference detected.`, exit 0; with a field added to a copy of the
    schema → exit 2
  - `npm run test:cov` → 136 of 136 tests; lines 96.8%, branches 88.1%
  - Constraint tests: duplicate email, rating 0/6/-1, duplicate review and 14 other cases are
    rejected by PostgreSQL, each asserted by constraint name
  - Seed twice on the test database → 211 games, 12 genres, 2 then 0 demo users; identical row
    counts asserted in `test/seed.e2e-spec.ts`
  - `admin:promote` → promotes `Ana@Checkpoint.test` case-insensitively; unknown email, bad
    argument and missing `SEED_DEMO_PASSWORD` each exit 1 with one line
  - `npm run lint`, `format:check`, `typecheck`, `build` pass; `npm audit --omit=dev` → 0
- Known limitations / open questions:
  - The development database is migrated but not seeded: the seed needs `SEED_DEMO_PASSWORD`
    in `.env`
  - Seven paid games in the snapshot have no US price (no longer sold there); stored as no price
  - The snapshot builder calls Steam and is not covered by tests; its parsing is. P6 adds the
    tested client with backoff and the ADR on Steam's limits.
  - A future sync that adds a game whose slug equals an existing one needs the same collision
    rule against the database, not only within the snapshot (P6)

---

### P0 — Bootstrap — 2026-10-07
- Status: done
- Built:
  - Repository: `.gitignore`, `.nvmrc` (Node 24), `.editorconfig`, `.env.example`,
    `docker-compose.yml` (PostgreSQL 18.6 and Redis 8.10.2 with password, health checks, named
    volumes, ports on 127.0.0.1 only), `.github/workflows/ci.yml`
  - `api` tooling: strict TypeScript, ESLint strict type-checked with bans on `console.*`,
    `$queryRawUnsafe` and `$executeRawUnsafe`, Prettier, Vitest with `unit` and `e2e` projects
    and 85% line and branch thresholds
  - `src/config`: zod environment schema, `AppConfig`, `ConfigModule`
  - `src/common`: `configureApp` (request id, helmet, CORS allow-list, 100 kb JSON body limit,
    `api/v1` prefix, validation pipe, Problem Details filter, shutdown hooks), pino logger
    parameters with redaction
  - `src/prisma`, `src/redis`: minimal clients for the readiness check
  - `src/modules/health`: `GET /health/live`, `GET /health/ready`
- Decisions not dictated by the spec:
  - TypeScript 6.0.3, not the `latest` 7.0.2: `typescript-eslint` 8.71.1 supports `<6.1.0` and
    `@nestjs/cli` 12.0.8 pins `~6.0.2`
  - Prisma 7.10.0: the `prisma` package's `latest` tag pointed at 8.0.0-rc.20, a release
    candidate
  - No SWC in tests: Vitest 5 transforms with Oxc, which emits decorator metadata
    (`docs/adr/0001`)
  - Own `ConfigModule` instead of `@nestjs/config`: `main.ts` parses the environment once
    before Nest starts and exits with code 1 and one line per invalid variable; tests build an
    `AppConfig` without touching `process.env`. One dependency fewer.
  - `PrismaModule` and `RedisModule` start in P0 in minimal form, because `/health/ready` checks
    both. P1 and P5 extend them.
  - `PrismaService` connects on first query instead of on module init (deviation from
    `CONVENTIONS.md`), so the process starts with the database down and readiness reports 503
  - Readiness probes time out after 1 s, so a hanging dependency cannot stall the probe
  - Request id generated by the server in the first middleware, never taken from the client;
    returned in `X-Request-Id` and in Problem Details as `requestId`
  - Problem Details use `type: "about:blank"`. `HttpException` and `http-errors` 4xx errors
    (body parser) are expected and keep their message; anything else becomes a logged, generic 500
  - One `.env` at the repository root, read by Compose, by the `dev` and `start` scripts through
    Node's `--env-file`, and by Vitest for e2e without overriding variables already set
  - PostgreSQL on host port 5433, since 5432 is often taken by another local PostgreSQL
  - Generated Prisma client in `api/src/generated`: git-ignored, rebuilt by `postinstall`,
    excluded from lint, format and coverage
  - CI generates throwaway service passwords per run and masks them
  - npm `overrides`, scoped to the Prisma CLI: `mysql2` 3.24.5 (was 3.15.3) and `deepmerge-ts`
    8.0.2 (was 7.1.5). The CLI pulled versions with high advisories (GHSA-3f6p-5ww8-9rcr,
    GHSA-rgwj-5xj2-c3m3, GHSA-ggr8-5vv4-36mx), and npm counts the CLI as production because
    `@prisma/client` declares it as an optional peer, so `npm audit --omit=dev` failed.
    `deepmerge-ts` 8 changed Map merging and some type names; Prisma only calls `deepmerge` on
    its plain config object, so neither applies. Remove both overrides once Prisma ships fixed
    versions; check on every Prisma upgrade.
- Dependencies added (name@version):
  - Runtime: @nestjs/common@12.1.2, @nestjs/core@12.1.2, @nestjs/platform-express@12.1.2,
    @prisma/adapter-pg@7.10.0, @prisma/client@7.10.0, class-transformer@0.5.1,
    class-validator@0.15.1, helmet@8.3.0, ioredis@6.0.0, nestjs-pino@5.3.1, pino@10.4.0,
    pino-http@11.0.0, reflect-metadata@0.2.2, rxjs@7.8.2, zod@4.6.5
  - Development: @eslint/js@10.0.1, @nestjs/cli@12.0.8, @nestjs/testing@12.1.2,
    @types/express@5.0.6, @types/node@24.19.1, @types/supertest@7.2.1,
    @vitest/coverage-v8@5.0.3, eslint@10.12.0, eslint-config-prettier@10.1.8,
    pino-pretty@13.2.0, prettier@3.9.9, prisma@7.10.0, supertest@7.3.1, typescript@6.0.3,
    typescript-eslint@8.71.1, vitest@5.0.3
- Verification (command → result):
  - `npm run lint`, `format:check`, `typecheck`, `test`, `build` → all pass
  - `npm ci` from a clean tree without `DATABASE_URL` → Prisma client generated, all checks pass
  - `node dist/main.js` without `JWT_SECRET` → `JWT_SECRET: is required`, exit 1; with a short
    one → `JWT_SECRET: must be at least 32 bytes`, exit 1; empty environment → one line per
    missing variable, exit 1. No stack trace, rejected value not echoed.
  - `test/di-toolchain.spec.ts` passes, and fails with `emitDecoratorMetadata` forced off
  - `docker compose up --detach --wait postgres redis` → both healthy, bound to 127.0.0.1;
    PostgreSQL 18 data in `/var/lib/postgresql/18/docker`, inside the named volume
  - `npm run dev`, then `curl /api/v1/health/ready` → 200
    `{"status":"ok","checks":{"database":"up","redis":"up"}}`
  - Request with `Authorization` and `Cookie` headers under `npm run dev` → both logged as
    `[REDACTED]`, values absent from the log, log request id equal to `X-Request-Id`
  - `npm run test:cov` with live services → 46 of 46 tests pass; lines 100%, branches 90.38%
  - `docker compose config --quiet` without `.env` → refuses, naming the missing variable
  - `npm audit --omit=dev --audit-level=high` and `npm audit` → 0 vulnerabilities after the
    overrides; `prisma generate` and `prisma validate` load `prisma.config.ts` and succeed
- Known limitations / open questions:
  - The Prisma CLI is `devOptional`, so it will probably end up in a production image built with
    `npm ci --omit=dev`. To handle with the Dockerfile in P8.
  - Oxc emits a `typeof X === "undefined"` branch for each constructor parameter's metadata;
    these show as uncovered branches in constructors.
  - The pino-http middleware is registered by Nest after the `app.use` middleware, so a request
    rejected by the body parser gets a request id and Problem Details but no request log line
    (confirmed with a 413 under `npm run dev`). To fix in P7, which requires one log line per
    request.
  - e2e tests use the database from `.env`. P1 needs a separate test database before tests write
    data.
  - npm 11 blocks dependency install scripts (`prisma` preinstall, `@prisma/engines`
    postinstall). `prisma generate` works without them; migrations are verified in P1.
  - CI has not run yet: it needs the branch pushed to GitHub.
  - Intermediate P0 commits do not build on their own; the branch as a whole does.
