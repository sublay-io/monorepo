import { useCallback } from "react";
import { withInclude } from "../../../utils/includeParam";
import type { FilesIncludeParam } from "../../../interfaces/models/File";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import type { BlockRow } from "../../../interfaces/models/Block";
import { SublayError } from "../../../errors/SublayError";

export interface BlockUserProps {
  userId: string;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useBlockUser(): (props: BlockUserProps) => Promise<BlockRow> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const blockUser = useCallback(
    async (props: BlockUserProps) => {
      const { userId, include } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!userId) {
        throw new SublayError("No user ID was provided");
      }

      // 201 for a new block, 200 when already blocking; `user` on the
      // returned row is the blocked user.
      const response = await axios.post<BlockRow>(
        `/${projectId}/users/${userId}/block`,
        withInclude({}, include)
      );
      return response.data;
    },
    [axios, projectId]
  );

  return blockUser;
}

export default useBlockUser;
