# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**@sublay/js** is the official framework-agnostic JavaScript SDK for Sublay. It targets browser apps and JS runtimes that don't use React (or don't want the React provider tree). It mirrors the Sublay **v7** server API, authenticated as an **end user** via a bearer token — no React, no Redux, no state management.

- **Package**: `@sublay/js`
- **Version**: 7.9.0 (tracks the v7 server API)
- **Type**: published npm library (CJS + ESM)
- **Only runtime dependency**: `axios`
- **Base URL**: `https://api.sublay.io/v8/{projectId}`

> Sibling SDKs: `@sublay/node` is the server-side SDK (authenticates with a **service key** and may act on behalf of any user). This SDK is its user-token counterpart. The two share the same module/file layout and the `bindModule` pattern, so `@sublay/node` is a useful reference donor — but with one inversion (see **The token is the actor** below).

## Development Commands

```bash
pnpm build          # tsup → dist/ (CJS + ESM + .d.ts)
pnpm build:types    # tsc --noEmit (whole-project type-check; catches errors in
                    # source files tsup's entry-graph-only build never reaches)
pnpm prepare        # build + build:types (runs before publish)
```

Publishing runs from the monorepo root, not this directory: `pnpm js:publish-prod:patch` (or `:minor`) from `main`; beta is `pnpm js:publish-beta:prerelease`, from the `v8` branch only.

Always use a bump-and-publish form (`:patch` / `:minor` for prod, `:prerelease` for beta). The bare `js:publish-prod` / `js:publish-beta` scripts build, test, and publish but never bump the version — and `pnpm publish` silently skips a package whose current version is already on the registry and exits 0, so a bare run without a separate version bump looks like a successful release and ships nothing. The `:patch` / `:minor` variants are just `js:version:{patch,minor} && js:publish-prod`, and beta's `:prerelease` is `js:version:prerelease && js:publish-beta` (from the `v8` branch only — beta has no `:patch`/`:minor`). Use a bare form only when the version was already bumped as a deliberate separate step (`pnpm js:version:patch`).

When verifying changes during development, prefer `npx tsc --noEmit` (read-only) over `pnpm build`, which overwrites `dist/`.

## Architecture

### The client

`SublayClient.init(config)` (in [src/index.ts](src/index.ts)) constructs a `SublayHttpClient` ([src/core/client.ts](src/core/client.ts)) and returns a client whose 14 module namespaces are pre-bound to it.

```ts
const sublay = await SublayClient.init({
  projectId,
  initialTokens?,   // hydrate from a persisted session (SDK-managed mode)
  getToken?,        // providing this switches to host-managed mode
  onAuthChange?,    // notified when the SDK sets/rotates/clears tokens (SDK-managed mode)
});
```

### Two auth modes

- **SDK-managed (default)** — the SDK keeps `accessToken`/`refreshToken` in memory, attaches `Authorization: Bearer` on every request, and fires `onAuthChange` so the host can persist tokens. It refreshes **before** a request when the access token has expired or expires within a minute (endpoints with optional sign-in treat an expired token as signed out, so waiting for a 401/403 isn't enough), and refreshes and retries once on a `401`/`403` with no error `code`; a coded `401`/`403` is surfaced as-is. Every refresh goes through one single-flight `refreshSession()`. When the server refuses the refresh token (401/403 with an `auth/...` code, or 404 `auth/user-not-found`) the SDK clears its tokens (`onAuthChange(null)`) and the request rejects with the refresh's error — unless `init` was given `getSignedToken` (external sign-in): then `recoverWithSignedToken` first asks it for a fresh signed JWT (15 s timeout), exchanges it at `/auth/verify-external-user`, and only signs out when that yields nothing (a different user's session is kept but the request fails); other failures keep the tokens, and an expired token's request still fails rather than going out signed out. `NO_EARLY_REFRESH_PATHS` skips the early refresh for sign-out and request-new-access-token (they carry the refresh token in their body) and for the auth/oauth calls that start a session or need none. No storage is baked in (the SDK must run in any JS runtime), so persistence is the host's job via `onAuthChange` + `initialTokens`.
- **Host-managed** — set when `getToken` is provided. The SDK never stores or refreshes; it reads the current token from `getToken()` on each request, and on a `401`/`403` with no error `code` re-reads it once. An expired token from `getToken` is sent anyway, with one `console.warn` per token. `setTokens`/`clearTokens`/`setAccessToken` are all no-ops in this mode.

An explicit `Authorization` header on a request always wins over both.

**Refresh-token rotation (important):** the v7 server *rotates* the refresh token on every refresh and runs reuse detection — re-sending a spent refresh token destroys the whole session family. So `refreshAccessToken()` and `auth.requestNewAccessToken` must persist the **new** `refreshToken` from the response (via `setTokens`), not just the access token.

### `bindModule` pattern

Every module function is written as `(client: SublayHttpClient, data) => Promise<...>`. At init, `bindModule` partially applies the client so callers write `sublay.entities.fetchEntity({ entityId })` (no client arg). Adding a function = add the file, export it from the module's `index.ts`, and (for a new module) bind it in [src/index.ts](src/index.ts).

### The token is the actor (READ THIS before porting from @sublay/node)

`@sublay/node` is a service-key SDK with no inherent user, so it passes `actingUserId` to tell the server who is acting. This SDK uses a **user token**, so the server derives the actor from the token, and a user token that sends `actingUserId` is refused (`400 <resource>/acting-user-not-allowed`). **When porting a function, DROP `actingUserId`.** `userId` never names the actor on v8; decide per-param by reading the server controller:

- `actingUserId`, or any param that feeds `resolveActingUserId(...)` / `req.userId` (the **actor**) → **drop it**.
- Param is a path `:userId` target, a ban/moderation **target**, or a genuine query **filter** (e.g. "entities by this author") → **keep it**.
- Param the controller never reads → drop it.

Sending `actingUserId` with a user token → `400 <resource>/acting-user-not-allowed`; sending the actor as `userId` → `400 <resource>/unsupported-param` on most routes. This is the single most common porting mistake.

### Mirror the server exactly

The server's zod schemas + controllers are the source of truth (`server/src/v8/controllers/` in the server repo). Expose the server's exact param names (no aliases/renames), drop params the server ignores, and type returns to what the controller actually responds with (`res.json(...)`) — not what a naive port assumed. The `@sublay/node` donor has several wrong return types; verify against the controller, not the donor.

### Multipart uploads

File-bearing requests use `FormData` and the shared helpers in [src/core/multipart.ts](src/core/multipart.ts) (`appendField` / `appendFields` / `appendFile`): object/array fields are JSON-stringified (the server re-parses them), scalars are coerced to strings, `undefined` is skipped. Don't set `Content-Type` manually — axios sets it to `undefined` for a `FormData` body so the browser writes the multipart boundary. Used by every upload: `storage.uploadFile`/`uploadImage` (`file`), the image slots (`avatarFile`/`bannerFile`/`coverFile`) and the record lists (`images`/`files`). No upload sends `<field>.options` (the server refuses it with 400 `<area>/unsupported-param`): image processing is set per project in the dashboard. The folder is one optional top-level `pathParts` (string[], sent as a JSON field) on every upload-taking call, placed under the project's base folder for that kind of upload when the project allows client sub-folders.

### Interfaces

[src/interfaces/](src/interfaces/) holds the response/model types (Entity, Comment, User/AuthUser, Space, Conversation, ChatMessage, Follow (FollowRow), Block (BlockRow), Connection (ConnectionRow/AcceptedConnectionRow), Collection, Reaction, File, ImageProcessing, Report, AppNotification, OAuthIdentity, Mention, Rule, IPaginatedResponse, …), ported from `@sublay/node`. Reuse them; don't invent parallel types. Note `IPaginatedResponse` (`{ data, pagination: { page, pageSize, totalPages, totalItems, hasMore } }`) matches the server's `createPaginatedResponse` helper — but a few endpoints return bespoke shapes (cursor pagination, raw arrays, `{ data, pagination: { ...limit/total } }`), so confirm per endpoint.

## Modules (14 namespaces, `sublay.<module>.<fn>`)

Source under [src/modules/](src/modules/); each folder has one file per function + an `index.ts` barrel.

- **auth** — `signUp`, `signIn`, `signOut`, `requestNewAccessToken`, `verifyExternalUser`, `requestPasswordReset`, `resetPassword`, `changePassword`, `verifyEmail`, `sendVerificationEmail`
- **users** — `fetchUser`, `fetchUserByForeignId`, `fetchUserByUsername`, `fetchUserSuggestions`, `checkUsernameAvailability`, `updateUser` (multipart avatar/banner), `fetchCommentsByUserId` (a user's comment history, cursor-paged), plus the **per-user** graph: `fetchFollowers/FollowingByUserId`, `fetchFollowers/FollowingCountByUserId`, `fetchConnections/ConnectionsCountByUserId`, `createFollow`, `deleteFollow`, `fetchFollowStatus`, `requestConnection`, `fetchConnectionStatus`, `removeConnectionByUserId` (these hit `/users/:userId/*` — an *arbitrary* user)
- **entities** — `createEntity`, `fetchEntity`, `fetchEntityByForeignId`, `fetchEntityByShortId`, `fetchManyEntities` (feeds + filters), `updateEntity`, `deleteEntity`, `fetchDrafts`, `publishDraft`, `restoreEntity` (a soft-deleted entity), `fetchDeletedEntities` (the user's soft-deleted entities), `addReaction`, `removeReaction`, `fetchReactions`, `fetchMyReaction`
- **comments** — `createComment`, `fetchComment`, `fetchCommentByForeignId`, `updateComment`, `deleteComment`, `fetchManyComments`, `addReaction`, `removeReaction`, `fetchReactions`, `fetchMyReaction` (reaction add/remove return the full `Comment`)
- **spaces** (34 fns) — lifecycle, membership/roles, rules, and moderation (`handleSpaceReport` for every report type, message moderation). Member actions take the member's `userId`. The report handler sends no target and no ban target: the server bans the author of the reported content (`ban-user` needs a `banReason`, kept in the ban log; a removal takes an optional `moderationReason`, stored on the removed content). `banMember` takes an optional `banReason` for the space's ban log; entity/comment/message moderation takes an optional `moderationReason`.
- **collections** — `fetchRootCollection`, `fetchSubCollections`, `createNewCollection`, `fetchCollectionEntities`, `addEntityToCollection`, `removeEntityFromCollection`, `updateCollection`, `deleteCollection`
- **follows** / **connections** — the **logged-in user's own** graph (`/follows/*`, `/connections/*`) — distinct from the `/users/:userId/*` functions in the users module
- **appNotifications** — `fetchNotifications`, `fetchUnreadNotificationsCount`, `markNotificationAsRead`, `markAllNotificationsAsRead`
- **reports** — `createReport`, `fetchModeratedReports`
- **search** — `searchContent`, `searchUsers`, `searchSpaces` (return raw arrays of `{ similarity, record }`), and `askContent` — an **SSE async generator** (`for await` it; cancel via `AbortSignal` or `break`). It uses `fetch` (not axios), so it reads the token via `client.getAuthHeader()`, which does the early refresh, but it does NOT get the 401/403 refresh-and-retry.
- **storage** — `uploadFile`, `uploadImage`, `fetchFile`, `deleteFile` (browser `File`/`Blob`), `refreshFileLinks` (fresh signed links by file id: every file link expires at the File's `linksExpireAt`, S#144)
- **oauth** — `authorize`, `linkIdentity` (both: `{ provider, redirectAfterAuth }` → `{ authorizationUrl }`, redirect flow), `fetchIdentities`, `unlinkIdentity`
- **chat** (22 fns) — conversations (incl. **cursor** pagination on `fetchConversations`/`fetchConversationMessages`), members, messages (`sendMessage` supports multipart `files`), reactions, `markAsRead` (`{ messageId }`). Reporting a message is **not** here — use `reports.createReport` with `targetType: "message"`.

## Critical files

- [src/index.ts](src/index.ts) — `SublayClient`, `init`, `bindModule`, module wiring, public type re-exports
- [src/core/client.ts](src/core/client.ts) — `SublayHttpClient`: auth modes, interceptors, refresh+rotation, `getAuthHeader`
- [src/core/multipart.ts](src/core/multipart.ts) — shared `FormData` helpers
- [src/modules/*/index.ts](src/modules/) — per-module barrels
- [src/interfaces/](src/interfaces/) — response/model types

## Conventions

- One function per file; export it from the module `index.ts`.
- `(client, data)` signature; keep the server's exact param names; drop the actor (**The token is the actor**).
- Type returns to the controller's actual response; reuse `src/interfaces/` types.
- TypeScript strict mode; framework-agnostic (no DOM-only assumptions beyond `fetch`/`FormData`, which the build's `lib` provides).
