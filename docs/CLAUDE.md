# CLAUDE.md: Sublay docs

The Sublay docs site (Mintlify: MDX pages plus `docs.json` for the menu). It builds from the monorepo's `v8` branch until v8 graduates, and merging there publishes it. So every docs change, v7 pages included, goes on a `v8-<slice>` branch with a PR into `v8`.

## What is maintained

- **`v8/`**: the v8 beta, and where nearly all docs work happens. A change to a v8 endpoint, SDK package or registry component isn't finished until its pages are right.
- **`v7/`**: the current stable version. Correct it when a v7 page is wrong or shared code changes v7 behavior.
- **`v6/`**: read only.
- `STYLE.md`, this file, `NEW_COMPONENT_APPROACH.md` and `NOTIFICATIONS_COMPONENT_DOCS.md` are working notes. `.mintignore` keeps them off the site.

## Writing a v8 page

1. Read [`STYLE.md`](STYLE.md). It says what each type of page (endpoint, hook, Node and JS module, guide, data model, component) must contain and in which order. The comments pages are finished examples of every type.
2. Read the code before the page. The server and SDK source decide what is true; other docs pages don't.
3. Fix every page that states the fact: the endpoint, the hook, the Node and JS functions, the data model and the guide.
4. Add a new page to `docs.json`.
5. Run the checks below.

Pages describe how things work now: no changelogs and no "previously". Say "space" and "entity". The only Sublay key to mention is the service key, and the only routes are the versioned ones.

## Checks

Run from the repo root. On every PR into `v8` that touches docs, packages or the registry, CI runs `docs:check` and `docs:test`, and checks that the baseline didn't grow.

```bash
pnpm docs:check                   # every v8 page; add page or folder paths to check only those
pnpm docs:check <pages> --all     # also list the known problems on them
pnpm docs:test                    # tests for the docs tools
pnpm docs:tidy                    # rewrite the generated lines and block order
cd docs && npx mint broken-links  # links, every version
cd docs && npx mint dev           # preview on http://localhost:3000
```

`docs:check` can't see everything. `STYLE.md` lists what it misses, such as a wrong default on an endpoint page, so check those against the code yourself.

Problems that existed before the checker are in `docs-tools/baseline.json`. It may only shrink: when you fix one, run `pnpm docs:check --update-baseline` and commit the result.

## Generated facts

Don't edit these by hand:

| What | Comes from | Update with |
|---|---|---|
| The facts table at the top of endpoint and hook pages, `**Endpoint:**` lines, `v8/api-reference/all-endpoints.mdx` | The two lists below | `pnpm docs:tidy` |
| `docs-tools/sdk-surface.json` | SDK source | `pnpm docs:sdk-surface` |
| `docs-tools/v8-routes.json` | The server's `docs/v8-routes.json` | `pnpm docs:routes <path to that file>` |

When a change has a server PR and a docs PR, the docs PR updates `v8-routes.json`. The server PR merges first and the docs PR right after it.
