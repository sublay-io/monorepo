import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { FollowStatus } from "../../interfaces/Follow";

export interface FetchFollowStatusProps {
  /** The user whose follow relationship is being checked (the target). */
  userId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  /** The user whose perspective the status is from. */
  actingUserId: string;
}

/**
 * GET /users/:userId/follow — `{ isFollowing }`, plus the follow row (`user` =
 * `:userId`) when the follow exists.
 */
export async function fetchFollowStatus(
  client: SublayHttpClient,
  data: FetchFollowStatusProps
): Promise<FollowStatus> {
  const { userId, actingUserId, include } = data;
  const response = await client.projectInstance.get<FollowStatus>(
    `/users/${userId}/follow`,
    { params: { actingUserId, include: serializeInclude(include) } }
  );
  return response.data;
}
