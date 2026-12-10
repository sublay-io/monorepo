import { useCallback } from "react";
import { withInclude } from "../../../utils/includeParam";
import type { FilesIncludeParam } from "../../../interfaces/models/File";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { useUser } from "../../user";
import type { ConnectionRow } from "../../../interfaces/models/Connection";
import { SublayError } from "../../../errors/SublayError";

export interface DeclineConnectionProps {
  connectionId: string;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useDeclineConnection(): (props: DeclineConnectionProps) => Promise<ConnectionRow> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { user } = useUser();

  const declineConnection = useCallback(
    async (props: DeclineConnectionProps): Promise<ConnectionRow> => {
      const { connectionId, include } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!user) {
        throw new SublayError("No user is logged in");
      }

      if (!connectionId) {
        throw new SublayError("No connection ID was provided");
      }

      // The row from the receiver's (caller's) side: `user` is the requester.
      const response = await axios.post<ConnectionRow>(
        `/${projectId}/connections/${connectionId}/decline`,
        withInclude({}, include)
      );

      return response.data;
    },
    [axios, projectId, user]
  );

  return declineConnection;
}

export default useDeclineConnection;