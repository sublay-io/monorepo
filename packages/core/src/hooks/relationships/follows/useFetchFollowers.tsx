import { useCallback } from "react";
import { includeParam } from "../../../utils/includeParam";
import type { FilesIncludeParam } from "../../../interfaces/models/File";
import { buildSearchParams } from "../../../utils/searchParams";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { useUser } from "../../user";
import type { FollowRow } from "../../../interfaces/models/Follow";
import { PaginatedResponse } from "../../../interfaces/PaginatedResponse";
import { SpaceReputationUserParams } from "../../../interfaces/SpaceReputation";
import { UserSearchParams } from "../../../interfaces/UserSearch";
import { buildSpaceReputationParams } from "../../../utils/spaceReputationParams";
import { SublayError } from "../../../errors/SublayError";
import { withoutUnset } from "../../../utils/queryParams";

export interface FetchFollowersParams
  extends SpaceReputationUserParams,
    UserSearchParams {
  page?: number | null;
  limit?: number | null;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useFetchFollowers(): (params?: FetchFollowersParams) => Promise<PaginatedResponse<FollowRow>> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { user } = useUser();

  const fetchFollowers = useCallback(
    async ({ page, limit, query, searchFields, spaceReputation, include }: FetchFollowersParams = {}) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!user) {
        throw new SublayError("No user is logged in.");
      }

      const response = await axios.get<PaginatedResponse<FollowRow>>(
        `/${projectId}/follows/followers`,
        {
          params: withoutUnset({
            page,
            limit,
            include: includeParam(include),
            ...buildSearchParams(query, searchFields),
            ...buildSpaceReputationParams({ spaceReputation }),
          }),
        }
      );

      return response.data;
    },
    [axios, projectId, user]
  );

  return fetchFollowers;
}

export default useFetchFollowers;
