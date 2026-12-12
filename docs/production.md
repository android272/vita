# Production images

Vita's production images are the API and the web app. Build them on the machine that will run them, or on another x86_64 machine, and start them with Docker Compose. The target is a Synology DS1522+ (`linux/amd64`). The same images run on any other x86_64 Linux host.

Publishing to GitHub Container Registry is a separate step. This Compose file builds the images from the repository. It does not pull them.

The development stack is unchanged. `docker compose up --build` still uses `docker/Dockerfile.dev` and reloads source from the working tree. Production uses `docker-compose.prod.yml`.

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
