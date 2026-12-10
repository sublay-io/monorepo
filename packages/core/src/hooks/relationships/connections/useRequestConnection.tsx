import { useCallback } from "react";
import type { FilesIncludeParam } from "../../../interfaces/models/File";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import type { ConnectionRequestParams, ConnectionRow } from "../../../interfaces/models/Connection";
import { SublayError } from "../../../errors/SublayError";
import { withoutNulls } from "../../../utils/uploads";
import { withInclude } from "../../../utils/includeParam";

/**
 * Request a connection with `userId`. Answers 201 with the new pending row,
 * or 200 with the existing row when the signed-in user's request is still
 * pending or the two are already connected (the stored message is kept, and
 * `userId` isn't notified again). A request `userId` already sent the
 * signed-in user, pending or declined by them, is a 409
 * `connection/request-received` whose body carries that row as `connection`.
 */
export type RequestConnectionProps = ConnectionRequestParams & {
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
};

function useRequestConnection(): (props: RequestConnectionProps) => Promise<ConnectionRow> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const requestConnection = useCallback(
    async (props: RequestConnectionProps): Promise<ConnectionRow> => {
      const { userId, message, include } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!userId) {
        throw new SublayError("No user ID was provided");
      }

      // `user` on the returned row is the receiver; `type` is "sent".
      const response = await axios.post<ConnectionRow>(
        `/${projectId}/users/${userId}/connection`,
        // On a create a `null` field means the same as leaving it out.
        withInclude(withoutNulls({ message }), include)
      );

      return response.data;
    },
    [axios, projectId]
  );

  return requestConnection;
}

export default useRequestConnection;