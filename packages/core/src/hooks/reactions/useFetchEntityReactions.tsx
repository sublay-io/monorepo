import { useCallback } from "react";
import { Reaction, ReactionType } from "../../interfaces/models/Reaction";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";
import { withoutUnset } from "../../utils/queryParams";

export interface FetchEntityReactionsProps extends SpaceReputationContextParams {
  entityId: string;
  /** Page number (1-indexed). Left out or `null`: `1`. */
  page?: number | null;
  /** Page size. Left out or `null`: `20`. */
  limit?: number | null;
  reactionType?: ReactionType | null;
  /** Left out or `null`: `"desc"` (newest first). */
  sortDir?: "asc" | "desc" | null;
}

function useFetchEntityReactions(): (props: FetchEntityReactionsProps) => Promise<PaginatedResponse<Reaction>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchEntityReactions = useCallback(
    async (props: FetchEntityReactionsProps): Promise<PaginatedResponse<Reaction>> => {
      const { entityId, page, limit, reactionType, sortDir, spaceReputation } = props;

      if (page === 0) {
        throw new SublayError("Can't fetch reactions with page 0");
      }

      if (limit === 0) {
        throw new SublayError("Can't fetch with limit 0");
      }

      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!entityId) {
        throw new SublayError("No entity ID provided");
      }

      const params: Record<string, any> = withoutUnset({
        page,
        limit,
        reactionType,
        sortDir,
        ...buildSpaceReputationParams({ spaceReputation }),
      });

      const response = await axios.get<PaginatedResponse<Reaction>>(
        `/${projectId}/entities/${entityId}/reactions`,
        { params }
      );

      return response.data;
    },
    [axios, projectId]
  );

  return fetchEntityReactions;
}

export default useFetchEntityReactions;
