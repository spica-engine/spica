# Spica Backend Engine

## Architecture Overview

Spica is an **open-source backend development engine** built as an Nx monorepo with three main apps and shared libraries. The backend API (`apps/api`) is a NestJS application backed by MongoDB (replica set required). A separate React frontend (`apps/panel`) provides the admin UI. A CLI (`apps/cli`) scaffolds and manages Spica instances.

### Project Layout

- **`apps/api/src/`** — NestJS API server. Each domain (bucket, function, passport, storage, dashboard, etc.) is a self-contained sub-project with its own `index.ts`, `project.json`, `jest.config.ts`, and internal `src/`/`test/` dirs.
- **`apps/panel/`** — React (Vite) admin panel (separate build, not covered by backend tests).
- **`apps/cli/`** — `@spica/cli` npm package for project management.
- **`apps/migrate/`** — Database migration runner.
- **`apps/mcp/`** — `@spica/mcp` npm package: a Model Context Protocol server that lets AI agents manage a Spica instance. Bundled with esbuild, tested with vitest (`yarn nx test mcp`), published on release.
- **`apps/docs/`** — Developer documentation site (React Router 7 + Vite + MDX, prerendered to static HTML). Pages live in `apps/docs/content/` and cover the API, panel, CLI, devkit and Helm chart. See `apps/docs/README.md`.
- **`packages/`** — Shared libraries: `core` (pipes, schema, websocket, middleware), `database` (MongoDB wrapper), `filter`, `interface` (TypeScript interfaces per domain), `realtime`, `representative`, `transaction`.
- **`packages/interface/`** — Pure TypeScript interfaces/types organized per domain. No logic—only contracts.

### Key Path Aliases (tsconfig.json)

```
@spica-server/*  → packages/*, apps/api/src/*
@spica-devkit/*  → packages/api/function/packages/*
@spica/*         → apps/*
```

Import from `@spica-server/bucket`, `@spica-server/database`, `@spica-server/core`, etc.—never use relative paths across module boundaries.

## Module System & Patterns

Every API domain module follows the **NestJS `DynamicModule` with `.forRoot()` pattern**. The root module in `apps/api/src/main.ts` composes all domain modules with CLI args passed as options. Feature flags (e.g., `bucket-hooks`, `bucket-history`, `activity-stream`) conditionally include sub-modules.

### Controller conventions

- All controllers use `@UseGuards(AuthGuard(["IDENTITY", "APIKEY"]), ActionGuard("domain:action"))` for auth + policy enforcement.
- Use `@ResourceFilter()` param decorator to receive policy-based resource filters.
- Query params use custom pipes from `@spica-server/core`: `NUMBER`, `BOOLEAN`, `DEFAULT(value)`, `JSONP`, `ARRAY(coerce)` — not NestJS built-in pipes.
- Activity logging via `@UseInterceptors(activity(...))` with domain-specific `createXxxActivity` helpers.

### Database access

- `DatabaseModule.withConnection(uri, opts)` provides a global `DatabaseService` (MongoDB `Db` instance).
- Domain services inject `DatabaseService` and call `this.db.collection("name")` directly—no ORM.
- Always use `ObjectId` from `@spica-server/database`, not from `mongodb` directly.

### Testing modules

Each domain exposes a `*TestingModule` under a `testing/` directory:

- `DatabaseTestingModule.replicaSet()` — spins up `mongodb-memory-server` with replica set.
- `CoreTestingModule` — provides `Request` helper for HTTP testing.
- `PassportTestingModule.initialize()` — stubs auth guards.
- `PreferenceTestingModule` — in-memory preference store.

Tests use `@nestjs/testing` `Test.createTestingModule(...)` and listen on a dynamic socket.

### Synchronizer / Version Control pattern

Modules that support version control export `getSupplier` and `getApplier` from a `synchronizer/schema/` directory, and register via `REGISTER_VC_CHANGE_HANDLER` injection token. Asset support uses `registerAssetHandlers` with `IRepresentativeManager`.

## Build & Development Commands

```bash
yarn install                      # install all deps (workspaces)
yarn build:api                    # compile API (nx compile api)
yarn serve:api                    # run API via @nx/js:node
yarn serve:watch:api              # run API with nodemon (hot reload)
yarn test:api                     # run all API + lib tests
yarn nx test <project>            # run tests for a specific project (e.g., yarn nx test bucket)
yarn nx run-many -t test -c local # run tests with visible output (non-silent)
```

Tests require pre-built artifacts: function runtime bootstrap, typescript compiler worker. `jest.setup.js` sets `FUNCTION_SPAWN_ENTRYPOINT_PATH` and `FUNCTION_TS_COMPILER_PATH` pointing into `dist/`. Run `yarn build:api` before running tests if those paths are missing.

Jest timeout is 30 seconds globally. The `ci-cd` configuration runs with `--forceExit --runInBand --silent`.

## Documentation

The developer docs in `apps/docs` describe what Spica does today. They are the user-facing contract.

- **When you change behavior, update the docs in the same change.** This covers API endpoints, request or response shapes, status codes, flags and env vars, Helm values, CLI commands and options, devkit APIs, panel screens and defaults. Search `apps/docs/content/` for the endpoint, flag, option or message you touched, and update every page that mentions it.
- Docs changes must be proportional: give a change only as much space as its importance to the page's reader, matching how similar things there are documented. Rationale and edge cases belong in the PR description.
- When you fix an issue listed under "Known issues" in `apps/docs/README.md`, apply the doc change listed there and remove the row.
- New features need a page, or a section on an existing page. Add new pages to `apps/docs/app/content/navigation.ts`.
- Pages focus on usage, configuration, examples and best practices, not implementation details. Document MongoDB and PostgreSQL equally where they differ.
- Only use MDX components that have a Markdown exporter (see the README), so that "Copy page" and `llms.txt` stay complete.
- Verify with `yarn nx test docs`, `yarn nx typecheck docs` and `yarn nx check-links docs`. Run the site with `yarn serve:docs`.

## Docker & Deployment

- Dockerfile: multi-stage (`deps` → `build` → `test` → `runner`). Runner uses `node:22-slim`, entrypoint is `node ./dist/apps/api/src/main.js`.
- Images: `spicaengine/api`, `spicaengine/panel` (frontend).
- Kubernetes: deployed as a `StatefulSet` with MongoDB sidecar (see `deployment.yaml`, `charts/spica/`).
- MongoDB must run as a **replica set** (`--replSet rs0`); change streams require it.

## Configuration

The API uses `yargs` for CLI arg parsing with `.env()` support. Secrets can come from env vars: `PASSPORT_SECRET`, `MONGODB_USERNAME`, `MONGODB_PASSWORD`, `BUCKET_DATA_HASH_SECRET`, `BUCKET_DATA_ENCRYPTION_SECRET`, `TWILIO_*`, `USER_*`. Required args: `--database-uri`, `--database-name`, `--passport-secret`, `--public-url`.

## Release Process

Use `/release <version>` (`.claude/commands/release.md`) to execute a full release. The command walks through every step with a user-approval gate before publishing. Summary of the flow for plain-English requests like "release a new version as x.x.x":

### How versioning works

- Version comes entirely from **git tags** — no package.json files need editing.
- All packages use `0.0.0-PLACEHOLDER` in source; the CI `set-version` target replaces it with `$VERSION` (the tag) in the `dist/` output before publishing.
- Helm chart `charts/spica/Chart.yaml` also uses `0.0.0-PLACEHOLDER`; `scripts/sync_charts.sh` substitutes it at release time.

### What gets published on each release

| Artifact      | Where                                                                                                        | Tag format                               |
| ------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Docker images | Docker Hub `spicaengine/{api,panel,migrate,mongoreplicationcontroller,postgres}`                             | `<version>` (`postgres`: `18-<version>`) |
| npm packages  | npmjs.com `@spica/cli` + `@spica/mcp` + `@spica-devkit/{auth,bucket,database,identity,storage,sync,testing}` | `<version>`                              |
| Helm chart    | GCS bucket `gs://spica-charts` / `https://spica-charts.storage.googleapis.com`                               | `<version>`                              |

### GitHub Actions workflows involved

- **`.github/workflows/gh_release.yml`** — triggers on `push: tags: ["*"]`. Creates a **draft** GitHub Release with auto-generated notes (diff from previous tag).
- **`.github/workflows/docs.yml`** — triggers on `release: types: [published]` (stable version tags only) and manually. Deploys `apps/docs` to GitHub Pages at https://docs.spicaengine.com.
- **`.github/workflows/release.yml`** — triggers on `release: types: [published]`. Builds and pushes Docker images, publishes npm packages, syncs Helm chart. Uses `VERSION=$(git describe --tags --abbrev=0)` to resolve the version.

### Release steps (manual summary)

1. `git pull && git fetch --tags` — ensure local is up to date
2. `git tag <version> && git push origin <version>` — triggers `gh_release.yml` (draft release created)
3. Review commits and release notes, then confirm with the user before publishing
4. `gh release edit <version> --repo spica-engine/spica --draft=false` — publishes the release, triggers `release.yml`
5. Monitor `release.yml` run via `gh run view <run_id> --repo spica-engine/spica --json status,conclusion,jobs`
6. Verify artifacts are live: Docker Hub tags, npm versions, Helm chart index
7. If any job fails, inspect with `gh run view <run_id> --repo spica-engine/spica --log-failed`

### GitHub credentials required

- npm — no secret. Each of the 9 packages has an npm trusted publisher for `spica-engine/spica`, workflow `release.yml`, environment `release` (OIDC).
- GCS — no secret. `vars.GCP_PROJECT_ID` + `vars.GCP_WORKLOAD_IDENTITY_PROVIDER` point at a Workload Identity Federation provider that trusts the `release` environment (OIDC).
- `DOCKERHUB_TOKEN` + `DOCKERHUB_USERNAME` (var) — Docker Hub credentials for `spicaengine` org

## Comments

**Default: no comments.**

Do not add comments to TypeScript source files unless the code would be genuinely dangerous or impossible to understand without one — not just "less obvious." If you're considering a comment, omit it.

The only acceptable reasons to comment:

- A deliberate workaround for an external bug or constraint (with a reference, e.g. ticket/URL)
- A non-obvious invariant that, if violated, would cause silent data corruption or a security issue
- Something that looks wrong but is intentionally that way, where a future reader would "fix" it and break things

Never comment:

- What a function, variable, or block does (the name and types say this)
- Why a standard pattern was chosen
- Summaries of what the next few lines accomplish
- Anything a competent TypeScript developer would understand in under 5 seconds

Misleading or stale comments are worse than none. When in doubt, delete the comment and improve the name instead.

Test files (.spec.ts, .test.ts) are exempt from these rules.

## Additional Instructions

@.claude/instructions/performance-optimization.md
@.claude/instructions/atomic-design.md
@.claude/instructions/reactjs.md
