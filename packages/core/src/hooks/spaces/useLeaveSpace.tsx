import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SublayError } from "../../errors/SublayError";

export interface LeaveSpaceProps {
  spaceId: string;
  /**
   * Also leave every space below this one. Default `false`: only this
   * space's membership is removed.
   */
  includeChildSpaces?: boolean;
}

function useLeaveSpace(): (props: LeaveSpaceProps) => Promise<void> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const leaveSpace = useCallback(
    async ({ spaceId, includeChildSpaces }: LeaveSpaceProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      const url = `/${projectId}/spaces/${spaceId}/members/me`;
      if (includeChildSpaces === undefined) {
        await axios.delete(url);
      } else {
        await axios.delete(url, { params: { includeChildSpaces } });
      }
    },
    [projectId]
  );

  return leaveSpace;
}

export default useLeaveSpace;
