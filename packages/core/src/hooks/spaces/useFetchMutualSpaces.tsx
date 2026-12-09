import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { Space, SpaceIncludeParam } from "../../interfaces/models/Space";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import { SublayError } from "../../errors/SublayError";
import { withoutUnset } from "../../utils/queryParams";
import { MySpacesSortByOptions } from "../../interfaces/SpaceListSortByOptions";

export interface FetchMutualSpacesProps {
  /** The OTHER user — spaces shared with this user are returned. */
  userId: string;
  page?: number | null;
  limit?: number | null;
  include?: SpaceIncludeParam | null;
  /**
   * Left out: `"joinedAt"` (when you joined each space, most recent first).
   * `createdAt`, `alphabetical` and `members` sort by the space.
   */
  sortBy?: MySpacesSortByOptions | null;
  /** Left out: A→Z for `alphabetical`, otherwise newest / most first. */
  sortDir?: "asc" | "desc" | null;
}

function useFetchMutualSpaces(): (
  params: FetchMutualSpacesProps
) => Promise<PaginatedResponse<Space>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchMutualSpaces = useCallback(
    async (params: FetchMutualSpacesProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const { userId, include, ...rest } = params;

      const response = await axios.get<PaginatedResponse<Space>>(
        `/${projectId}/spaces/mutual/${userId}`,
        {
          params: withoutUnset({
            ...rest,
            include: Array.isArray(include) ? include.join(",") : include,
          }),
        }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchMutualSpaces;
}

export default useFetchMutualSpaces;
