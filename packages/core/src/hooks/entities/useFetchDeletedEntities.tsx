import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { DeletedEntityIncludeParam, Entity } from "../../interfaces/models/Entity";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import { SublayError } from "../../errors/SublayError";

export interface FetchDeletedEntitiesProps {
  page?: number | null;
  limit?: number | null;
  include?: DeletedEntityIncludeParam | null;
}

/**
 * Fetches one page of the signed-in user's soft-deleted entities, newest
 * deletion first. For a list that keeps its pages, use
 * `useFetchDeletedEntitiesWrapper`.
 */
function useFetchDeletedEntities(): (
  params?: FetchDeletedEntitiesProps
) => Promise<PaginatedResponse<Entity>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchDeletedEntities = useCallback(
    async (params?: FetchDeletedEntitiesProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const queryParams: Record<string, any> = {};

      if (params?.page != null) queryParams.page = params.page;
      if (params?.limit != null) queryParams.limit = params.limit;

      if (params?.include) {
        queryParams.include = Array.isArray(params.include)
          ? params.include.join(",")
          : params.include;
      }

      const response = await axios.get<PaginatedResponse<Entity>>(
        `/${projectId}/entities/deleted`,
        { params: queryParams }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchDeletedEntities;
}

export default useFetchDeletedEntities;
