import { useCallback } from "react";
import type { WithOneWaySortDir } from "../../interfaces/OneWaySortParams";
import { sendableSortDir } from "../../helpers/oneWaySorts";
import { CommentsSortByOptions } from "../../interfaces/CommentsSortByOptions";
import { Comment, CommentIncludeParam } from "../../interfaces/models/Comment";
import { ReactionType } from "../../interfaces/models/Reaction";
import { CursorPaginatedResponse } from "../../interfaces/PaginatedResponse";
import { BlockedFilter } from "../../interfaces/BlockedFilter";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SublayError } from "../../errors/SublayError";

/**
 * A user's comment history (`GET /users/:userId/comments`): flat, at any
 * depth, cursor-paged. Every optional field also takes `null`, meaning "not
 * set": it is left out of the request.
 */
export interface FetchCommentsByUserIdBaseProps extends SpaceReputationContextParams {
  userId: string;
  /** Only comments on this entity. */
  entityId?: string | null;
  /**
   * Only comments on entities from this source, or `"none"` for comments on
   * entities with no source. Left out: any source.
   */
  sourceId?: string | "none" | null;
  /** Server default: `"exclude"`. */
  blockedFilter?: BlockedFilter | null;
  /** Server default: `"createdAt"`. */
  sortBy?: CommentsSortByOptions | null;
  /** For `"createdAt"` and `"top"`; not accepted with `"controversial"`. Server default: `"desc"`. */
  sortDir?: "asc" | "desc" | null;
  /** With `sortBy: "top"` only (server default `"upvote"`); not sent with any other sort. */
  sortByReaction?: ReactionType | null;
  /** Server default 10, max 100. */
  limit?: number | null;
  /** `pagination.nextCursor` from the previous response; omit for the first page. */
  cursor?: string | null;
  include?: CommentIncludeParam | null;
}

/** `sortDir` is not accepted with `sortBy: "controversial"`. */
export type FetchCommentsByUserIdProps = WithOneWaySortDir<FetchCommentsByUserIdBaseProps>;

function useFetchCommentsByUserId(): (
  props: FetchCommentsByUserIdProps,
) => Promise<CursorPaginatedResponse<Comment>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  return useCallback(
    async (
      props: FetchCommentsByUserIdProps,
    ): Promise<CursorPaginatedResponse<Comment>> => {
      const {
        userId,
        entityId,
        sourceId,
        blockedFilter,
        sortBy,
        sortDir,
        sortByReaction,
        limit,
        cursor,
        include,
        spaceReputation,
      } = props;

      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!userId) {
        throw new SublayError("No user ID passed");
      }

      if (limit === 0) {
        throw new SublayError("Can't fetch with limit 0");
      }

      const params: Record<string, any> = {
        ...buildSpaceReputationParams({ spaceReputation }),
      };

      if (entityId) params.entityId = entityId;
      if (sourceId) params.sourceId = sourceId;
      if (blockedFilter) params.blockedFilter = blockedFilter;
      if (sortBy) params.sortBy = sortBy;
      // The server refuses sortDir with controversial.
      const sendSortDir = sendableSortDir(sortBy, sortDir);
      if (sendSortDir) params.sortDir = sendSortDir;
      // The server only accepts sortByReaction with sortBy=top (400 otherwise).
      if (sortByReaction && sortBy === "top") params.sortByReaction = sortByReaction;
      if (limit != null) params.limit = limit;
      if (cursor) params.cursor = cursor;
      if (include && include.length > 0) {
        params.include = Array.isArray(include) ? include.join(",") : include;
      }

      const response = await axios.get<CursorPaginatedResponse<Comment>>(
        `/${projectId}/users/${userId}/comments`,
        { params },
      );
      return response.data;
    },
    [projectId, axios],
  );
}

export default useFetchCommentsByUserId;
