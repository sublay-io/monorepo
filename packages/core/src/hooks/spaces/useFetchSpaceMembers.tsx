import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeParam } from "../../utils/includeParam";
import useProject from "../projects/useProject";
import {
  SpaceMembersResponse,
  SpaceMemberRole,
  SpaceMemberStatus,
} from "../../interfaces/models/SpaceMember";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";
import { withoutUnset } from "../../utils/queryParams";

export interface FetchSpaceMembersProps extends SpaceReputationContextParams {
  spaceId: string;
  page?: number | null;
  limit?: number | null;
  role?: SpaceMemberRole | null;
  status?: SpaceMemberStatus | null;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useFetchSpaceMembers(): (props: FetchSpaceMembersProps) => Promise<SpaceMembersResponse> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchSpaceMembers = useCallback(
    async ({ spaceId, page, limit, role, status, spaceReputation, include }: FetchSpaceMembersProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      const params: Record<string, any> = withoutUnset({
        page,
        limit,
        role,
        status,
        include: includeParam(include),
        ...buildSpaceReputationParams({ spaceReputation }),
      });

      const response = await axios.get<SpaceMembersResponse>(
        `/${projectId}/spaces/${spaceId}/members`,
        { params }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchSpaceMembers;
}

export default useFetchSpaceMembers;
