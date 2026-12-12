# Production images

Vita's production images are the API and the web app. GitHub Actions publishes them to GitHub Container Registry for `linux/amd64` and `linux/arm64`. The first deployment target is a Synology DS1522+ (AMD Ryzen, `linux/amd64`).

`docker-compose.prod.yml` builds `vita-api:local` and `vita-web:local` from this repository. The development stack is unchanged: `docker compose up --build` uses `docker/Dockerfile.dev` and reloads source from the working tree. Production uses `docker-compose.prod.yml`.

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

`docker-compose.prod.yml` builds `vita-api:local` and `vita-web:local` from the Dockerfiles in this repository.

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

## Build and start

From the repository root:

```bash
cp .env.example .env
docker compose -f docker-compose.prod.yml up --build -d
```

| Service    | Address               |
| ---------- | --------------------- |
| Web        | http://localhost:3000 |
| API        | http://localhost:3001 |
| PostgreSQL | Compose network only  |
| Redis      | Compose network only  |

PostgreSQL and Redis are not published on the host. The API reaches them as `postgres` and `redis`.

Stop the stack and keep the database volume:

```bash
docker compose -f docker-compose.prod.yml stop
```

Remove the containers and delete the database and Redis volumes:

```bash
docker compose -f docker-compose.prod.yml down -v
```

## What the images contain

Both Dockerfiles are multi-stage. `turbo prune --docker` keeps the app and the workspace packages it depends on. The final stage does not include the monorepo toolchain.

- `docker/Dockerfile.api` builds `@vita/api`. The final image has production dependencies, the compiled API, Prisma schema and migrations, and the module catalog.
- `docker/Dockerfile.web` builds `@vita/web` with Next.js `output: 'standalone'`. The final image is that server plus the static assets.

Both processes run as the `node` user (uid 1000). Neither image is built with `DATABASE_URL`, `REDIS_URL`, `POSTGRES_PASSWORD`, or `NEXT_PUBLIC_API_URL` set. Do not pass those as build arguments.

Build explicitly for the NAS when the builder is another machine:

```bash
docker build --platform linux/amd64 -f docker/Dockerfile.api -t vita-api:local .
docker build --platform linux/amd64 -f docker/Dockerfile.web -t vita-web:local .
```

`docker-compose.prod.yml` sets `platform: linux/amd64` on the API and the web app, so `docker compose -f docker-compose.prod.yml build` does the same thing.

## Migrations

The API container applies committed migrations before it listens. `docker/api-entrypoint.sh` runs `prisma migrate deploy` from `apps/api`, then starts `node dist/main.js`.

- On a fresh database, every migration in `apps/api/prisma/migrations` is applied.
- On a later start, Prisma applies only pending migrations. An up-to-date database is left as it is.
- If `DATABASE_URL` is missing, or PostgreSQL cannot be reached, or a migration fails, the process exits with an error. The API does not start.

`prisma` and `dotenv` are dependencies of `@vita/api` because this entrypoint runs in the production image. `dotenv` loads a local `.env` when one is present (development). It does not override variables that are already set. The image does not contain a `.env` file.

Do not use `prisma migrate dev` in this container. That command can reset a database.

## Runtime configuration

Set these in `.env` or the shell before `docker compose up`. `.env.example` lists the local defaults. Replace the database password before you expose the host.

| Variable                | Role                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `POSTGRES_PASSWORD`     | PostgreSQL password. Not stored in the image.                                        |
| `DATABASE_URL`          | API connection string. Hostname is `postgres` on the Compose network.                |
| `REDIS_URL`             | Job runner connection string. Hostname is `redis`. No password in the local default. |
| `NEXT_PUBLIC_API_URL`   | URL the browser uses to call the API. Read on each request.                          |
| `WEB_ORIGIN`            | Browser origin allowed by the API's CORS check.                                      |
| `API_PORT` / `WEB_PORT` | Host ports and the ports the processes listen on.                                    |

`NEXT_PUBLIC_API_URL` is not a build-time value. The shell reads it when a request is served, through a variable so Next does not inline it. The Docker build rejects `apps/web/.env` if one is present in the build context. Change the URL by restarting the web container with a new value. You do not rebuild the image to point it at another host.

On a NAS, set the URLs to the address other devices use, including the port:

```bash
NEXT_PUBLIC_API_URL=http://192.168.1.20:3001
WEB_ORIGIN=http://192.168.1.20:3000
```

`WEB_ORIGIN` must match the address opened in the browser. The production Compose file sets `NODE_ENV=production` itself, so a development `.env` does not put these containers into development mode.

## Health

The API image checks `GET /health`. That report is 200 only when PostgreSQL and Redis both answer. The web image checks `GET /`. Compose uses the same checks and waits until they pass.

`GET /` on the API is process liveness and does not touch PostgreSQL or Redis. The container healthcheck uses `/health`, so the API is not marked healthy until both dependencies answer and migrations have finished (the server does not listen until `prisma migrate deploy` returns).

## Job runner and modules

The production API is the same process as development: it serves HTTP, runs the BullMQ worker, and loads the module catalog from `apps/api/modules` plus any `packages/*/module.json`. Redis still needs `maxmemory-policy noeviction`. The production Compose file sets that. The module loader finds the catalog by walking up to `pnpm-workspace.yaml`, so the image keeps that layout.
