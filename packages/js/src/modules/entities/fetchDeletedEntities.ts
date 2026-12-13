import { SublayHttpClient } from "../../core/client";
import { DeletedEntityIncludeParam, Entity } from "../../interfaces/Entity";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";

export interface FetchDeletedEntitiesProps {
  page?: number;
  limit?: number;
  include?: DeletedEntityIncludeParam;
}

/**
 * Lists the signed-in user's soft-deleted entities, newest deletion first.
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
