# Changelog

One entry per phase of [docs/PLAN.md](docs/PLAN.md). The detailed log, with the verification of
each phase, is in [docs/PROGRESS.md](docs/PROGRESS.md).

## Unreleased

- Dependencies with high and critical advisories upgraded in `api/` and `web/`; page transitions
  now use React's `<ViewTransition>`, so back and forward no longer animate
- Fix: a NUL character in request input answers 400, not 500
- Fix: the longest title cursor the API issues is accepted on the next page
- Fix: logout and refresh token reuse detection also revoke a rotation still in flight
- Fix: the database closes only after requests and jobs in flight end
- Fix: a sync that skips games and writes none ends as `FAILED`
- Fix: a clone on Windows gets LF line endings, and the e2e setup starts there
- Docs: rate limits are per route and count successful logins; the registration 409 is recorded
  as an accepted risk
- Fix (web): a tab no longer shows one account while sending another's token, or writes a late
  answer into the next account's data
- Fix (web): two tabs refreshing at once no longer end the session, in browsers with Web Locks,
  and a passing error on refresh no longer signs the user out
- Fix (web): a sign-in that fails halfway ends its session, a failed sign-out is reported with a
  retry, and a sign-up whose login fails says the account exists
- Fix (web): a one-letter search no longer replaces the catalog with an error, a space typed
  before a pause stays, and a pending search no longer pulls the visitor back from another page
- Fix (web): a new page opens at its top, "load more" no longer cancels a refresh of the catalog,
  and a capital letter in a game or profile address reads as not found
- Fix (web): a failed refresh keeps the page and the review draft, a failed library change no
  longer leaves an unsaved status on screen, and the save toast reports a failure among
  overlapping saves
- Fix (web): keyboard focus is kept after publishing, deleting or removing and moves to the first
  invalid field, and a search that finds nothing is announced
- Fix (web): form controls have a 3:1 edge, the sticky header no longer hides the focused element,
  "Sign up" stays out of the header on phones, and the account menu no longer trips the Content
  Security Policy
- The demo accounts get a library with games in every status
- A running sync shows its progress in `GET /admin/sync/runs`
- Fix: the seed no longer writes demo reviews under a real account that holds a demo username
- Fix (web): "Load more", "Show every game" and the sign-in and sign-up buttons keep the keyboard
  focus, and a second press does not send the request again
- Fix (web): "Load more" pressed while the list is refreshing asks for the page once the refresh
  ends
- The seed says when it skips a demo user because another account holds its username or email
- A profile says when it lists only the latest reviews
- Docs: `docs/DEPLOY.md`, a guide to publishing behind an edge proxy, not yet run on a server
- Known: the `/` search shortcut cannot be turned off; it and the other open items are in
  [docs/PROGRESS.md](docs/PROGRESS.md)

## 1.0.0 — 2026-11-03

### P10 — Documentation and release

- README with the quick start, API overview, engineering notes, measured test and load numbers
- Root `SECURITY.md`, this changelog, the MIT license and an index of the ADRs
- One-shot `seed` service in `docker-compose.prod.yml`, so the quick start needs only Docker
- Fix: the `web` service of `docker-compose.prod.yml` started nginx with no server (its tmpfs
  was not writable by nginx); it now serves and has a health check

### P9 — Web UI — 2026-11-03

- React web app (`web/`): catalog with search, genre filter, sort and a Top rated row, game pages
  with reviews, the library status control, sign-in and sign-up, public profiles
- API client typed from the committed OpenAPI document; session held in memory
- Served by unprivileged nginx with a strict Content Security Policy, same origin as the API
- `GET /games/:slug/reviews/me` and `GET /me/library/:gameId`; demo reviews in the seed

### P8 — Hardening and review — 2026-10-14

- Security review of every rule, with the enforcing code and the proving test
- Production Dockerfile (non-root, digest-pinned base) and `docker-compose.prod.yml` with an
  application database role that cannot change the schema
- CI: `npm audit`, secret scan, CodeQL, production image build, Dependabot
- Committed `openapi.json` with a drift check; k6 load test; server and request timeouts

### P7 — Observability — 2026-10-14

- Prometheus metrics behind `METRICS_TOKEN`, optional Sentry reporting with data collection off
- Audit log events for authentication and admin actions; route pattern and user id in request logs

### P6 — Catalog sync — 2026-10-13

- Steam client with a fixed host, timeouts, size cap, retries and payload validation
- Separate worker process on a BullMQ queue, daily schedule, `POST /admin/sync` and its run history
- One running sync at a time, enforced by PostgreSQL

### P5 — Cache and rate limiting — 2026-10-13

- Cache-aside in Redis with versioned keys, invalidated after review writes commit
- Rate limits in Redis, failing closed on credential routes; `TRUST_PROXY_HOPS` for the client IP

### P4 — Reviews, library, profiles — 2026-10-09

- One review per user and game with denormalized ratings recomputed under a row lock
- Personal library with a status per game; public profiles
- Authorization test matrix over every protected route

### P3 — Catalog — 2026-10-09

- `GET /games` with title search, genre filter and three sorts, `GET /games/:slug`, `GET /genres`
- Keyset pagination everywhere; Swagger UI and the OpenAPI document

### P2 — Authentication — 2026-10-09

- Register, login, refresh with rotation and reuse detection, logout, `GET /auth/me`
- Short-lived JWT access tokens; opaque refresh tokens in an `HttpOnly` cookie

### P1 — Database — 2026-10-09

- Prisma schema and initial migration; UUID v7 keys; Argon2id password hashing
- Curated list of 211 Steam games, an offline snapshot and an idempotent seed

### P0 — Bootstrap — 2026-10-07

- NestJS API with strict TypeScript, linting, validated configuration, Problem Details errors,
  structured logs, health checks, Docker Compose for PostgreSQL and Redis, and CI
