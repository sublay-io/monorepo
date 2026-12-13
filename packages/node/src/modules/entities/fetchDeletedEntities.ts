import { SublayHttpClient } from "../../core/client";
import { DeletedEntityIncludeParam, Entity } from "../../interfaces/Entity";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";

export interface FetchDeletedEntitiesProps {
  /**
   * The user whose soft-deleted entities to list. Left out: the app-owned
   * (no author) soft-deleted entities.
   */
  actingUserId?: string;
  page?: number;
  limit?: number;
  include?: DeletedEntityIncludeParam;
}

/**
 * Lists soft-deleted entities, newest deletion first: the named user's own,
 * or the app-owned ones when no user is named.
 */
export async function fetchDeletedEntities(
  client: SublayHttpClient,
  data: FetchDeletedEntitiesProps = {}
): Promise<PaginatedResponse<Entity>> {
  const response = await client.projectInstance.get<PaginatedResponse<Entity>>(
    "/entities/deleted",
    {
      params: {
        ...data,
        include: Array.isArray(data.include)
          ? data.include.join(",")
          : data.include,
      },
    }
  );
  return response.data;
}
