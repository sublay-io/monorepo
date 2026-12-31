# v8 docs style guide

How pages under `docs/v8` are written. Not published (see `.mintignore`). v7 and older pages are not covered.

The page templates are settled. Change one only in a way a script can apply to every page, in the same pull request.

Many readers are coding agents that fetch one page and build from it. Every page has to work on its own:

- It states the request or import, who may call it, every input, what comes back, and how it fails.
- Facts are in the page's text. Mintlify drops the `api:` frontmatter line from what agents receive, and can hand them a snippet's source code instead of its output. So repeat standard facts as plain text. Don't use snippets with variants.
- Link to another page for depth, not for something the reader needs to make the call work.

Strict parts are checked by the docs checker (`pnpm docs:check`). Rows marked *generated* are written from the code by script (`pnpm docs:tidy`): change the code or the generator, not the row.

`pnpm docs:tidy` is safe to run at any time. Besides the generated parts it only moves whole blocks (standard sections, error entries, `actingUserId`) into order and adds missing `@beta` tags and dividers between functions. It never changes your wording, headings or field attributes; `pnpm docs:check` names the ones to fix. When a generated table or line has something added by hand, or text may point at a block it would move ("above", "the next section"), it leaves the page alone and says so. Only `api-reference/all-endpoints.mdx` is written whole every time, so never edit that page by hand.

A passing check doesn't mean a page is right. Compare these with the code yourself:

- **Endpoint pages:** a field's type, default, limits and text, whether it is `required`, and which errors are listed, with their codes and status. The checker knows only the names and places of inputs.
- **Hook, Node and JS pages:** a field's type and default, and a `required` that the code doesn't ask for. The checker catches a missing `required`, and a Node or JS input marked differently from its endpoint page.
- **Every page:** names, codes and behaviour mentioned in prose, and code samples that aren't complete (`--fragments` lists them).

## Rules for every page

- **Current behaviour only.** No changelog wording: no "now", "previously", "new in", "no longer" when it compares versions.
- **Words.** "Space" and "entity", never "community" or "post", except inside example data. "Service key" for the developer's server key; never mention any other Sublay key. "Acting user" for the user a service key names.
- **Dashboard routes** are not part of the API and never appear.
- **Links** are root-relative and start with `/v8/`.
- **Titles.** Endpoint titles use the action in title case, with "Fetch" for reads ("Fetch Comment"). Hook titles say what the hook does in sentence case ("Create comment").
- **Description** is one line without a final period.
- **Headings** are title case: `## Error Responses`, `## See Also`.
- **Fields** are `<ParamField>` for inputs and `<ResponseField>` for outputs. Mark required inputs `required`; leave optional ones unmarked, with no `optional` attribute. Give a default as `default="…"` for text, without inner quotes (`default="createdAt"`), and `default={10}` or `default={false}` for numbers and booleans. Endpoint pages use `path`, `query`, `body` or `header` for where the field goes; every other page uses `body`.
- **Field text** says what the field does, then its limits, then what is refused and with which code. Name each allowed value.
- **Field anchors.** A field's anchor is `#param-<name-in-kebab-case>`, with dots as dashes: `scoring.halfLifeHours` is `#param-scoring-half-life-hours`. Turning a heading into a field changes its anchor, so update the links to it.
- **Dates** in responses are ISO strings: type them `string`, not `Date`. Use `Date` only for inputs that accept one.
- **No repeated title** at the top of the body, and no `---` dividers except between function blocks on Node and JS module pages.
- **Examples** are complete: imports included, variables defined, types valid against the current packages. Use realistic values.
- **Install commands** for the React, Node and JS packages use `@beta`. The CLI and the `ui-core` packages have no beta tag. v8 components install with `--ref v8`.
- **Closing links** are always a `## See Also` bullet list. Never "Related", "Next Steps" or an inline "See also:" line.

## Endpoint page (strict)

Path: `api-reference/<area>/<verb>-<thing>.mdx`. Frontmatter: `title`, `api`, `description`.

1. **Facts table** (generated), first thing in the body:

   ```md
   | Request | `POST /v8/:projectId/comments` |
   |---|---|
   | **Sign-in** | Required: a user token or a service key |
   | **Bundle** | [`comments`](/v8/bundles), [`entities`](/v8/bundles) |
   | **Rate limit** | 100 requests per 5 minutes per IP |
   ```

2. **Introduction**, no heading: what it does, who may call it beyond signing in, and what it changes.
3. `## Headers`, only when the endpoint reads one besides `Authorization`.
4. `## Path Parameters`, `## Query Parameters`, `## Body Parameters`, each only when it has fields. `projectId` is not listed. Upload fields go in the Body Parameters list with type `file` or `file[]`; how to encode them goes in a `## File Uploads` section after it.
5. **Behaviour sections**, optional, with specific names: `## Blocks`, `## Spaces`, `## Deleted and Removed Comments`.
6. `## Response`: the status when it isn't `200`, what comes back, and a link to the data model. Show a JSON example whenever the body is anything other than one bare record. Use `<ResponseField>` for fields that aren't in a data model.
7. `## Error Responses`: an `<AccordionGroup>` with one `<Accordion title="Entity Not Found — 404">` per error. Each says when it happens, then shows the JSON. List every code this endpoint can return, except the [shared errors](/v8/api-reference/getting-started#shared-errors): unreadable requests, a refused browser origin, the rate limit in the facts table, the plain-text `401` and `403` for a missing or bad token, a service key that isn't this project's (`auth/invalid-service-key`, or `auth/server-error` when it can't be checked), a field in the wrong place (`body-not-allowed`, `wrong-location`), a bad, unknown or pending-deletion project, the monthly API-call quota, the monthly active users limit on a request with a user's token or `actingUserId`, a missing bundle named in the facts table, and the `500`. These do get an entry, because only some endpoints answer them: `auth/elevated-auth-required`, `<area>/user-token-required`, the acting-user codes, `project/quota-reached` for stored records, file storage, or the monthly active users limit on the sign-in endpoints (sign-up, sign-in, external sign-in, token refresh), and any other `project/*` code, such as `project/plan-required`. A bundle needed only for part of the endpoint, such as `files-images` for uploads, does get an entry. Order: 400s first, then by status.
8. `## See Also`: the matching hook, Node function and JS function where they exist, then related endpoints.

Sign-in row wording (generated):

| Rule in code | Text |
|---|---|
| required | Required: a user token or a service key |
| user token only | Required: a user token. Service keys are refused |
| service key only | Required: a service key |
| optional | Optional: a user token, a service key, or neither |
| none | None |

A route with a special rule adds one sentence after that text. Bundle with nothing required: `None`. No limit: `None`.

### Acting user

`actingUserId` is the last field of its section. Start with the sentence that fits, then add what is particular to this endpoint:

- A key must name a user: "Service key only, and required with one: the user this request acts as."
- A key may leave it out: "Service key only: the user this request acts as. Without it, …" and say what happens.

Then: "A user token always acts as its own user and must not send it."

### Pagination

Page-numbered lists document `page` and `limit` with the default and the maximum, and show the real envelope:

```json
{
  "data": [],
  "pagination": { "page": 1, "pageSize": 20, "totalPages": 3, "totalItems": 45, "hasMore": true }
}
```

Cursor lists document `cursor` and `limit`, show their own envelope, and say what to send for the next page.

## Hook page (strict)

Path: `hooks/<area>/use-<name>.mdx`. Frontmatter: `title`, `description`, `icon`.

1. **Facts table** (generated), first thing in the body:

   ```md
   | Import | `import { useCreateComment } from "@sublay/react-js"` |
   |---|---|
   | **Also in** | `@sublay/react-native`, `@sublay/expo` |
   | **Bundle** | [`comments`](/v8/bundles), [`entities`](/v8/bundles) |
   | **Endpoint** | [`POST /comments`](/v8/api-reference/comments/create-comment) |
   ```

   A hook that calls nothing has `None` as its endpoint. A hook that only reads a provider names the provider in place of endpoints: `| **Provider** | [CommentSectionProvider](/v8/sdk/comments/comment-section) |`.

2. `## Overview`: what it does, when to use it and when to use a sibling instead, and whether the user must be signed in.
3. `## Usage Example`: one complete component.
4. `## Parameters`. The first line says where they go when it isn't the hook itself: "Passed to the returned function, as one object."
5. `## Returns`. With more than about ten fields, group them under `###` headings. When a returned function takes an object, list its inputs as bullets in that field's text.
6. `## Error Codes`, when callers need to branch on them: a table of code and meaning, linking to the endpoint for the rest.
7. `## Notes` or specific behaviour sections, optional.
8. `## See Also`.

By kind:

- **Action hook**, returns a function: `Returns` gives what the function resolves to.
- **List hook**, holds a list: `Returns` covers the list, `loading`, `error`, `hasMore`, `loadMore`, `refetch` and each setter. `Overview` says what triggers a reload.
- **State hook**, reads a provider or manages one thing: `Parameters` is left out when there are none. `Returns` lists every field, even when a guide explains them too. Where the fields are typed as possibly undefined, say so once, and give them defaults in the example so it compiles.

## Node and JS module page (strict per function)

Path: `node-sdk/<module>.mdx`, `js-sdk/<module>.mdx`. A short introduction says what the module covers and its bundle. Then one block per function, separated by `---`, in the order create, fetch, update, delete, then the rest. Larger modules may group blocks under `##` headings.

Each `### functionName` block:

1. One or two sentences on what it does.
2. `**Endpoint:** [`POST /comments`](/v8/api-reference/comments/create-comment)` (generated).
3. A call example.
4. One `<ParamField>` per input, in the same order as the endpoint page.
5. `**Returns:** `Promise<Comment>`` and what is in it.
6. `**Errors:**` the codes a caller is likely to handle, when there are any; the endpoint page has the full list.

Node pages say what happens without `actingUserId`. JS pages don't mention it. Both SDKs reject with the HTTP client's error, with the code at `error.response.data.code`; each `overview` page explains this once, and examples that branch on a code show it.

## Component pages (strict per page)

One folder per component under `components/components/<name>/`:

| Page | Sections, in order |
|---|---|
| `overview` | Opening paragraph (what it is, when to use it, bundles needed), Key Features, Platform Support, Styling Variants, Required Dependencies, See Also |
| `installation` | Prerequisites, Installation Command, What Gets Installed, Using the Component, Switching Styling Variants, Troubleshooting (optional), See Also |
| `props-api` | Component Import, Props Interface, Required Props, Optional Props, Usage Examples, See Also |
| `features`, `file-structure`, `customization`, `integration-examples` | Free, ending in See Also |

Where exactly one of several props is needed, say so under Required Props. The file tree lives in `file-structure`; `installation` links to it. Claim only what the component's own code does.

## Data model page (light)

An opening paragraph that names the bundle, `## Properties` as a table of property, type and description, then sections for what needs explaining, then `## See Also`. Say when each optional property is present. A page with several records has one properties table per record.

## Guide (light)

An opening paragraph saying what the reader will be able to do, sections in the order the work is done, complete examples with correct imports, then `## See Also`. Provider guides also list every prop of the provider. The hook's own page has the full list of returned values; the guide links to it and explains only what the task needs. Context hooks return possibly undefined values, so examples use defaults and `?.()`.

## Before finishing a change

1. Check each statement against the code, not against another page.
2. Update every page that states the same fact: endpoint, hook, Node and JS function, data model, guide.
3. Run the docs checker.
