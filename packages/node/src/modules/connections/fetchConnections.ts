import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { AcceptedConnectionRow } from "../../interfaces/Connection";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationUserParams } from "../../interfaces/SpaceReputation";
import { UserSearchParams } from "../../interfaces/UserSearch";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchConnectionsProps
  extends SpaceReputationUserParams,
    UserSearchParams {
  actingUserId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  page?: number;
  limit?: number;
}

/**
 * GET /connections — the caller's accepted connections; each row's `user` is
 * the other user.
 */
export async function fetchConnections(
  client: SublayHttpClient,
  data: FetchConnectionsProps
): Promise<PaginatedResponse<AcceptedConnectionRow>> {
  const {
    spaceReputation,
    ...rest
  } = data;
  const params = {
    ...rest,
    include: serializeInclude(rest.include),
    ...buildSpaceReputationParams({ spaceReputation }),
  };
  const response = await client.projectInstance.get<
    PaginatedResponse<AcceptedConnectionRow>
  >("/connections", { params });
  return response.data;
}
