import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";

export interface RemoveEntityReactionProps {
  entityId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  actingUserId: string;
}

export async function removeReaction(
  client: SublayHttpClient,
  data: RemoveEntityReactionProps
): Promise<Entity> {
  const { entityId, actingUserId, include } = data;
  // The server returns the updated entity, as `actingUserId` sees it.
  const response = await client.projectInstance.delete<Entity>(
    `/entities/${entityId}/reactions`,
    { params: { actingUserId, include: serializeInclude(include) } }
  );
  return response.data;
}
