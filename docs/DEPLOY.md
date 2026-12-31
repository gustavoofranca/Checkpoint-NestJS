# Publishing behind an edge proxy

For a server where a Caddy instance already owns ports 80 and 443. The domain below,
`checkpoint.example.com`, is a placeholder and must point to the server.

**This guide has not been run.** It was written from the compose file, the nginx template and the
code, on a machine without Docker. Only the database work was tried: the SQL under "Removing a
review" (ending in `ROLLBACK`) and the `pg_dump`, `createdb`, `pg_restore` and `dropdb` commands,
with a local PostgreSQL 17 and a seeded test database, not through `dc` or inside the container
(PostgreSQL 18). Check each step.

## Configuration

The server needs git, `openssl` and Docker Engine 28 or later with Compose v2 (older engines let
hosts on the same network segment reach ports published on `127.0.0.1`). In a clone of the
repository, create `.env.production` (ignored by git):

```sh
cp .env.example .env.production
chmod 600 .env.production
for name in POSTGRES_PASSWORD APP_DB_PASSWORD REDIS_PASSWORD JWT_SECRET SEED_DEMO_PASSWORD; do
  sed -i "s/^$name=.*/$name=$(openssl rand -hex 32)/" .env.production
done
```

Edit `.env.production` so these lines read:

```ini
POSTGRES_USER=checkpoint_owner
POSTGRES_DB=checkpoint
APP_DB_USER=checkpoint_app
CORS_ORIGINS=https://checkpoint.example.com
TRUST_PROXY_HOPS=2
ENABLE_DOCS=false
METRICS_TOKEN=
```

The first four values are examples; keep the last three as written. `TRUST_PROXY_HOPS=2` counts
Caddy and the nginx of the `web` service, so that rate limiting sees the visitor's address. That
trusts the path: whoever reaches `web` or port 3000 directly (containers on Caddy's network, local
processes) can forge the client IP, and a CDN in front of Caddy would make the hop count wrong.

`CORS_ORIGINS` is the public origin, without a trailing slash. The database users and passwords are
applied only when the PostgreSQL volume is first created. If ports 3000 or 8080 are taken on the
server, set `API_PORT` or `WEB_PORT`.

## Connecting Caddy

Define this shortcut in the shell; the commands below use it:

```sh
dc() { docker compose --env-file .env.production -f docker-compose.prod.yml "$@"; }
```

The function lasts only for this shell session. Define it again, from the clone and with the same
`-f` files, before any later backup or update.

**Caddy on the host:** the upstream is `127.0.0.1:8080` (or your `WEB_PORT`).

**Caddy in a container:** its `127.0.0.1` is not the server's (unless it uses host networking; then
follow the host case). Join `web`, and only `web`, to the network Caddy is on, which must already
exist (`docker network ls`). Create `docker-compose.edge.yml`, with the real network name:

```yaml
services:
  web:
    networks: [default, edge]
networks:
  edge:
    external: true
    name: your_edge_network
```

Then define `dc` with both files, and use it for every later command:

```sh
dc() { docker compose --env-file .env.production -f docker-compose.prod.yml -f docker-compose.edge.yml "$@"; }
```

The upstream is `web:8080`. Nothing else on that network should be called `web` or `api`: Docker
does not guarantee which container a shared name reaches (untested across two networks).

## Start, then publish

```sh
dc up -d --build --wait
dc --profile seed run --rm seed
```

Run the seed before adding the Caddy block: once registration is reachable, a visitor could take a
demo account's e-mail or username first. Then add the site to the Caddyfile and reload Caddy:

```caddyfile
checkpoint.example.com {
	encode zstd gzip
	header >Strict-Transport-Security "max-age=31536000; includeSubDomains"
	reverse_proxy 127.0.0.1:8080
}
```

With Caddy in a container, use `reverse_proxy web:8080`. The API already sends this HSTS value; `>`
replaces it instead of adding a second copy, and static files get it too.

Check it with `curl -fsS https://checkpoint.example.com/api/v1/health/ready`, then sign in as
`ana@checkpoint.test` or `bruno@checkpoint.test` with the `SEED_DEMO_PASSWORD` in
`.env.production`. The refresh cookie is `Secure`, so sessions need HTTPS.

## Rules for a public demo

- Keep `SEED_DEMO_PASSWORD` private. Running the seed again does not change the password of demo
  accounts that already exist. It does rewrite catalog fields (title, price, genres, `synced_at`)
  from the snapshot bundled with the code, until the next sync.
- Registration is open, and there is no setting to close it.
- The app has no moderation: nobody, admins included, can remove another user's review through it.
  It takes database work: [Removing a review](#removing-a-review).
- Keep `ENABLE_DOCS=false` (no Swagger UI) and `METRICS_TOKEN` empty (`/api/v1/metrics` answers
  404).
- Admins only gain the catalog sync endpoints. Promote no account unless you need them.

## Removing a review

A plain `DELETE` would leave the game's `rating_average` and `rating_count` wrong: only application
code updates them. Open `psql`:

```sh
dc exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Find the review's id with the first query, then run the transaction:

```sql
SELECT id, body FROM reviews WHERE game_id = (SELECT id FROM games WHERE slug = 'game-slug');

BEGIN;
SELECT id FROM games WHERE slug = 'game-slug' FOR UPDATE;
DELETE FROM reviews WHERE id = 'review-id'
  AND game_id = (SELECT id FROM games WHERE slug = 'game-slug');
UPDATE games SET
  rating_count = (SELECT count(*) FROM reviews WHERE game_id = games.id),
  rating_average = (SELECT coalesce(round(avg(rating), 2), 0) FROM reviews WHERE game_id = games.id)
WHERE slug = 'game-slug';
COMMIT;
```

Review lists are not cached; cached catalog pages show the new rating within 10 minutes.

## Backup and restore

A dump holds e-mail addresses and password hashes. Keep it outside the clone, with a copy off the
server.

```sh
mkdir -p ~/backups && chmod 700 ~/backups
dc exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > ~/backups/checkpoint-$(date +%F-%H%M%S).dump
```

Before relying on a dump, restore it into a scratch database (`FILE.dump` is its name):

```sh
dc exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" restore_check'
dc exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d restore_check --exit-on-error' < ~/backups/FILE.dump
dc exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" restore_check'
```

A real restore **replaces the current database**, so back that up first:

```sh
dc stop api worker &&
dc exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d postgres --clean --if-exists --create --exit-on-error' < ~/backups/FILE.dump &&
dc up -d --wait &&
dc restart web
```

If the restore fails, leave the API stopped and restore the backup taken just before.

## Update

Back up first. Images are built on the server, and the `migrate` service applies pending
migrations before the API starts.

```sh
git pull --ff-only
dc up -d --build --wait
dc restart web
curl -fsS --retry 5 --retry-delay 2 https://checkpoint.example.com/api/v1/health/ready
```

nginx looks up `api` when it starts; restarting `web` picks up the new container. Untested.
