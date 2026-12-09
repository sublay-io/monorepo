import { serializeInclude } from "../../core/includeParam";
import { SublayHttpClient } from "../../core/client";
import { User, UserIncludeParam } from "../../interfaces/User";
import { SpaceReputationUserParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchUserProps extends SpaceReputationUserParams {
  userId: string;
  include?: UserIncludeParam;
}

export async function fetchUser(
  client: SublayHttpClient,
  data: FetchUserProps
): Promise<User> {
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
  const response = await client.projectInstance.get<User>(`/users/${userId}`, {
    params,
  });
  return response.data;
}
