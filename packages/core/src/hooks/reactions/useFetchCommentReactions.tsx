import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeParam } from "../../utils/includeParam";
import { Reaction, ReactionType } from "../../interfaces/models/Reaction";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";
import { withoutUnset } from "../../utils/queryParams";

export interface FetchCommentReactionsProps extends SpaceReputationContextParams {
  commentId: string;
  /** Page number (1-indexed). Left out or `null`: `1`. */
  page?: number | null;
  /** Page size. Left out or `null`: `20`. */
  limit?: number | null;
  reactionType?: ReactionType | null;
  /** Left out or `null`: `"desc"` (newest first). */
  sortDir?: "asc" | "desc" | null;
  /** `"files"` adds each reacting user's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useFetchCommentReactions(): (props: FetchCommentReactionsProps) => Promise<PaginatedResponse<Reaction>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchCommentReactions = useCallback(
    async (props: FetchCommentReactionsProps): Promise<PaginatedResponse<Reaction>> => {
      const { commentId, page, limit, reactionType, sortDir, spaceReputation, include } = props;

      if (page === 0) {
        throw new SublayError("Can't fetch reactions with page 0");
      }

      if (limit === 0) {
        throw new SublayError("Can't fetch with limit 0");
      }

      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!commentId) {
        throw new SublayError("No comment ID provided");
      }

      const params: Record<string, any> = withoutUnset({
        page,
        limit,
        reactionType,
        sortDir,
        include: includeParam(include),
        ...buildSpaceReputationParams({ spaceReputation }),
      });

      const response = await axios.get<PaginatedResponse<Reaction>>(
        `/${projectId}/comments/${commentId}/reactions`,
        { params }
      );

      return response.data;
    },
    [axios, projectId]
  );

  return fetchCommentReactions;
}

export default useFetchCommentReactions;
