import { useCallback } from "react";
import { includeParam } from "../../../utils/includeParam";
import type { FilesIncludeParam } from "../../../interfaces/models/File";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { useUser } from "../../user";
import type { ConnectionRow } from "../../../interfaces/models/Connection";
import { PaginatedResponse } from "../../../interfaces/PaginatedResponse";
import { SublayError } from "../../../errors/SublayError";
import { withoutUnset } from "../../../utils/queryParams";

export interface FetchSentPendingConnectionsParams {
  page?: number | null;
  limit?: number | null;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useFetchSentPendingConnections(): (props?: FetchSentPendingConnectionsParams) => Promise<PaginatedResponse<ConnectionRow>> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { user } = useUser();

  const fetchSentPendingConnections = useCallback(
    async (
      props: FetchSentPendingConnectionsParams = {}
    ): Promise<PaginatedResponse<ConnectionRow>> => {
      const { page, limit, include } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!user) {
        throw new SublayError("No user is logged in");
      }

      const response = await axios.get<PaginatedResponse<ConnectionRow>>(
        `/${projectId}/connections/pending/sent`,
        {
          params: withoutUnset({ page, limit, include: includeParam(include) }),
        }
      );

      return response.data;
    },
    [axios, projectId, user]
  );

  return fetchSentPendingConnections;
}

export default useFetchSentPendingConnections;