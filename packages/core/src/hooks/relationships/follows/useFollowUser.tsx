import { useCallback } from "react";
import { withInclude } from "../../../utils/includeParam";
import type { FilesIncludeParam } from "../../../interfaces/models/File";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import type { FollowRow } from "../../../interfaces/models/Follow";
import { SublayError } from "../../../errors/SublayError";

export interface FollowUserProps {
  userId: string;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

/**
 * Follow `userId`. Answers 201 with the new follow, or 200 with the existing
 * one when the signed-in user already follows them.
 */
function useFollowUser(): (props: FollowUserProps) => Promise<FollowRow> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const followUser = useCallback(
    async (props: FollowUserProps) => {
      const { userId, include } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!userId) {
        throw new SublayError("No user ID was provided");
      }

      // `user` on the returned row is the followed user.
      const response = await axios.post<FollowRow>(
        `/${projectId}/users/${userId}/follow`,
        withInclude({}, include)
      );
      return response.data;
    },
    [axios, projectId]
  );

  return followUser;
}

export default useFollowUser;
