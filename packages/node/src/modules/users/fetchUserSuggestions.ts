import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { UserSummary } from "../../interfaces/User";
import { SpaceReputationUserParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchUserSuggestionsProps extends SpaceReputationUserParams {
  query: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  /**
   * Read as this user (service key only): the response is exactly what their
   * own access token would get, with their block rules applied. Omit it for
   * the anonymous view.
   */
  actingUserId?: string;
}

export interface FetchUserSuggestionsResponse {
  data: UserSummary[];
}

export async function fetchUserSuggestions(
  client: SublayHttpClient,
  data: FetchUserSuggestionsProps
): Promise<FetchUserSuggestionsResponse> {
  const { spaceReputation, ...rest } =
    data;
  const response = await client.projectInstance.get<FetchUserSuggestionsResponse>(
    "/users/suggestions",
    {
      params: {
        ...rest,
        include: serializeInclude(rest.include),
        ...buildSpaceReputationParams({ spaceReputation }),
      },
    }
  );
  return response.data;
}
