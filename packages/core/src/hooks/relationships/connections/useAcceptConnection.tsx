import { useCallback } from "react";
import { withInclude } from "../../../utils/includeParam";
import type { FilesIncludeParam } from "../../../interfaces/models/File";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { useUser } from "../../user";
import type { ConnectionRow } from "../../../interfaces/models/Connection";
import { SublayError } from "../../../errors/SublayError";

export interface AcceptConnectionProps {
  connectionId: string;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useAcceptConnection(): (props: AcceptConnectionProps) => Promise<ConnectionRow> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { user } = useUser();

  const acceptConnection = useCallback(
    async (props: AcceptConnectionProps): Promise<ConnectionRow> => {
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
        `/${projectId}/connections/${connectionId}/accept`,
        withInclude({}, include)
      );

      return response.data;
    },
    [axios, projectId, user]
  );

  return acceptConnection;
}

export default useAcceptConnection;