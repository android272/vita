# Production

`docker-compose.prod.yml` is the household install. It pulls the published API and web images, and it can start PostgreSQL and Redis beside them. The development stack is a different file: `docker compose up --build` uses `docker/Dockerfile.dev` and reloads source from the working tree.

The first deployment target is a Synology DS1522+ (AMD Ryzen, `linux/amd64`) running Container Manager on DSM 7.2. The same Compose file runs on any other Docker host. Published images include `linux/amd64` and `linux/arm64`, and the Compose file does not pin a platform, so each host pulls its own architecture.

## Published images

[`.github/workflows/publish-images.yml`](../.github/workflows/publish-images.yml) builds `docker/Dockerfile.api` and `docker/Dockerfile.web` and pushes them to GHCR. It runs on every push to `main`, on a version tag (`v1.2.3` or a pre-release such as `v1.2.3-rc.1`), and when the workflow is started by hand. Publishing uses the workflow's `GITHUB_TOKEN` with `packages: write`.

For this repository the names are:

| Image | Name                          |
| ----- | ----------------------------- |
| API   | `ghcr.io/android272/vita-api` |
| Web   | `ghcr.io/android272/vita-web` |

The account in the name is the GitHub user that owns the repository, in lowercase. A fork publishes under that fork's account.

### Tags

The git tag keeps its `v` prefix. The image tag drops it.

| Publish                        | Image tags                          |
| ------------------------------ | ----------------------------------- |
| Push to `main`                 | `latest`, `edge`, `sha-<commit>`    |
| Tag `v1.2.3`                   | `1.2.3`, `1.2`, `1`, `sha-<commit>` |
| Tag `v1.2.3-rc.1`              | `1.2.3-rc.1`, `sha-<commit>`        |
| Manual run from another branch | `sha-<commit>` only                 |

`latest` and `edge` both track `main`, and they are the same build. They move when `main` is published. `sha-<commit>` is the full 40-character git commit. `1.2` and `1` move when a stable `v1.2.z` release is published. A pre-release is published as that full version and the commit sha. A tag that is not semver (`v1.2`, `v1.2.3+build`) fails the workflow before it builds.

`VITA_VERSION` selects the tag for both images. `.env.production.example` sets `latest`. Pin a release by setting `VITA_VERSION=1.2.3` (no `v`). Pin a commit with `VITA_VERSION=sha-` plus the 40-character id.

### Platforms

Each tag is a manifest list:

- `linux/amd64`, built on an x86_64 runner. This is the image for the Synology DS1522+ and any other x86_64 host.
- `linux/arm64`, built on a native Arm runner, for hosts such as a Raspberry Pi.

Both architectures have to build. If either build fails, the existing tag is left in place.

### Pull an image

```bash
docker pull ghcr.io/android272/vita-api:latest
docker pull ghcr.io/android272/vita-web:latest
```

Docker selects `linux/amd64` or `linux/arm64` from the manifest. Pin a release when the host should stay on that version:

```bash
docker pull ghcr.io/android272/vita-api:1.2.3
```

`docker compose -f docker-compose.prod.yml pull` pulls the tag in `VITA_VERSION` for both services. `docker compose -f docker-compose.prod.yml up -d` starts them.

### Make the packages public once

After the first successful publish, open each package and confirm the visibility is Public. Anonymous pulls, including Synology Container Manager, succeed when the package is public.

Packages on a personal GitHub account are created private. Visibility is its own package setting. GitHub's Actions documentation says a package created with `GITHUB_TOKEN` inherits the repository visibility, and the package settings documentation says a personal-account package starts private and does not inherit visibility from the linked repository. Check the package page once. That page is the source of truth.

1. Open the package. After a publish from this repository the pages are [vita-api](https://github.com/android272/vita/pkgs/container/vita-api) and [vita-web](https://github.com/android272/vita/pkgs/container/vita-web). If they are missing there, they are on the [account packages tab](https://github.com/android272?tab=packages).
2. On the package page, open **Package settings**.
3. Under **Danger Zone**, choose **Change visibility**, then **Public**.
4. Type the package name (`vita-api` or `vita-web`) and confirm.

Do that for both packages. Later publishes keep the visibility you set. Making a package public is permanent. If the page already says Public, there is nothing to change.

### Log in to pull a private package

While a package is still private, `docker pull` has to authenticate. Create a personal access token (classic) with the `read:packages` scope. Keep the token out of the repository.

```bash
docker login ghcr.io -u android272
```

Docker asks for a password. Paste the token.

On the Synology, add a registry in Container Manager for `https://ghcr.io` with the same GitHub username and the token as the password. After the package is public, pulls no longer need that login.

## Requirements

- Docker Engine and Docker Compose v2. Synology Container Manager on DSM 7.2 (package 20.10.23) is Compose 2.5.1. This file stays within that version: profiles, healthchecks, and env substitution. It does not use `depends_on.required` or a `pull_policy` key.
- PostgreSQL 13 or newer. Migrations use `gen_random_uuid()`, which PostgreSQL 13 provides without the `pgcrypto` extension. Vita supports PostgreSQL only. The bundled image is `postgres:17-alpine`.
- Redis 6.2 or newer, with `maxmemory-policy noeviction`. BullMQ recommends 6.2 and refuses versions below 5.0. The bundled image is `redis:7-alpine`, with append-only persistence and a password. The queue is not the system of record; PostgreSQL is.

## Configure

From the repository (or from the project folder on the NAS), copy the production example and fill the blanks:

```bash
cp .env.production.example .env
```

Generate a secret for each blank value:

```bash
openssl rand -hex 32
```

| Variable                | Required                   | Role                                                                                                                                                                                                |
| ----------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COMPOSE_PROFILES`      | For the bundled database   | `bundled` starts PostgreSQL and Redis. Empty uses external servers.                                                                                                                                 |
| `VITA_VERSION`          | Yes, defaults to `latest`  | Tag for both GHCR images.                                                                                                                                                                           |
| `POSTGRES_USER`         | Bundled database           | Defaults to `vita`.                                                                                                                                                                                 |
| `POSTGRES_PASSWORD`     | Bundled database           | No default. An empty value makes the PostgreSQL container exit. Must match the password inside `DATABASE_URL`.                                                                                      |
| `POSTGRES_DB`           | Bundled database           | Defaults to `vita`.                                                                                                                                                                                 |
| `DATABASE_URL`          | Always                     | API connection string. Bundled host is `postgres`. Example: `postgresql://vita:<hex>@postgres:5432/vita`.                                                                                           |
| `REDIS_PASSWORD`        | Bundled Redis              | No default. An empty value makes the Redis container exit.                                                                                                                                          |
| `REDIS_URL`             | Always                     | Job runner connection string. Bundled form is `redis://:<hex>@redis:6379` (colon, password, no username).                                                                                           |
| `SESSION_SECRET`        | Always                     | HMAC key for the session cookie. The API refuses to start when it is missing or shorter than 32 characters. Generate at least 32 bytes and keep it stable. Changing it signs existing sessions out. |
| `NEXT_PUBLIC_API_URL`   | Always                     | URL the browser uses to call the API. Read on each request.                                                                                                                                         |
| `WEB_ORIGIN`            | Always                     | Browser origin allowed by the API's CORS check. Must match the address opened in the browser, including the scheme and port.                                                                        |
| `API_PORT` / `WEB_PORT` | Defaults `3001` and `3000` | Host ports and the ports the processes listen on.                                                                                                                                                   |

`.env.example` is the development file. Its database password is public, and production Compose rejects it until `SESSION_SECRET` is set. Use `.env.production.example` for a household server. `.env` and `.env.production` are gitignored. The images do not contain either file.

Hex secrets can be copied into `DATABASE_URL` and `REDIS_URL` without encoding. A password that contains `@`, `:`, or `/` has to be percent-encoded inside those URLs.

On a NAS, set the URLs to the address other devices use:

```bash
NEXT_PUBLIC_API_URL=http://192.168.1.20:3001
WEB_ORIGIN=http://192.168.1.20:3000
```

`NEXT_PUBLIC_API_URL` is not a build-time value. The shell reads it when a request is served. Change the URL by recreating the web container. You do not rebuild or repull the image to point it at another host. The production Compose file sets `NODE_ENV=production` itself.

## Start

```bash
docker compose -f docker-compose.prod.yml up -d
```

| Service    | Address               | Storage                                       |
| ---------- | --------------------- | --------------------------------------------- |
| Web        | http://localhost:3000 | none                                          |
| API        | http://localhost:3001 | named volume `uploads_data` at `/app/uploads` |
| PostgreSQL | Compose network only  | named volume `postgres_data`                  |
| Redis      | Compose network only  | named volume `redis_data`                     |

The Compose project name is `vita-prod`, so the volumes are `vita-prod_postgres_data`, `vita-prod_redis_data`, and `vita-prod_uploads_data` unless Container Manager uses the project name you typed in the wizard. `docker volume ls` shows the real names. PostgreSQL and Redis are not published on the host. The API reaches them as `postgres` and `redis`.

Every service uses `restart: unless-stopped`. Logs are json-file, capped at 10 MB times 3 files, so a chatty container does not fill the disk.

Stop the stack and keep the volumes:

```bash
docker compose -f docker-compose.prod.yml stop
```

Remove the containers and keep the volumes:

```bash
docker compose -f docker-compose.prod.yml down
```

`down -v` deletes the database, Redis, and uploads volumes. `COMPOSE_PROFILES` has to include `bundled` (or pass `--profile bundled`) for Compose to see the database containers when you stop or remove them.

Pull a newer tag and recreate:

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

## Synology Container Manager

DSM 7.2's Container Manager reads one compose file per project and the `.env` file in that project's folder.

1. Install Container Manager from Package Center.
2. Create a folder, for example `docker/vita`.
3. Copy `docker-compose.prod.yml` into that folder as `docker-compose.yml`. The wizard asks for that name. Leave the repository's development `docker-compose.yml` out of the folder.
4. Copy `.env.production.example` to `.env` in the same folder and fill the secrets. `COMPOSE_PROFILES=bundled` is what starts PostgreSQL and Redis. Container Manager loads that variable from `.env`.
5. Project → Create. Set the path to that folder and select the compose file. If the packages are still private, add the `ghcr.io` registry first (see above).
6. Build, then start. There is no source tree to compile. Container Manager pulls `ghcr.io/android272/vita-api` and `ghcr.io/android272/vita-web` for `linux/amd64`.

Open the NAS address on `WEB_PORT` from another device. `localhost` inside `.env` is the NAS itself, so set `NEXT_PUBLIC_API_URL` and `WEB_ORIGIN` to the LAN address before the first start.

## External PostgreSQL and Redis

Clear `COMPOSE_PROFILES` and point the URLs at the servers you already run. That is the whole change. The bundled service definitions stay in the file; with the profile empty, Compose does not start them.

```bash
COMPOSE_PROFILES=
DATABASE_URL=postgresql://vita:<password>@db.example:5432/vita
REDIS_URL=redis://:<password>@redis.example:6379
```

Then recreate:

```bash
docker compose -f docker-compose.prod.yml up -d
```

`POSTGRES_PASSWORD` and `REDIS_PASSWORD` can stay empty in this mode. They are interpolated only as empty defaults. The API still requires `DATABASE_URL`, `REDIS_URL`, `WEB_ORIGIN`, `NEXT_PUBLIC_API_URL`, and `SESSION_SECRET`.

Minimum versions are PostgreSQL 13 and Redis 6.2. Set `maxmemory-policy noeviction` on that Redis. Create the database and user before the first start. The API applies migrations when it connects.

A database on the same machine is `host.docker.internal` from the API container (the Compose file adds that name). Publish or listen on an address the container can route to. A server bound only to the host's `127.0.0.1` is the host loopback, which the container does not share.

```bash
DATABASE_URL=postgresql://vita:<password>@host.docker.internal:5432/vita
REDIS_URL=redis://:<password>@host.docker.internal:6379
```

Switching back to the bundled database is `COMPOSE_PROFILES=bundled` plus the `postgres` and `redis` hostnames in the two URLs. The bundled volumes are still there if you did not run `down -v`.

## Reverse proxy

The browser calls the API at `NEXT_PUBLIC_API_URL`, and the API allows that page when its origin equals `WEB_ORIGIN`. Use two hostnames.

| Site                       | Container | Port |
| -------------------------- | --------- | ---- |
| `https://vita.example.com` | web       | 3000 |
| `https://api.example.com`  | api       | 3001 |

```bash
NEXT_PUBLIC_API_URL=https://api.example.com
WEB_ORIGIN=https://vita.example.com
```

Commented Traefik labels are in `docker-compose.prod.yml` on the `web` and `api` services. Uncomment the labels, attach both services to your proxy network as well as `default`, and uncomment the `proxy` network at the bottom of the file (`external: true`, `name: traefik`, or whatever your proxy network is called). The web router uses `Host(\`vita.example.com\`)`. The API router uses `Host(\`api.example.com\`)`. When Traefik reaches the containers on the Docker network, you can delete the `ports` sections so the apps are not also published on the host.

Nginx Proxy Manager does not use those labels. Add two proxy hosts in its UI, aimed at the published host ports or at the container names on a shared network, with the same public URLs.

Tailscale or Headscale needs no Vita container. Put the NAS on the tailnet and set `NEXT_PUBLIC_API_URL` and `WEB_ORIGIN` to the MagicDNS name or the tailnet IP, including the port when you are not terminating TLS on 443. Clients on the tailnet use those names. The rest of the Compose file stays the same.

## Backup and restore

PostgreSQL is the household record. Stop is not required for the dump. Stop the API and the web app before restore so `--clean` can drop tables without open connections.

Dump:

```bash
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges \
  > vita.sql
```

Restore:

```bash
docker compose -f docker-compose.prod.yml stop api web
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 \
  < vita.sql
docker compose -f docker-compose.prod.yml start api web
```

If Compose says the `postgres` service is not running, `COMPOSE_PROFILES` is missing `bundled`. Export it or pass `--profile bundled`.

Uploads live on the `uploads_data` volume, mounted at `/app/uploads` in the API container. `UPLOADS_DIR` is that same path. Development compose uses the volume name `uploads_data` as well, mounted at `UPLOADS_DIR` (default `/data/uploads`). The process runs as `node` (uid 1000). Copy that volume out with the name from `docker volume ls`:

```bash
docker run --rm \
  -v vita-prod_uploads_data:/data:ro \
  alpine:3 \
  tar czf - -C /data . > uploads.tgz
```

Redis holds the job queue. A new Redis starts with an empty queue. Restoring PostgreSQL keeps recipes, the pantry, and the rest of the household data. The Redis volume still persists the queue across restarts of the bundled container.

`docker compose stop` and `docker compose down` keep all three named volumes. `down -v` deletes them.

## Migrations

The API container applies committed migrations before it listens. `docker/api-entrypoint.sh` runs `prisma migrate deploy` from `apps/api`, then starts `node dist/main.js`. If PostgreSQL is still starting, the entrypoint retries for about a minute and only when the server cannot be reached. Any other migration error stops the process on the first attempt.

- On a fresh database, every migration in `apps/api/prisma/migrations` is applied.
- On a later start, Prisma applies only pending migrations. An up-to-date database is left as it is.
- If `DATABASE_URL` is missing, or PostgreSQL cannot be reached before the retries end, or a migration fails, the process exits with an error. The API does not start.

`prisma` and `dotenv` are dependencies of `@vita/api` because this entrypoint runs in the production image. `dotenv` loads a local `.env` when one is present (development). It does not override variables that are already set. The image does not contain a `.env` file.

Do not use `prisma migrate dev` in this container. That command can reset a database.

## What the images contain

Both Dockerfiles are multi-stage. `turbo prune --docker` keeps the app and the workspace packages it depends on. The final stage does not include the monorepo toolchain.

- `docker/Dockerfile.api` builds `@vita/api`. The final image has production dependencies, the compiled API, Prisma schema and migrations, the module catalog, and an empty `/app/uploads` directory owned by `node`.
- `docker/Dockerfile.web` builds `@vita/web` with Next.js `output: 'standalone'`. The final image is that server plus the static assets.

Both processes run as the `node` user (uid 1000). Neither image is built with `DATABASE_URL`, `REDIS_URL`, `POSTGRES_PASSWORD`, `SESSION_SECRET`, or `NEXT_PUBLIC_API_URL` set. Do not pass those as build arguments.

## Build from this repository

`docker-compose.prod.build.yml` replaces the GHCR image names with `vita-api:local` and `vita-web:local` and builds `docker/Dockerfile.api` and `docker/Dockerfile.web`. It pins `linux/amd64` for the Synology DS1522+ and for CI. Delete those `platform` lines to build for the machine you are on.

```bash
docker compose -f docker-compose.prod.yml -f docker-compose.prod.build.yml up --build -d
```

The same Dockerfiles, without Compose:

```bash
docker build --platform linux/amd64 -f docker/Dockerfile.api -t vita-api:local .
docker build --platform linux/amd64 -f docker/Dockerfile.web -t vita-web:local .
```

## Health

The API image checks `GET /health`. That report is 200 only when PostgreSQL and Redis both answer. The web image checks `GET /`. Compose uses the same checks. The web service waits until the API is healthy. The API does not wait on a Compose dependency for PostgreSQL or Redis, because those services are optional; it retries the migration instead, and `/health` stays failing until both servers answer.

`GET /` on the API is process liveness and does not touch PostgreSQL or Redis. The container healthcheck uses `/health`, so the API is not marked healthy until both dependencies answer and migrations have finished (the server does not listen until `prisma migrate deploy` returns).

## Job runner and modules

The production API is the same process as development: it serves HTTP, runs the BullMQ worker, and loads the module catalog from `apps/api/modules` plus any `packages/*/module.json`. Redis needs `maxmemory-policy noeviction`. The bundled Redis container sets that. An external Redis has to set it too. The module loader finds the catalog by walking up to `pnpm-workspace.yaml`, so the image keeps that layout.
