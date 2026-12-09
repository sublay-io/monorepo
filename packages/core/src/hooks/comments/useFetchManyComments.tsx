import { useCallback } from "react";
import type { WithOneWaySortDir } from "../../interfaces/OneWaySortParams";
import { sendableSortDir } from "../../helpers/oneWaySorts";
import {
  CommentReplySortByOptions,
  CommentsSortByOptions,
} from "../../interfaces/CommentsSortByOptions";
import {
  Comment,
  CommentThreadIncludeParam,
} from "../../interfaces/models/Comment";
import { ReactionType } from "../../interfaces/models/Reaction";
import { CursorPaginatedResponse } from "../../interfaces/PaginatedResponse";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";

interface FetchManyCommentsBaseProps extends SpaceReputationContextParams {
  /** Sort for the level being fetched. Server default: `"createdAt"`. */
  sortBy?: CommentsSortByOptions;
  /** Applies to every sort. Server default: `"desc"`. */
  sortDir?: "asc" | "desc";
  /** With `sortBy: "top"` only: rank by the raw count of this reaction (server default `"upvote"`). */
  sortByReaction?: ReactionType;
  /** How many comments at the level being fetched (server default 10, max 100). */
  limit?: number;
  /** `pagination.nextCursor` from the previous response; omit for the first page. */
  cursor?: string | null;
  include?: CommentThreadIncludeParam;
  /** Levels of replies to nest under each returned comment (0–5, server default 0). */
  replyDepth?: number;
  /** Replies per comment in the nested levels only (≥ 1, server default 3). */
  replyLimit?: number;
  /**
   * Sort for the nested levels. Independent of the level's sort: left out,
   * replies are oldest first (`createdAt` asc). `replySortByReaction` only
   * with `replySortBy: "top"`.
   */
  replySortBy?: CommentReplySortByOptions;
  replySortDir?: "asc" | "desc";
  replySortByReaction?: ReactionType;
}

/**
 * A thread fetch (`GET /comments`): `entityId` → that entity's top-level
 * comments; `parentCommentId` (alone — the parent decides the entity) → a comment's
 * direct replies. Exactly one of the two, and no `sortDir` with
 * `sortBy: "controversial"`. A user's comment history is
 * `useFetchCommentsByUserId`.
 */
export type FetchManyCommentsProps =
  | WithOneWaySortDir<
      FetchManyCommentsBaseProps & { entityId: string; parentCommentId?: null }
    >
  | WithOneWaySortDir<
      FetchManyCommentsBaseProps & { parentCommentId: string; entityId?: null }
    >;

function useFetchManyComments(): (
  props: FetchManyCommentsProps,
) => Promise<CursorPaginatedResponse<Comment>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchComments = useCallback(
    async (
      props: FetchManyCommentsProps,
    ): Promise<CursorPaginatedResponse<Comment>> => {
      const {
        entityId,
        parentCommentId,
        sortBy,
        sortDir,
        sortByReaction,
        cursor,
        limit,
        include,
        replyDepth,
        replyLimit,
        replySortBy,
        replySortDir,
        replySortByReaction,
        spaceReputation,
      } = props;

      if (!entityId && !parentCommentId) {
        throw new SublayError("Fetching comments requires an entityId or a parentCommentId");
      }

      if (limit === 0) {
        throw new SublayError("Can't fetch with limit 0");
      }

      if (!projectId) {
        throw new SublayError("No project specified");
      }

      const params: Record<string, any> = {
        ...buildSpaceReputationParams({ spaceReputation }),
      };

      if (entityId) params.entityId = entityId;
      if (parentCommentId) params.parentCommentId = parentCommentId;
      if (sortBy) params.sortBy = sortBy;
      // The server refuses sortDir / replySortDir with controversial.
      const sendSortDir = sendableSortDir(sortBy, sortDir);
      if (sendSortDir) params.sortDir = sendSortDir;
      if (sortByReaction) params.sortByReaction = sortByReaction;
      if (limit !== undefined) params.limit = limit;
      if (cursor) params.cursor = cursor;
      if (replyDepth !== undefined) params.replyDepth = replyDepth;
      if (replyLimit !== undefined) params.replyLimit = replyLimit;
      if (replySortBy) params.replySortBy = replySortBy;
      // The reply sort doesn't follow the level's: left out, it is createdAt.
      const sendReplySortDir = sendableSortDir(replySortBy ?? "createdAt", replySortDir);
      if (sendReplySortDir) params.replySortDir = sendReplySortDir;
      if (replySortByReaction) params.replySortByReaction = replySortByReaction;

      if (include && include.length > 0) {
        params.include = Array.isArray(include) ? include.join(",") : include;
      }

      const response = await axios.get<CursorPaginatedResponse<Comment>>(
        `/${projectId}/comments`,
        {
          params,
        },
      );
      return response.data;
    },
    [projectId, axios],
  );

  return fetchComments;
}

export default useFetchManyComments;
