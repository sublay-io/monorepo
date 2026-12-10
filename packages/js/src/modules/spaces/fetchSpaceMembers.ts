import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { SpaceMembersResponse } from "../../interfaces/SpaceMember";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchSpaceMembersProps extends SpaceReputationContextParams {
  spaceId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  page?: number;
  limit?: number;
  role?: "admin" | "moderator" | "member";
  status?: "pending" | "active" | "banned" | "rejected";
}

export async function fetchSpaceMembers(
  client: SublayHttpClient,
  data: FetchSpaceMembersProps
): Promise<SpaceMembersResponse> {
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
  const response = await client.projectInstance.get<SpaceMembersResponse>(
    `/spaces/${spaceId}/members`,
    { params }
  );
  return response.data;
}
