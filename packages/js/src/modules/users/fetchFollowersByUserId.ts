import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { FollowRow } from "../../interfaces/Follow";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationUserParams } from "../../interfaces/SpaceReputation";
import { UserSearchParams } from "../../interfaces/UserSearch";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchFollowersByUserIdProps
  extends SpaceReputationUserParams,
    UserSearchParams {
  userId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  page?: number;
  limit?: number;
}

/** Each row is a follow whose `user` is the follower. */
export async function fetchFollowersByUserId(
  client: SublayHttpClient,
  data: FetchFollowersByUserIdProps
): Promise<PaginatedResponse<FollowRow>> {
  const {
    userId,
    spaceReputation,
    ...rest
  } = data;
  const params = {
    ...rest,
    include: serializeInclude(rest.include),
    ...buildSpaceReputationParams({ spaceReputation }),
  };
  const response = await client.projectInstance.get<
    PaginatedResponse<FollowRow>
  >(`/users/${userId}/followers`, { params });
  return response.data;
}
