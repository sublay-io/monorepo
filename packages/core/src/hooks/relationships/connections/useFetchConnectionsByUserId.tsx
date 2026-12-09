import { useCallback } from "react";
import { buildSearchParams } from "../../../utils/searchParams";
import useProject from "../../projects/useProject";
import type { AcceptedConnectionRow } from "../../../interfaces/models/Connection";
import { PaginatedResponse } from "../../../interfaces/PaginatedResponse";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import { SpaceReputationUserParams } from "../../../interfaces/SpaceReputation";
import { UserSearchParams } from "../../../interfaces/UserSearch";
import { buildSpaceReputationParams } from "../../../utils/spaceReputationParams";
import { SublayError } from "../../../errors/SublayError";
import { withoutUnset } from "../../../utils/queryParams";

export interface FetchConnectionsByUserIdParams
  extends SpaceReputationUserParams,
    UserSearchParams {
  userId: string;
  page?: number | null;
  limit?: number | null;
}

function useFetchConnectionsByUserId(): (props: FetchConnectionsByUserIdParams) => Promise<PaginatedResponse<AcceptedConnectionRow>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchConnectionsByUserId = useCallback(
    async (
      props: FetchConnectionsByUserIdParams
    ): Promise<PaginatedResponse<AcceptedConnectionRow>> => {
      const { userId, page, limit, query, searchFields, spaceReputation } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!userId) {
        throw new SublayError("No user ID was provided");
      }

      const params: Record<string, any> = withoutUnset({
        page,
        limit,
        ...buildSearchParams(query, searchFields),
        ...buildSpaceReputationParams({ spaceReputation }),
      });

      const response = await axios.get<PaginatedResponse<AcceptedConnectionRow>>(
        `/${projectId}/users/${userId}/connections`,
        {
          params,
        }
      );

      return response.data;
    },
    [axios, projectId]
  );

  return fetchConnectionsByUserId;
}

export default useFetchConnectionsByUserId;
