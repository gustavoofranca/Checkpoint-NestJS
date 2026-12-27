# Publishing behind an edge proxy

For a server where a Caddy instance already owns ports 80 and 443. The domain below,
`checkpoint.example.com`, is a placeholder and must point to the server.

**This guide has not been run.** It was written from the compose file, the nginx template and the
code, on a machine without Docker. Check each step as you go.

## Configuration

The server needs git, Docker with Compose v2 and `openssl`. In a clone of the repository, create
`.env.production` (ignored by git):

```sh
cp .env.example .env.production
chmod 600 .env.production
for name in POSTGRES_PASSWORD APP_DB_PASSWORD REDIS_PASSWORD JWT_SECRET SEED_DEMO_PASSWORD; do
  sed -i "s/^$name=.*/$name=$(openssl rand -hex 32)/" .env.production
done
```

Then set the other values. These are fake, except the last three, which are meant literally:

```sh
POSTGRES_USER=checkpoint_owner
POSTGRES_DB=checkpoint
APP_DB_USER=checkpoint_app
CORS_ORIGINS=https://checkpoint.example.com
TRUST_PROXY_HOPS=2
ENABLE_DOCS=false
METRICS_TOKEN=
```

`TRUST_PROXY_HOPS=2` counts Caddy and the nginx of the `web` service, so that rate limiting sees
the visitor's address. `CORS_ORIGINS` is the public origin, without a trailing slash. The database
users and passwords are applied only when the PostgreSQL volume is first created. If ports 3000 or
8080 are taken on the server, set `API_PORT` or `WEB_PORT`.

## Connecting Caddy

Define this shortcut in the shell; the commands below use it:

```sh
dc() { docker compose --env-file .env.production -f docker-compose.prod.yml "$@"; }
```

**Caddy on the host:** the upstream is `127.0.0.1:8080` (or your `WEB_PORT`).

**Caddy in a container:** its `127.0.0.1` is not the server's. Join `web`, and only `web`, to the
network Caddy is on. Create `docker-compose.edge.yml`, with the real network name:

```yaml
services:
  web:
    networks: [default, edge]
networks:
  edge:
    external: true
    name: your_edge_network
```

Add `-f docker-compose.edge.yml` to the end of the `docker compose` line in `dc`, and keep it there
for every later `up`. The upstream is `web:8080`. Nothing else on that network may be called `web`
or `api`: Docker resolves names across all the networks of a container.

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
	header >Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:8080
}
```

With Caddy in a container, use `reverse_proxy web:8080`. The `>` replaces the header the API
already sends, which includes `includeSubDomains`, so every response carries the same value.

Check it with `curl -fsS https://checkpoint.example.com/api/v1/health/ready`, then sign in. The
refresh cookie is `Secure`, so sessions need HTTPS.

## Rules for a public demo

- Keep `SEED_DEMO_PASSWORD` private. Running the seed again does not change the password of demo
  accounts that already exist.
- Registration is open, and there is no setting to close it.
- The app has no moderation: nobody, admins included, can remove another user's review through it.
  Be ready to do that in the database.
- Keep `ENABLE_DOCS=false` (no Swagger UI) and `METRICS_TOKEN` empty (`/metrics` answers 404).
- Admins only gain the catalog sync endpoints. Promote no account unless you need them.

## Backup

The dump holds e-mail addresses and password hashes. Keep it outside the clone, keep a copy off
the server, and try restoring it with `pg_restore` before you rely on it.

```sh
mkdir -p ~/backups && chmod 700 ~/backups
dc exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > ~/backups/checkpoint-$(date +%F).dump
```

## Update

Back up first. Images are built on the server, and the `migrate` service applies pending
migrations before the API starts.

```sh
git pull --ff-only
dc up -d --build --wait
```
