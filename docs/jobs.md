# Jobs

Background work runs in the API process through [BullMQ](https://docs.bullmq.io/) and the Redis service from Docker Compose. PostgreSQL stays the source of truth. Redis only holds the queue.

The nutrition import job uses this runner. [nutrition-ingestion.md](nutrition-ingestion.md) is the shared import core and the USDA and CNF adapters it calls. A server-path job reads files that are already on the server. An admin download or zip-upload job fetches or unpacks a zip only after that admin action, then calls the same importer. Catalog reads never download nutrition data. Jobs already queued as `usda-fdc` or `usda-fdc-acquire` still run after an upgrade.

## Configuration

The API reads `REDIS_URL`. `.env.example` sets `redis://redis:6379` for Compose, where `redis` is the service hostname. There is no password in the local stack.

On the host, use the published port:

```bash
redis://127.0.0.1:6379
```

Accepted forms:

- `redis://` or `rediss://` (`rediss` turns on TLS)
- optional `username:password@` in the userinfo
- optional port, default `6379`
- optional database index in the path, such as `redis://redis:6379/0`

A query string or fragment is rejected so those options are not dropped. A missing or invalid `REDIS_URL` stops the API at startup. The error names `REDIS_URL` and does not print the value.

## Startup

When `REDIS_URL` is valid, the API starts the example queue and worker, then pings Redis. The probe waits at most 2 seconds and does not retry.

If Redis answers, startup continues. If Redis is unreachable, the API logs an error that starts with `Redis is unreachable:` and keeps serving HTTP. `GET /health` reports the failure. The worker keeps BullMQ's reconnect strategy, so jobs resume after Redis returns without an API restart.

Later connection errors from the queue or the worker are logged the same way. The same message is written at most once every 5 seconds, because BullMQ retries on more than one connection. A job that fails is logged with its id and the processor error. Log lines redact `redis://` URLs so a password in `REDIS_URL` is not echoed.

Queue commands use a short retry limit, so enqueueing while Redis is down fails with that same kind of error instead of waiting.

## Health

`GET /` does not touch Redis.

`GET /health` checks PostgreSQL and Redis together. The Redis check is a `PING` on a short-lived connection.

- `200` when both answer. `checks.database` and `checks.redis` are `"ok"`.
- `503` when either does not. The failing check is `"error"`. The `error` string includes `Database is unreachable:` or `Redis is unreachable:`, or both with the database message first.

The Docker healthcheck calls `/health`, so Compose marks the API unhealthy until Redis and PostgreSQL both answer. That matches the PostgreSQL behavior: the process stays up, and the healthcheck is what fails.

## Example job

|          |                                                            |
| -------- | ---------------------------------------------------------- |
| Queue    | `example`                                                  |
| Prefix   | `vita` (Redis keys look like `vita:example:…`)             |
| Job name | `echo`                                                     |
| Payload  | `{ "message": "..." }`                                     |
| Result   | `{ "message": "..." }` with surrounding whitespace trimmed |

An empty message fails the job. Any other job name on this queue fails the job. The processor does not ignore unknown work.

`JobsService.enqueueExample` adds the job and returns its id. `JobsService.waitForExampleJob` waits until that job finishes. Completed and failed example jobs are kept up to 100 each.

This job exists so the runner can be tested. It is not a product feature. Product jobs add their own queue and processor under `apps/api/src/jobs`.

Redis must use `maxmemory-policy noeviction`, or it can delete queue data. That is already the Redis default. The Compose Redis service sets it explicitly.

## Nutrition import

|          |                                                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Queue    | `reference-import`                                                                                                                                                                                                                  |
| Prefix   | `vita`                                                                                                                                                                                                                              |
| Job name | `usda-fdc` or `cnf` for a server path. `usda-fdc-acquire` or `cnf-acquire` for an admin download or zip upload.                                                                                                                     |
| Payload  | Path jobs: `sourceCode`, `domain`, `path`, `datasetVersion`, `keepStaging`, `requestedByUserId`, `activeHouseholdId`. USDA path jobs also carry `includeBranded`. Acquire jobs add `source`, `datasetId`, `workDir`, and `batchId`. |
| Attempts | 1                                                                                                                                                                                                                                   |

`includeBranded` and `keepStaging` default to false. The worker checks that `requestedByUserId` is still an active instance admin and calls `AuthorizationService` before it reads files. A path job must stay inside `USDA_IMPORT_ROOT`. An acquire job downloads or unpacks inside its managed temp directory, then deletes that directory. The CNF download follows HTTPS redirects only to `open.canada.ca` or `opencanada.blob.core.windows.net` and does not log the signed redirect URL. Progress is stored on the job. The HTTP route and the result fields are in [nutrition-ingestion.md](nutrition-ingestion.md). USDA and CNF share this queue and the worker concurrency of 1.

Completed and failed nutrition import jobs are kept up to 100 each. A failure is logged with the job id and the processor error. The import does not retry and does not resume on its own. A failed translation stays on `ReferenceImport`. An operator can resume that same import id with `nutrition:import resume`, `usda:import resume`, or the Resume action on Settings → Nutrition. Resume is a new job with `attempts: 1`.

## Linked food rebuild

|          |                                                                                              |
| -------- | -------------------------------------------------------------------------------------------- |
| Queue    | `linked-food-rebuild`                                                                        |
| Prefix   | `vita`                                                                                       |
| Job name | `rebuild`                                                                                    |
| Payload  | `linkedFoodId` (null rebuilds every combined food), `requestedByUserId`, `activeHouseholdId` |
| Attempts | 1                                                                                            |

The worker rechecks that `requestedByUserId` is still an active instance admin, then calls the same Core service as `nutrition:linked rebuild`. Settings → Nutrition starts this job. CLI rebuilds and the automatic rebuild after an import run in-process and do not need Redis.

## Event delivery

Versioned events use this same Redis connection. The queue name is `events`, the prefix is `vita`, and the job name is `deliver`. PostgreSQL stays the source of truth. Redis only holds the queue.

A subscriber that sets `delivery` to `async` is enqueued here. The job data records the principal or a named system identity, the household, the operation, and the idempotency key. The worker calls `AuthorizationService` again unless that handler names a `systemPolicy`. A denial finishes the job without running the handler and without a retry. A payload that fails the event contract fails the job once and is not retried. Any other handler error fails the attempt. BullMQ tries that job 3 times with exponential backoff.

The idempotency key is stored in the API process after the handler succeeds, so a retry or a second delivery runs the effect once until the process restarts. The receipt is not kept in Redis.

Inline handlers do not use this queue. They retry 3 times in the process. See [MODULES.md](MODULES.md) section 9.

## Tests

`pnpm test` does not need a running Redis. It covers URL parsing, the example processor, health reports, and the startup log when a connection to Redis is refused.

`pnpm test:jobs` needs Redis. It enqueues an echo job and waits for the worker to process it, and it checks that an empty message fails. It also delivers an event job, checks that a retry still applies the effect once, and checks that a disabled module does not run the handler. It runs the USDA and CNF import workers against the committed fixtures, including a member denial, a demoted admin, failure cleanup, and a path outside `USDA_IMPORT_ROOT`. The nutrition job tests also need `DATABASE_URL`.

```bash
docker compose up -d redis
REDIS_URL=redis://127.0.0.1:6379 pnpm test:jobs
```

Inside the API container, `REDIS_URL` already points at the `redis` service:

```bash
docker compose run --rm api pnpm --filter @vita/api test:jobs
```

`pnpm test:db` boots the API and calls `GET /health`, so it needs Redis as well as PostgreSQL. CI starts Redis 7 and runs `pnpm test:jobs` with `REDIS_URL` pointed at that service.
