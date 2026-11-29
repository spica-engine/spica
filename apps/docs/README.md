# Spica documentation

The developer documentation website of Spica: a React 19 + Vite app built with React Router 7 in
framework mode. Every page is prerendered to static HTML, and every page is also published as
Markdown for AI agents.

## Commands

Run from the repository root:

| Command                    | Description                                                       |
| -------------------------- | ----------------------------------------------------------------- |
| `yarn serve:docs`          | Start the dev server on http://localhost:4400.                    |
| `yarn build:docs`          | Prerender the site into `apps/docs/build/client`.                 |
| `yarn nx preview docs`     | Build, then serve the static output on http://localhost:4401.     |
| `yarn nx test docs`        | Run the unit tests (Vitest).                                      |
| `yarn nx typecheck docs`   | Type-check the app.                                               |
| `yarn nx check-links docs` | Build, then verify every internal link, anchor and Markdown file. |

Build-time environment variables:

| Variable             | Effect                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `DOCS_BASE_PATH`     | Serve the site under a path, for example `/docs/`.                                                                        |
| `VITE_DOCS_SITE_URL` | Public origin of the site. Used for canonical URLs, Open Graph tags and absolute links in `llms.txt` and the `.md` files. |

The output is a static site. Configure the host to serve `<path>/index.html` for `<path>`, and
`__spa-fallback.html` with status 404 for unknown paths.

## Structure

```text
apps/docs/
├── content/             MDX pages. The file path is the URL: content/cli/contexts.mdx → /cli/contexts
├── public/              Static files: brand assets, panel screenshots
├── plugins/             Build-time pipeline: MDX options, Markdown export, search index, llms.txt
├── scripts/             Link checker and static preview server
├── test/                Vitest suites
└── app/
    ├── content/         navigation.ts (sidebar and section order), pages.ts (page loading)
    ├── components/      atoms, molecules, organisms, templates (atomic design)
    ├── routes/          home.tsx (landing page), doc.tsx (every MDX page)
    ├── lib/             MDX component map, theme, search, SEO helpers
    ├── hooks/           Theme, clipboard, scroll spy
    └── styles/          Design tokens (variables.css), global styles, prose styles
```

## Writing a page

1. Create `content/<section>/<page>.mdx` with frontmatter:

   ```mdx
   ---
   title: Webhooks
   description: One or two sentences, shown under the title, in search results and in meta tags.
   sidebarTitle: Webhooks # optional, defaults to title
   ---
   ```

2. Add its slug to `app/content/navigation.ts`. A test fails when a page is missing from the
   navigation or the navigation points to a missing page.

3. Write Markdown. Headings `##` and `###` appear in the "On this page" list. Use root-relative
   links such as `[Rules](/buckets/rules#field-rules)`.

Keep `{`, `}` and `<` inside code spans or code blocks: MDX treats them as JavaScript and JSX
elsewhere.

### Components

Pages can use these components without importing them. Each one has a Markdown equivalent, which is
what "Copy page", the `.md` files and `llms-full.txt` contain. Components must use string
attributes, and JavaScript expressions aren't allowed, so the export stays exact.

| Component                                                       | Use                                                                 | Markdown export                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------- |
| `<Callout type="note\|info\|tip\|warning\|danger" title="...">` | Highlighted remarks                                                 | Blockquote with a bold label                 |
| `<Tabs>` + `<Tab title="...">`                                  | Alternatives such as Panel / CLI / API                              | A bold title per tab followed by its content |
| `<CodeGroup>`                                                   | Several code blocks in tabs, titled with `title="..."` in the fence | The code blocks                              |
| `<Steps>` + `<Step title="...">`                                | Procedures                                                          | Ordered list                                 |
| `<CardGroup cols="2\|3">` + `<Card title href>`                 | Navigation cards                                                    | Link list                                    |
| `<Screenshot src alt caption>`                                  | Images from `public/`                                               | Image and caption                            |
| `<Endpoint method path>`                                        | HTTP endpoint headers                                               | Inline code                                  |
| `<Badge>`, `<Kbd>`                                              | Inline labels and keys                                              | Text, inline code                            |
| `<Accordion title>`                                             | Collapsible details                                                 | Bold title and content                       |
| `<Diagram name description>`                                    | Diagrams from `app/components/organisms/diagram`                    | The description                              |

Code blocks support a title and line highlighting: ` ```yaml title="values.yaml" {2-3} `.

To add a component, implement it under `app/components`, register it in
`app/lib/mdx-components.tsx`, and add its exporter to `plugins/markdown-components.ts`. A test fails
when a component has no exporter.

### Screenshots

Panel screenshots live in `public/screenshots/panel` as WebP, around 1800 px wide. Capture them from
a local project (`spica project start`) with realistic demo data.

## How "Copy page" works

`plugins/vite-plugin-docs-content.ts` parses every MDX file and generates:

- `/<slug>.md`, the page as Markdown,
- `/llms.txt`, an index of all pages,
- `/llms-full.txt`, every page in navigation order,
- `/search-index.json`, the index used by the ⌘K search.

They are served by the dev server and written to the build output. The **Copy page** button fetches
the page's `.md` file and turns root-relative links into absolute ones before copying.

## Deployment

The site is hosted on GitHub Pages at https://docs.spicaengine.com. `.github/workflows/docs.yml`
tests, type-checks, builds and link-checks it, then deploys it:

- **When a release is published.** Pre-releases and tags with a suffix, such as `0.20.9-show-token`,
  are skipped, so custom builds don't replace the docs of the latest version.
- **When you run the workflow manually.** It deploys the branch you select. `master` can contain docs
  for unreleased changes, so to fix the live docs, branch from the latest release tag, apply the fix
  there and on `master`, and run the workflow on that branch.

The workflow copies `__spa-fallback.html` to `404.html`, which GitHub Pages serves for unknown URLs.
GitHub Pages redirects `/page` to `/page/`, so canonical URLs end with a slash.

One-time setup, by a repository admin:

1. In **Settings → Pages**, set the source to **GitHub Actions** and the custom domain to
   `docs.spicaengine.com`.
2. Add a DNS `CNAME` record from `docs.spicaengine.com` to `spica-engine.github.io`.
3. In **Settings → Environments → github-pages**, allow release tags (a tag rule such as `*.*.*`)
   and the branches used for manual fixes. By default, only the default branch can deploy.
4. When the certificate is ready, turn on **Enforce HTTPS** in **Settings → Pages**.

To use another domain, change it in **Settings → Pages**, in DNS, in `VITE_DOCS_SITE_URL` in the
workflow, and in the links to the docs in the root `README.md` and `apps/panel`.

## Keeping the docs current

The docs describe what Spica does today, not what it should do. When you change behavior in the
API, panel, CLI, devkit or Helm chart, update the pages that describe it in the same pull request.
To find them, search `content/` for the endpoint, flag, option or message you changed. Then run
`yarn nx test docs` and `yarn nx check-links docs`.

## Known issues

These were found while checking the docs against Spica 0.22.1 on MongoDB and PostgreSQL, and `@spica/mcp` 0.21.0. The docs
describe today's behavior. When one is fixed, update the pages listed for it.

| Issue                                                                                                                                                                                                                                                                                                     | Where it comes from                                                                                                                                 | Update after the fix                                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bucket and database triggers get `change.kind` as `undefined` for inserts, because `Kind.INSERT` is `0` and the conversion checks `if (change.kind)`.                                                                                                                                                     | `packages/api/bucket/hooks/proto/node/src/change.ts`                                                                                                | `functions/bucket-and-database.mdx`: remove the "`kind` is left empty for inserts" note and its workaround.                                                                            |
| A write rule rejection returns `401` instead of `403`.                                                                                                                                                                                                                                                    | Bucket data controller and ACL rule handling                                                                                                        | `buckets/rules.mdx` (write rules) and `buckets/data-api.mdx` (errors table): document `403` and move the message to the `403` row.                                                     |
| An HTTP function that times out sends no response, so the client waits until the proxy answers `504` after 60 seconds.                                                                                                                                                                                    | Function HTTP enqueuer and scheduler                                                                                                                | `functions/runtime.mdx` ("Timeouts"): document the status code Spica returns.                                                                                                          |
| The "N seconds timeout value has been reached for function '…'" message is logged even when the handler finished in time.                                                                                                                                                                                 | Function scheduler                                                                                                                                  | `functions/runtime.mdx` ("Timeouts"): no change needed, but check that the example message still matches.                                                                              |
| Users can't verify their own email or phone. `start-provider-verification` and `verify-provider` require `passport:user:update` and have no self policy like the other `/passport/user/:id` routes.                                                                                                       | `packages/api/passport/user` controller and policy attachers                                                                                        | `auth/users.mdx` (provider verification): add a user-token example. `recipes/user-signup-verification.mdx`: the client can call verification directly instead of through the function. |
| `GET /function-logs` only checks authentication, so any identity or API key can read every function's logs. `FunctionReadOnlyAccess` grants `function:logs:index`, which is never checked.                                                                                                                | `packages/api/function/log/src/log.controller.ts`                                                                                                   | `functions/logs.mdx`: mention the policy. `ai/mcp-server.mdx` (policy table): `list_function_logs` needs `FunctionReadOnlyAccess`.                                                     |
| Saving JavaScript function code doesn't check it: `POST /function/:id/index` returns `204` for code with syntax errors, and the function then never answers until its timeout. TypeScript returns `422` with diagnostics.                                                                                 | Function index compilation                                                                                                                          | `functions/dependencies.mdx` (TypeScript) and `ai/mcp-server.mdx` (`save_function_index`): say that JavaScript is also checked on save.                                                |
| `PUT` writes `readOnly` `:created_at` properties again, and `PATCH` doesn't refresh `:updated_at`.                                                                                                                                                                                                        | Bucket data defaults and write paths                                                                                                                | `buckets/schema.mdx` (defaults): remove the two caveats under the defaults table. `buckets/data-api.mdx`: the `PATCH` recommendation no longer needs "keeps server-set values".        |
| `/storage/:id/view` on the `default` strategy requires an `Authorization` header and doesn't accept a token in the query, so files can't be shown with `<img src>`.                                                                                                                                       | Storage controller                                                                                                                                  | `storage/index.mdx` ("Download" and the "Serving files publicly" callout) and `recipes/s3-media-uploads.mdx` if public serving becomes possible.                                       |
| `spica plan` prints hard-coded dim ANSI codes that `--no-color` and `NO_COLOR` don't remove.                                                                                                                                                                                                              | `apps/cli` plan output                                                                                                                              | `recipes/ci-cd-github-actions.mdx`: replace the `sed` that strips ANSI codes with `--no-color`.                                                                                        |
| `spica project ls` shows an AGE of "56y …".                                                                                                                                                                                                                                                               | `apps/cli` project list                                                                                                                             | None. `cli/local-projects.mdx` doesn't show the column.                                                                                                                                |
| The panel's example data for the dashboard `statistic` component uses an old nested shape, so the example renders `?` and `NaN%`.                                                                                                                                                                         | `apps/panel` dashboard `exampleData.ts`                                                                                                             | None. `platform/dashboards.mdx` documents the shape the component actually reads.                                                                                                      |
| `spica context set` and `spica context switch` exit with `0` when they fail, and the previous context stays active. A later `plan` or `apply` can then run against the wrong instance, and `apply` deletes resources that aren't in the project folder. Without an active context, `plan` exits with `1`. | `apps/cli/src/commands/context/set.ts` and `switch.ts`: errors are printed, but the exit code isn't set                                             | None. No page describes the current behavior. Check that the "Connect" steps in `recipes/ci-cd-github-actions.mdx` fail when the context can't be set.                                 |
| When `spica context switch` can't find a context, it suggests `spica context add`, which doesn't exist. The command is `spica context set`.                                                                                                                                                               | `apps/cli/src/commands/context/switch.ts`                                                                                                           | None. The docs use `context set`.                                                                                                                                                      |
| `spica help` fails for two-word commands, such as `spica help project start` ("Too many argument(s) for command help"). `spica project start --help` works.                                                                                                                                               | `apps/cli` help command (cause not traced)                                                                                                          | `cli/index.mdx` ("Getting help") already shows `spica help project start`, which doesn't work today. Keep it if the fix supports it. Otherwise, use `spica project start --help`.      |
| The MCP tools `list_bucket_data` and `list_users` fail with `paginate: true` ("Expected array, received object"). Paginated responses are `{meta, data}`, but the output schema expects an array. `list_storage_objects` has the same code, but wasn't run.                                               | [spica-mcp-server](https://github.com/spica-engine/spica-mcp-server): `src/tools/database.ts`, `auth.ts`, `storage.ts` and `src/schemas/outputs.ts` | None. `ai/mcp-server.mdx` doesn't mention `paginate`.                                                                                                                                  |

## Not done yet

- **PR previews.** GitHub Pages hosts a single version of the site, so pull requests have no preview
  deployment. Run `yarn nx preview docs` to check a branch.
- **Redirects from the old docs.** Links to `spicaengine.com/docs/...` on other sites don't redirect
  here. That needs a change to the main website, which is hosted separately. Webhook requests also
  still send an old docs URL in their `User-Agent`.
- **CI checks.** Pull requests run `build` and `test`. `typecheck` and `check-links` only run when
  the site is deployed, so run them locally before you merge.
- **Versioning.** The docs describe the latest release (0.22.1) only. There's no version switcher.
- **Search analytics and feedback.** There's no "Was this page helpful?" widget or search analytics.
- **Panel coverage.** The Diagram page has no screenshot, because the capture wasn't readable. A
  few panel details were described from the source instead of being clicked through.
- **Generated references.** The API options, Helm values and CLI reference pages are written by
  hand. Generating them from `apps/api/src/main.ts`, `charts/spica/values.yaml` and the CLI command
  definitions would keep them from drifting.
