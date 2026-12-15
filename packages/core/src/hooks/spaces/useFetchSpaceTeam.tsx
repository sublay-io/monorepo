import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeParam } from "../../utils/includeParam";
import useProject from "../projects/useProject";
import { SpaceTeamResponse } from "../../interfaces/models/SpaceMember";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";

export interface FetchSpaceTeamProps extends SpaceReputationContextParams {
  spaceId: string;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

// Fetches all admins and moderators of a space (no pagination). Returns the
// server body, `{ data }`.
function useFetchSpaceTeam(): (props: FetchSpaceTeamProps) => Promise<SpaceTeamResponse> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchSpaceTeam = useCallback(
    async ({ spaceId, spaceReputation, include }: FetchSpaceTeamProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      const url = `/${projectId}/spaces/${spaceId}/team`;

      const params: Record<string, any> = {
        ...buildSpaceReputationParams({ spaceReputation }),
      };
      const includeValue = includeParam(include);
      if (includeValue !== undefined) params.include = includeValue;

      const response = await axios.get<SpaceTeamResponse>(url, {
        params,
      });

      return response.data;
    },
    [projectId, axios]
  );

  return fetchSpaceTeam;
}

export default useFetchSpaceTeam;
