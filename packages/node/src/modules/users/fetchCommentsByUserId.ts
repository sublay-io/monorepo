import { SublayHttpClient } from "../../core/client";
import type { WithOneWaySortDir } from "../../interfaces/OneWaySortParams";
import {
  Comment,
  CommentIncludeParam,
  CommentsSortBy,
} from "../../interfaces/Comment";
import { ReactionType } from "../../interfaces/Reaction";
import { CursorPaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";
import { reactionForTopSort } from "../../core/filterParams";

export interface FetchCommentsByUserIdBaseProps extends SpaceReputationContextParams {
  userId: string;
  /**
   * Read the history as this user (service key only): the response is exactly
   * what their own access token would get. Their own removed comments, block
   * rules, `blockedFilter`, the `isAuthorBlocked`/`isUnavailable` flags and
   * which moderation details (`moderationReason`, `moderatedById`) they may
   * see all apply from their perspective. Omit it for the anonymous view
   * (no moderation details).
   */
  actingUserId?: string;
  /** Only comments on this entity. */
  entityId?: string;
  /**
   * Only comments on entities from this source, or `"none"` for comments on
   * entities with no source. Left out: any source.
   */
  sourceId?: string | "none";
  /**
   * Comments by users block-edged with the viewer are hidden by default
   * ("exclude"). "include-outbound-blocked" re-includes ONLY the viewer's own
   * outbound-blocked authors; never inbound.
   */
  blockedFilter?: "exclude" | "include-outbound-blocked";
  /** Server default "createdAt". */
  sortBy?: CommentsSortBy;
  /** For "createdAt" and "top"; not accepted with "controversial" (server default "desc"). */
  sortDir?: "asc" | "desc";
  /** With `sortBy: "top"` only (server default "upvote"); not sent with any other sort. */
  sortByReaction?: ReactionType;
  /** Server default 10, max 100. */
  limit?: number;
  /**
   * `pagination.nextCursor` from the previous response, passed as returned;
   * omit it (or pass `null`) for the first page.
   */
  cursor?: string | null;
  include?: CommentIncludeParam;
}

/** `sortDir` is not accepted with `sortBy: "controversial"`. */
export type FetchCommentsByUserIdProps = WithOneWaySortDir<FetchCommentsByUserIdBaseProps>;

/** A user's comment history (`GET /users/:userId/comments`): flat, any depth, cursor-paged. */
export async function fetchCommentsByUserId(
  client: SublayHttpClient,
  data: FetchCommentsByUserIdProps
): Promise<CursorPaginatedResponse<Comment>> {
  const {
    userId,
    include,
    cursor,
    spaceReputation,
    sortByReaction,
    ...rest
  } = data;
  const params = {
    ...rest,
    // Only with sortBy=top: the server refuses it with any other sort.
    sortByReaction: reactionForTopSort(rest.sortBy, sortByReaction),
    // A `null` cursor (the last page's `nextCursor`) is not sent.
    ...(cursor != null ? { cursor } : {}),
    ...(include !== undefined
      ? { include: Array.isArray(include) ? include.join(",") : include }
      : {}),
    ...buildSpaceReputationParams({ spaceReputation }),
  };
  const response = await client.projectInstance.get<
    CursorPaginatedResponse<Comment>
  >(`/users/${userId}/comments`, { params });
  return response.data;
}
