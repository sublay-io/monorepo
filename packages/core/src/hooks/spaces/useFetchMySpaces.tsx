import { useCallback } from "react";
import useProject from "../projects/useProject";
import { MySpacesResponse, SpaceIncludeParam } from "../../interfaces/models/Space";
import { SpaceMemberRole } from "../../interfaces/models/SpaceMember";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { MySpacesSortByOptions } from "../../interfaces/SpaceListSortByOptions";
import type { SpaceSearchFields } from "../../interfaces/SpaceSearch";
import { buildSearchParams } from "../../utils/searchParams";
import { withoutUnset } from "../../utils/queryParams";
import { SublayError } from "../../errors/SublayError";

export interface FetchMySpacesProps {
  page?: number | null;
  limit?: number | null;
  status?: "active" | "pending" | "banned" | null;
  role?: SpaceMemberRole | SpaceMemberRole[] | null;
  /**
   * Text search over the user's spaces. Blank or left out: no filter, and
   * `searchFields` is left out with it.
   */
  query?: string | null;
  /** The space field `query` matches. Left out: `slug`, `name` or `description`. */
  searchFields?: SpaceSearchFields | null;
  /** Server default `"joinedAt"` (most recently joined first). */
  sortBy?: MySpacesSortByOptions | null;
  sortDir?: "asc" | "desc" | null;
  include?: SpaceIncludeParam | null;
  /**
   * Narrows the list by where each space sits in the tree:
   * `"none"` returns the user's memberships in top-level spaces only; a space
   * id returns their memberships in that space's direct sub-spaces. `"any"`,
   * left out or `null`: memberships at every level (the default; `null` is
   * never sent). A membership in a sub-space whose parent the user isn't in
   * is not top-level, so `"none"` leaves it out.
   */
  parentSpaceId?: string | "none" | "any" | null;
}

function useFetchMySpaces(): (params?: FetchMySpacesProps) => Promise<MySpacesResponse> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchMySpaces = useCallback(
    async (params: FetchMySpacesProps = {}) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const { include, role, query, searchFields, parentSpaceId, ...rest } = params;

      const response = await axios.get<MySpacesResponse>(
        `/${projectId}/spaces/mine`,
        {
          params: withoutUnset({
            ...rest,
            ...buildSearchParams(query, searchFields),
            include: Array.isArray(include) ? include.join(",") : include,
            role: Array.isArray(role) ? role.join(",") : role,
            // `null` means not set: left out, never turned into "none".
            ...(parentSpaceId != null ? { parentSpaceId } : {}),
          }),
        }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchMySpaces;
}

export default useFetchMySpaces;
