import { useCallback } from "react";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { useUser } from "../../user";
import { SublayError } from "../../../errors/SublayError";

export interface RemoveConnectionByUserIdProps {
  userId: string;
}

function useRemoveConnectionByUserId(): (props: RemoveConnectionByUserIdProps) => Promise<void> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { user } = useUser();

  const removeConnectionByUserId = useCallback(
    async (props: RemoveConnectionByUserIdProps): Promise<void> => {
      const { userId } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!user) {
        throw new SublayError("No user is logged in");
      }

      if (!userId) {
        throw new SublayError("No user ID was provided");
      }

      if (userId === user.id) {
        throw new SublayError("Cannot disconnect from yourself");
      }

      // Withdraws the caller's own request or removes an accepted connection
      // (the row is deleted), answered 204 with no body. A request `userId`
      // sent the caller is only theirs to withdraw: 403 connection/forbidden.
      await axios.delete(`/${projectId}/users/${userId}/connection`);
    },
    [axios, projectId, user]
  );

  return removeConnectionByUserId;
}

export default useRemoveConnectionByUserId;