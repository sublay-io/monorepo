import { SublayHttpClient } from "../../core/client";
import type { WithOneWaySortDir } from "../../interfaces/OneWaySortParams";
import {
  Comment,
  CommentReplySortBy,
  CommentsSortBy,
  CommentThreadIncludeParam,
} from "../../interfaces/Comment";
import { ReactionType } from "../../interfaces/Reaction";
import { CursorPaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";
import { reactionForTopSort } from "../../core/filterParams";

interface FetchManyCommentsBaseProps extends SpaceReputationContextParams {
  /** How many comments at the level being fetched (server default 10, max 100). */
  limit?: number;
  /**
   * `pagination.nextCursor` from the previous response, passed as returned;
   * omit it (or pass `null`) for the first page.
   */
  cursor?: string | null;
  /** Sort for the level being fetched (server default "createdAt"). */
  sortBy?: CommentsSortBy;
  /** For "createdAt" and "top"; not accepted with "controversial" (server default "desc"). */
  sortDir?: "asc" | "desc";
  /** With `sortBy: "top"` only: rank by this reaction's raw count (server default "upvote"). Not sent with any other sort. */
  sortByReaction?: ReactionType;
  include?: CommentThreadIncludeParam;
  /** Levels of replies to nest under each returned comment (0–5, server default 0). */
  replyDepth?: number;
  /** Replies per comment in the nested levels only (≥ 1, server default 3). */
  replyLimit?: number;
  /**
   * Sort for the nested levels. Independent of the level's sort: left out,
   * replies are oldest first (`createdAt` asc).
   */
  replySortBy?: CommentReplySortBy;
  replySortDir?: "asc" | "desc";
  /** With `replySortBy: "top"` only; not sent with any other reply sort. */
  replySortByReaction?: ReactionType;
  /**
   * List as this user (service key only): the page is exactly what their
   * own access token would get (blocks, hidden posts, moderation details).
   * Omit it for the anonymous view.
   */
  actingUserId?: string;
}

/**
 * A thread fetch (`GET /comments`): `entityId` → that entity's top-level
 * comments; `parentCommentId` (alone — the parent decides the entity) → a comment's
 * direct replies. Exactly one of the two, and no `sortDir` with
 * `sortBy: "controversial"`. A user's comment history is
 * `users.fetchCommentsByUserId`.
 */
export type FetchManyCommentsProps =
  | WithOneWaySortDir<
      FetchManyCommentsBaseProps & { entityId: string; parentCommentId?: null }
    >
  | WithOneWaySortDir<
      FetchManyCommentsBaseProps & { parentCommentId: string; entityId?: null }
    >;

export async function fetchManyComments(
  client: SublayHttpClient,
  data: FetchManyCommentsProps
): Promise<CursorPaginatedResponse<Comment>> {
  const {
    entityId,
    parentCommentId,
    limit,
    cursor,
    sortBy,
    sortDir,
    sortByReaction,
    include,
    replyDepth,
    replyLimit,
    replySortBy,
    replySortDir,
    replySortByReaction,
    actingUserId,
    spaceReputation,
  } = data;
  // Only the thread endpoint's own params are forwarded (no spread), so a
  // stray `page` / `userId` / `sourceId` / `blockedFilter` never reaches it.
  const params: Record<string, unknown> = {
    entityId,
    parentCommentId,
    limit,
    cursor: cursor ?? undefined,
    sortBy,
    sortDir,
    // Each only with its own `top` sort: the server refuses it otherwise.
    sortByReaction: reactionForTopSort(sortBy, sortByReaction),
    include: Array.isArray(include) ? include.join(",") : include,
    replyDepth,
    replyLimit,
    replySortBy,
    // The server refuses replySortDir when the nested sort is controversial
    // (it ranks one way only).
    replySortDir:
      replySortBy === "controversial" ? undefined : replySortDir,
    replySortByReaction: reactionForTopSort(replySortBy, replySortByReaction),
    actingUserId,
    ...buildSpaceReputationParams({ spaceReputation }),
  };
  for (const key of Object.keys(params)) {
    if (params[key] === undefined) delete params[key];
  }
  const response = await client.projectInstance.get<
    CursorPaginatedResponse<Comment>
  >("/comments", { params });
  return response.data;
}
