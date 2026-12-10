import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeParam } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { UserSummary } from "../../interfaces/models/User";
import { SpaceReputationUserParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";

export interface FetchUserSuggestionsProps extends SpaceReputationUserParams {
  query: string;
  /**
   * `"files"` (the default) adds each suggested user's `avatarFile` (`null`
   * when none or without the files-images bundle), so suggestions can show
   * uploaded avatars. Pass `[]` to leave it out.
   */
  include?: FilesIncludeParam;
}

function useFetchUserSuggestions(): (props: FetchUserSuggestionsProps) => Promise<UserSummary[]> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const fetchUserSuggestions = useCallback(
    async ({ query, spaceReputation, include = "files" }: FetchUserSuggestionsProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const params: Record<string, any> = {
        query,
        ...buildSpaceReputationParams({ spaceReputation }),
      };
      const includeValue = includeParam(include);
      if (includeValue !== undefined) params.include = includeValue;

      // The server answers `{ data: UserSummary[] }`; the hook returns the array.
      const response = await axios.get<{ data: UserSummary[] }>(
        `/${projectId}/users/suggestions`,
        { params }
      );

      return response.data.data;
    },
    [axios, projectId]
  );

  return fetchUserSuggestions;
}

export default useFetchUserSuggestions;
