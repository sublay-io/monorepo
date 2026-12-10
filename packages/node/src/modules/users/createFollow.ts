import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { FollowRow } from "../../interfaces/Follow";

export interface CreateFollowProps {
  /** The user being followed (the target). */
  userId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  /** The user performing the follow (the follower). */
  actingUserId: string;
}

/**
 * POST /users/:userId/follow — follow `:userId`. Answers 201 with the new
 * follow, or 200 with the existing one when the follow is already there; its
 * `user` is the followed user either way.
 */
export async function createFollow(
  client: SublayHttpClient,
  data: CreateFollowProps
): Promise<FollowRow> {
  const { userId, actingUserId, include } = data;
  const response = await client.projectInstance.post<FollowRow>(
    `/users/${userId}/follow`,
    { actingUserId, include }
  );
  return response.data;
}
