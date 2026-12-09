import { useCallback } from "react";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { useUser } from "../../user";
import type { BlockRow } from "../../../interfaces/models/Block";
import { PaginatedResponse } from "../../../interfaces/PaginatedResponse";
import { SublayError } from "../../../errors/SublayError";
import { withoutUnset } from "../../../utils/queryParams";

export interface FetchBlockedUsersParams {
  page?: number | null;
  limit?: number | null;
}

function useFetchBlockedUsers(): (props?: FetchBlockedUsersParams) => Promise<PaginatedResponse<BlockRow>> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { user } = useUser();

  const fetchBlockedUsers = useCallback(
    async (
      props: FetchBlockedUsersParams = {}
    ): Promise<PaginatedResponse<BlockRow>> => {
      const { page, limit } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!user) {
        throw new SublayError("No user is logged in");
      }

      const response = await axios.get<PaginatedResponse<BlockRow>>(
        `/${projectId}/blocks`,
        {
          params: withoutUnset({ page, limit }),
        }
      );

      return response.data;
    },
    [axios, projectId, user]
  );

  return fetchBlockedUsers;
}

export default useFetchBlockedUsers;
