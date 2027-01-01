# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is the **@sublay/node** package - the official Node.js SDK for Sublay. It's designed for server-side Node.js environments where React is not available or needed, such as server actions, backend APIs, scheduled jobs, webhooks, and CLI tools.

**Package Name**: @sublay/node
**Version**: 7.12.0
**Type**: Node.js SDK library (published to npm)

## Development Commands

```bash
# Build the package
pnpm build

# Whole-project type-check (tsc --noEmit) - catches errors in source files
# tsup's entry-graph-only build never reaches; emits nothing itself, so it
# can't clobber build's declaration output
pnpm build:types

# Build both (runs before publishing)
pnpm prepare

# Publishing is done from the monorepo root, not this package directory
# (run from /monorepo): pnpm node:publish-prod:patch (main) / pnpm node:publish-beta:prerelease (v8 only)
# Use the :patch (or :minor) form — see "Publishing to npm" below for why.
```

## Core Architecture

### Module Structure

The SDK exposes **19 modules** bound on `SublayClient` (camelCase accessor in
parentheses). Every endpoint is reached with a **service key**; operations that
act on behalf of a user take that user as `actingUserId`, since a service key
has no implicit session user. `userId` only ever names a user the request is
about (a target or a filter).

```
src/
├── core/
│   └── client.ts           # HTTP client with axios instances
├── interfaces/             # TypeScript type definitions (Entity, Comment, User,
│                           #   Collection, Connection, Follow, Report, Space, …)
├── modules/
│   ├── entities/           # client.entities
│   ├── events/             # client.events
│   ├── comments/           # client.comments
│   ├── users/              # client.users (incl. nested follow/connection actions)
│   ├── spaces/             # client.spaces
│   ├── search/             # client.search
│   ├── auth/               # client.auth
│   ├── collections/        # client.collections      (service-key actingUserId)
│   ├── connections/        # client.connections      (service-key actingUserId)
│   ├── follows/            # client.follows          (service-key actingUserId)
│   ├── reports/            # client.reports          (service-key actingUserId)
│   ├── app-notifications/  # client.appNotifications (service-key actingUserId)
│   ├── storage/            # client.storage          (service-key actingUserId)
│   ├── push/               # client.push             (service-key userIds batch)
│   ├── chat/               # client.chat             (service-key actingUserId)
│   ├── reputation/         # client.reputation
│   ├── ai/                 # client.ai
│   ├── workspaces/         # client.workspaces
│   ├── tables-management/  # client.tables           (table management, service-key only)
│   └── tables/             # client.table(name)      (custom-table rows)
└── index.ts                # Main entry point with SublayClient class
```

> **No `oauth` module:** OAuth sign-in is a browser redirect flow with no
> server-to-server use, so the SDK has no functions for it.
>
> The space-scoped chat endpoints (`fetchSpaceConversation`, `moderateSpaceChatMessage`)
> and the one report handler (`handleSpaceReport`, every report type) live on
> **`client.spaces`** (they're `/spaces/...` routes), not on `client.chat`.

### HTTP Client Configuration

The SDK uses three axios instances for different API endpoints:

- **projectInstance**: `https://api.sublay.io/v8/{projectId}` - Main project-scoped API
- **internalInstance**: `https://api.sublay.io/internal` - Internal operations (verification, admin)
- **baseInstance**: `https://api.sublay.io` - Base API endpoint

**Authentication Headers**:
- `Authorization: Bearer {apiKey}`
- `X-Sublay-Project-ID: {projectId}`, on the `/internal` client only. The v8 project client never sends it: v8 reads the project from the URL path and refuses the header (400 `project/wrong-location`).
- `X-Sublay-Internal: true` (for internal operations)

### Initialization Pattern

```typescript
import { SublayClient } from '@sublay/node';

const client = await SublayClient.init({
    projectId: "your-project-id",
    apiKey: "your-api-key",
    isInternal?: boolean  // optional
});

// Automatically verifies credentials on init via /service/verify endpoint
```

## API Modules & Features

`SublayClient` binds **19 modules**. The source of truth is `src/index.ts` (the `bindModule` calls) and each module's `index.ts`. The full public surface and per-function props/returns are documented in `docs/v8/node-sdk/`.

**Acting on behalf of a user**: the SDK authenticates as the project (service key), not as an end user. So user-scoped functions take `actingUserId` — the user the operation is performed as — on every v8 route, in the body or query where the server reads it. `userId` only ever names a user the request is about: a path target (`users.*ByUserId`, the follow/connection/block pairs, `spaces.fetchMutualSpaces`, `workspaces.fetchMutualWorkspaces`), a body target (`chat.createDirectConversation` / `chat.addMember`, event hosts and invites, `workspaces.createWorkspaceInvite`), or the author filter on `entities.fetchManyEntities`. The server answers an old actor `userId` with 400 `<resource>/unsupported-param`. An `actingUserId` that isn't a user in the project gets 404 `<resource>/user-not-found` on every route that takes one; a route that needs an acting user answers a missing one with 400 `<resource>/missing-user-id`. Open reads take an optional `actingUserId` to get exactly that user's view (user profiles, follower/following/connection lists and counts, `fetchCommentsByUserId`, `search.searchUsers`/`searchContent`/`askContent`, the entity and comment reads and reaction lists, the event reads and `fetchEventRsvps`, the space reads, member and team lists and child spaces, `reputation.fetchManyReputationGrants`); without it they return exactly the anonymous view (for `fetchManyReputationGrants`, a signed-in user in no conversation). **The owner acts**: `updateEntity`/`deleteEntity`/`restoreEntity`, `updateComment`/`deleteComment` and `storage.deleteFile` need `actingUserId` naming the author when the record has one (400 `<area>/missing-user-id` without it), and omit it only for an app-owned record. `publishDraft` requires `actingUserId` (typed required), the draft's author: an author-less draft is 404 everywhere on v8. Creates without `actingUserId` (`createEntity`, uploads) make an app-owned record; a draft needs an owner. `createdAt`/`updatedAt` backdating on entity and comment create is a service-key ability, also with `actingUserId`. Routes that need the user's own access token (password change/set, account deletion, OAuth link/identities, push device register/deregister) refuse service keys, so the SDK has no methods for them.

**No `oauth` module**: OAuth sign-in is a browser redirect flow, so the SDK has no functions for it; do not document any.

### 1. Entities Module (17 functions)

Core content objects (posts, articles, products, listings, etc.).

`createEntity`, `fetchEntity`, `fetchEntityByForeignId`, `fetchEntityByShortId`, `fetchManyEntities`, `updateEntity`, `incrementEntityViews`, `deleteEntity`, `fetchDrafts`, `publishDraft`, `restoreEntity`, `fetchDeletedEntities`, `addReaction`, `removeReaction`, `fetchReactions`, `fetchMyReaction`

`restoreEntity` (soft-deleted entity) acts as the owner, like `deleteEntity`: `actingUserId` names the author, omitted only for an app-owned entity. `fetchDeletedEntities` lists the named user's soft-deleted entities; without `actingUserId` it returns the app-owned ones (not an anonymous view). There is no purge: that is dashboard-only.

`fetchManyEntities` supports rich filtering via object-shaped filters: `keywordsFilters`, `metadataFilters` (`includes`/`includesAny`/`doesNotInclude`/`exists`/`doesNotExist`), `titleFilters`, `contentFilters`, `attachmentsFilters`, `locationFilters`; plus `sortBy` (new/hot/top/controversial or `metadata.<prop>`), `sortDir`, `sortType`, `sortByReaction`, `timeFrame`, `userId` (author filter)/`followedOnly`, `include`, pagination.

### 2. Events Module (14 functions)

Event lifecycle, RSVPs, hosts, and invites.

`createEvent`, `fetchEvent`, `fetchManyEvents`, `updateEvent`, `cancelEvent`, `deleteEvent`, `setRsvp`, `withdrawRsvp`, `addHost`, `removeHost`, `addInvite`, `removeInvite`, `fetchInvitees`, `fetchEventRsvps`

`EventType` is `online`/`physical`/`hybrid`; `EventVisibility` is `public`/`members`/`invite`; `RsvpStatus` is `going`/`maybe`/`not_going`. `fetchManyEvents` filters: `timeWindow` (upcoming/ongoing/past) or an explicit `startsAfter`/`startsBefore` range, `spaceId`, `hostId`, `type`, `status` (defaults to `active`), `myRsvp` (requires `actingUserId`), `locationFilters`, `titleFilters`/`descriptionFilters`. `fetchInvitees` (the guest list) is host-only; `fetchEventRsvps` is visible to hosts and, when `guestListVisible` is true, to anyone who can see the event; a service key gets the view of the user it names in `actingUserId`, or the anonymous view.

### 3. Comments Module (10 functions)

`createComment`, `fetchComment`, `fetchCommentByForeignId`, `updateComment`, `deleteComment`, `fetchManyComments`, `addReaction`, `removeReaction`, `fetchReactions`, `fetchMyReaction`

Threaded replies (`parentCommentId`), quote-replies (`referencedCommentId`), GIFs, mentions, reactions, foreign IDs, soft deletes. `fetchManyComments` is the thread fetch (`entityId` → top-level comments, `parentCommentId` → a comment's replies; cursor-paged, opt-in nested replies via `replyDepth`/`replyLimit`); a user's comment history is `users.fetchCommentsByUserId`.

### 4. Users Module (19 functions)

Read/update profiles and query + act on the follow/connection graph.

Profiles: `fetchUser`, `fetchUserByForeignId`, `fetchUserByUsername`, `fetchUserSuggestions`, `checkUsernameAvailability`, `updateUser`

Comment history: `fetchCommentsByUserId` (`GET /users/:userId/comments`, cursor-paged; optional `actingUserId` reads it as that user, omitted = anonymous)

Graph queries (by target user ID): `fetchFollowersByUserId`, `fetchFollowersCountByUserId`, `fetchFollowingByUserId`, `fetchFollowingCountByUserId`, `fetchConnectionsByUserId`, `fetchConnectionsCountByUserId`

Graph actions (nested routes, take `actingUserId` + path `userId`): `createFollow`, `deleteFollow`, `fetchFollowStatus`, `requestConnection`, `fetchConnectionStatus`, `removeConnectionByUserId`

### 5. Collections Module (8 functions)

A user's saved-content collections (replaces the old "lists"). All take `actingUserId`.

`fetchRootCollection`, `fetchSubCollections`, `createNewCollection`, `fetchCollectionEntities`, `addEntityToCollection`, `removeEntityFromCollection`, `updateCollection`, `deleteCollection`

### 6. Follows Module (5 functions)

Read a user's follow graph and remove follows by record ID. All take `actingUserId`.

`fetchFollowing`, `fetchFollowers`, `fetchFollowingCount`, `fetchFollowersCount`, `deleteFollow`

### 7. Connections Module (7 functions)

A user's mutual connections and pending requests. All take `actingUserId`.

`fetchConnections`, `fetchConnectionsCount`, `fetchSentPendingConnections`, `fetchReceivedPendingConnections`, `acceptConnection`, `declineConnection`, `removeConnection`

### 8. Spaces Module (34 functions)

Space lifecycle, membership, moderation, and rules — documented across three pages (`spaces`, `spaces-members`, `spaces-moderation`).

Lifecycle: `createSpace`, `fetchManySpaces`, `fetchSpace`, `fetchSpaceByShortId`, `fetchSpaceBySlug`, `fetchMySpaces`, `checkSlugAvailability`, `updateSpace`, `deleteSpace`, `fetchSpaceBreadcrumb`

Members: `joinSpace`, `leaveSpace`, `checkMyMembership`, `fetchSpaceMembers`, `fetchSpaceTeam`, `updateMemberRole`, `addMember`, `approveMembership`, `declineMembership`, `banMember`, `unbanMember` (member actions take the member's `userId`)

Moderation/rules: `handleSpaceReport` (one handler for entity, comment and chat message reports; takes an `actions` array, the target is read from the report), `moderateSpaceEntity`, `moderateSpaceComment`, `fetchSpaceRules`, `fetchRule`, `createRule`, `updateRule`, `deleteRule`, `reorderRules`

### 9. Search Module (5 functions)

`searchContent`, `searchUsers`, `searchSpaces`, `askContent` (AI Q&A), `matchUsers` (requires `actingUserId`, the user to find matches for). Content/ask take `query`, `sourceTypes`, `spaceId`, `conversationId`, `limit`.

### 10. Reports Module (2 functions)

`createReport` (reporter is `actingUserId`), `fetchModeratedReports` (moderator is `actingUserId`). `ReportStatus`: `pending` | `on-hold` | `escalated` | `dismissed` | `actioned` | `auto-closed`.

### 11. App Notifications Module (4 functions)

`fetchNotifications`, `fetchUnreadNotificationsCount`, `markNotificationAsRead`, `markAllNotificationsAsRead`. All take `actingUserId`.

### 12. Auth Module (10 functions)

`signUp`, `signIn`, `signOut`, `requestNewAccessToken`, `verifyExternalUser`, `verifyAccessToken`, `requestPasswordReset`, `resetPassword`, `verifyEmail`, `sendVerificationEmail`

`verifyAccessToken({ accessToken })` asks Sublay which user an access token belongs to (`{ active: true, user: AuthUser, sessionId, expiresAt }` or `{ active: false, reason }`), with no caching. `sublayAuth(sublay)` (`src/middleware/sublayAuth.ts`, exported from the root) is the Express middleware built on it: sets `req.sublayUser` or answers `401 { error, reason }`; when Sublay can't answer it calls `next(new SublayAuthError(...))`, which keeps only Sublay's status and code (an axios error would carry the service key in `config`). It types its `req`/`res` structurally, so the package needs no `express` dependency.

### 13. Storage Module (5 functions)

File and image uploads, plus read/delete and fresh links. `uploadFile`, `uploadImage`, `fetchFile`,
`deleteFile`, `refreshFileLinks`.

- **Uploads** are multipart (`FormData`); `file` accepts a `Uint8Array` or `Blob`. Content-Type is left
  to axios so the multipart boundary is set correctly — do not hand-set it.
- **`uploadFile`** takes optional `pathParts` (string[], sent as the top-level `pathParts` field;
  a sub-folder under the project's base folder for standalone files, refused when the project turns
  client sub-folders off), `metadata`, and `actingUserId` (owner; omit for an app-owned file).
  Uploads belong to nothing: the server refuses `position` and
  `entityId`/`commentId`/`spaceId`/`eventId` (S#148, S#249).
- **`uploadImage`** takes no image options: how the image is processed (variants, format, quality)
  is set per project in the dashboard. It takes the same optional top-level `pathParts`, plus
  optional `metadata` and `actingUserId`.
- **Inline uploads** (image slots `avatarFile`/`bannerFile`/`coverFile`, lists `images`/`files`) send
  no `<field>.options` either (the server refuses it with 400 `<area>/unsupported-param`); each
  upload-taking call takes one optional top-level `pathParts`.
- **File links expire** (S#144): every `originalPath` / variant `publicPath` is a signed link that
  stops working at the File's `linksExpireAt` (24–48 h after the read). `refreshFileLinks({ fileIds,
  actingUserId? })` (`POST /files/links`, up to 100 ids) returns fresh Files for the ones the viewer
  can see, leaving the rest out. Store file ids, never links.
- **Access model:** `fetchFile` and `refreshFileLinks` answer only files the viewer can see: a file
  attached to a record goes to whoever can read that record (pass `actingUserId` to read as a
  user); without it, a key sees files attached to nothing and those anyone can see. A hidden file
  answers 404 like a missing one. **Delete follows "the owner acts"**: a file with an owner is deleted only as that owner (`actingUserId`
  required, 400 `storage/missing-user-id` without it), an app-owned file only by a key naming nobody.

### 14. Chat Module (22 functions)

Conversations, messages, members, reactions, read state, and reporting.

Conversations: `fetchConversations`, `createDirectConversation`, `createGroupConversation`, `fetchConversation`, `updateConversation`, `deleteConversation`, `fetchUnreadCount`
Members: `fetchConversationMembers`, `addMember`, `removeMember`, `changeMemberRole`, `leaveConversation`, `checkMyConversationMembership`
Messages: `fetchConversationMessages`, `sendMessage`, `fetchMessage`, `editMessage`, `deleteMessage`
(Reporting a message is not a chat fn — use `reports.createReport` with `targetType: "message"`.)
Reactions: `toggleReaction`, `fetchReactions` · Read state: `markAsRead`

- **Acting user — resolve-then-check.** Every call takes the acting user as
  `actingUserId` (`createDirectConversation`, `addMember`, `removeMember`,
  `changeMemberRole` also take the target as `userId`). The server resolves that
  user, then runs the normal membership/role checks against them — so you can only
  act as a genuine member, and admin ops require that user to be a group admin.
- **Cursor pagination.** `fetchConversations` takes the opaque `cursor`
  (`pagination.nextCursor` of the previous page) and returns
  `CursorPaginatedResponse`; `fetchConversationMessages` takes `before`/`after` as message ids
  and returns `{ data, pagination: { hasMore } }`. `fetchConversationMembers` uses offset
  (`PaginatedResponse`).
- **`sendMessage` is multipart when `files` are attached** (object fields
  JSON-stringified, like `storage`); otherwise a JSON body. Don't hand-set
  Content-Type.
- **Space chat lives on `client.spaces`:** `fetchSpaceConversation`,
  `moderateSpaceChatMessage`; chat message reports go through
  `handleSpaceReport`. Both moderation routes require `actingUserId`, held to
  that user's moderator role in the space.

### 15. Push Notifications Module (1 function)

`send` — `{ userIds: string[], title: string, body: string, data?: Record<string, any> }`
plus optional rich-payload fields, each mapped to whichever platform(s) support
it and ignored elsewhere: `sound`, `badge` (iOS), `channelId` (Android),
`priority` (`high`/`normal`), `subtitle` (iOS), `imageUrl`, `tag`, `collapseId`,
`threadId` (iOS), `ttl` (seconds), `mutableContent` (iOS). `imageUrl` works
out-of-the-box on Android/Web; on iOS it also needs a Notification Service
Extension in the app (and auto-sets `mutable-content`). Android sound on 8+ is
owned by the channel, so pair `sound` with a client-created `channelId`. The
SDK forwards the whole body unreshaped — the server zod schema
(`server/src/v8/validation/push-notifications/push-notifications.schema.ts`) is
the source of truth.
Fans a push out across all of the listed users' registered devices (APNs/FCM/Web
Push); returns per-user, per-device results (`{ results: { [userId]: { platform, success, reason? }[] } }`).
Devices for a user with no registered devices come back as an empty array, not
omitted. Capped at 100 `userIds` per call.

## Key Design Patterns

### 1. Foreign ID Integration
All major resources support foreign IDs, allowing you to map your existing system's IDs to Sublay IDs. This enables seamless integration on top of existing platforms.

### 2. Metadata Flexibility
Most resources support custom metadata (64 KB limit) for storing project-specific data without modifying the core schema.

### 3. Geo-Location Support
Entities and users support geo-location data in GeoJSON Point format for location-based features and filtering.

### 4. Soft Deletes
Resources use `deletedAt` timestamps rather than hard deletes, preserving data integrity and allowing for recovery.

### 5. Module Binding
Functions are bound to the HTTP client instance at initialization, providing a clean API: `client.entities.createEntity(data)` instead of passing the client explicitly.

## Usage Example

```typescript
import { SublayClient } from '@sublay/node';

// Initialize client
const client = await SublayClient.init({
    projectId: process.env.SUBLAY_PROJECT_ID,
    apiKey: process.env.SUBLAY_API_KEY
});

// Create an entity
const entity = await client.entities.createEntity({
    foreignId: 'post-123',
    title: 'My First Post',
    content: 'This is the content of my post',
    keywords: ['tutorial', 'nodejs'],
    actingUserId: 'user-456',
    metadata: {
        category: 'technology',
        featured: true
    }
});

// Fetch entities with advanced filtering
const trendingPosts = await client.entities.fetchManyEntities({
    sortBy: 'hot',
    timeFrame: 'week',
    keywordsFilters: { includes: ['nodejs'] },
    limit: 10,
    page: 1
});

// Create a comment
const comment = await client.comments.createComment({
    entityId: entity.id,
    actingUserId: 'user-789',
    content: 'Great post! Thanks for sharing.'
});

// Fetch user
const user = await client.users.fetchUser({
    userId: 'user-456'
});
```

## Build & Publishing

### Build Configuration
- **Build Tool**: tsup
- **Output Formats**: CommonJS and ESM (dual package)
- **Type Declarations**: Generated via TypeScript compiler
- **Target**: ESNext
- **Entry Point**: `src/index.ts`

### Output Structure
```
dist/
├── index.js         # Main CommonJS/ESM bundle
└── index.d.ts       # TypeScript declarations
```

### Publishing to npm
Run from the monorepo root, not this directory:
```bash
pnpm node:publish-beta:prerelease   # beta release (v8 branch only)
pnpm node:publish-prod:patch   # production release
# :minor variants exist too, e.g. pnpm node:publish-prod:minor
```

Always use a bump-and-publish form (`:patch` / `:minor` for prod, `:prerelease` for beta). The bare `node:publish-prod` / `node:publish-beta` scripts build, test, and publish but never bump the version — and `pnpm publish` silently skips a package whose current version is already on the registry and exits 0, so a bare run without a separate version bump looks like a successful release and ships nothing. The `:patch` / `:minor` variants are just `node:version:{patch,minor} && node:publish-prod`, and beta's `:prerelease` is `node:version:prerelease && node:publish-beta` (from the `v8` branch only — beta has no `:patch`/`:minor`). Use a bare form only when the version was already bumped as a deliberate separate step (`pnpm node:version:patch`).

**Package Exports**:
- CommonJS: `dist/index.js`
- ES Modules: `dist/index.js`
- Types: `dist/index.d.ts`

## Use Cases

This SDK is ideal for:

1. **Server-Side Rendering** - Next.js server actions, server components
2. **Backend APIs** - Express, Fastify, Koa backend services
3. **Scheduled Jobs** - Cron jobs, background workers, task queues
4. **CLI Tools** - Command-line utilities for content management
5. **Migration Scripts** - Bulk data operations and imports
6. **Webhooks** - Event handlers for external integrations
7. **Admin Tools** - Moderation dashboards, content management
8. **Edge Functions** - Cloudflare Workers, Vercel Edge Functions

Essentially any Node.js environment where you need to interact with Sublay's social features without a React frontend.

## Technical Details

- **TypeScript**: Strict mode enabled
- **Dependencies**: Only axios for HTTP requests
- **API Version**: Uses v8 API endpoints (`https://api.sublay.io/v8/{projectId}`)
- **Authentication**: Bearer token with project ID header
- **Error Handling**: Axios error responses
- **Type Safety**: Full TypeScript support with exported interfaces

## Important Notes

- This SDK is on **v8** (beta, `8.0.0-beta.1` on the `v8` branch)
- Requires valid project ID and API key from Sublay dashboard
- Credentials are verified on initialization
- All API calls are project-scoped
- Rate limiting applies based on your Sublay plan
