import { useCallback } from "react";
import { buildSearchParams } from "../../../utils/searchParams";
import useProject from "../../projects/useProject";
import type { FollowRow } from "../../../interfaces/models/Follow";
import { PaginatedResponse } from "../../../interfaces/PaginatedResponse";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import { SpaceReputationUserParams } from "../../../interfaces/SpaceReputation";
import { UserSearchParams } from "../../../interfaces/UserSearch";
import { buildSpaceReputationParams } from "../../../utils/spaceReputationParams";
import { SublayError } from "../../../errors/SublayError";
import { withoutUnset } from "../../../utils/queryParams";

export interface FetchFollowingByUserIdParams
  extends SpaceReputationUserParams,
    UserSearchParams {
  userId: string;
  page?: number | null;
  limit?: number | null;
}

function useFetchFollowingByUserId(): (params: FetchFollowingByUserIdParams) => Promise<PaginatedResponse<FollowRow>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchFollowingByUserId = useCallback(
    async ({ userId, page, limit, query, searchFields, spaceReputation }: FetchFollowingByUserIdParams) => {
      if (!userId) {
        throw new SublayError("No userId provided.");
      }

      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const params: Record<string, any> = withoutUnset({
        page,
        limit,
        ...buildSearchParams(query, searchFields),
        ...buildSpaceReputationParams({ spaceReputation }),
      });

      const response = await axios.get<PaginatedResponse<FollowRow>>(
        `/${projectId}/users/${userId}/following`,
        {
          params,
        }
      );

      return response.data;
    },
    [axios, projectId]
  );

  return fetchFollowingByUserId;
}

export default useFetchFollowingByUserId;
