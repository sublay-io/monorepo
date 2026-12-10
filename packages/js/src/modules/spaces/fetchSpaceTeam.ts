import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { SpaceTeamResponse } from "../../interfaces/SpaceMember";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchSpaceTeamProps extends SpaceReputationContextParams {
  spaceId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
}

export async function fetchSpaceTeam(
  client: SublayHttpClient,
  data: FetchSpaceTeamProps
): Promise<SpaceTeamResponse> {
  const {
    spaceId,
    spaceReputation,
    ...rest
  } = data;
  const params = {
    ...rest,
    include: serializeInclude(rest.include),
    ...buildSpaceReputationParams({ spaceReputation }),
  };
  const response = await client.projectInstance.get<SpaceTeamResponse>(
    `/spaces/${spaceId}/team`,
    { params }
  );
  return response.data;
}
