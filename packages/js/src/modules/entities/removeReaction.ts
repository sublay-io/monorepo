import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";

export interface RemoveEntityReactionProps {
  entityId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
}

export async function removeReaction(
  client: SublayHttpClient,
  data: RemoveEntityReactionProps
): Promise<Entity> {
  const { entityId, include } = data;
  const response = await client.projectInstance.delete<Entity>(
    `/entities/${entityId}/reactions`,
    { params: { include: serializeInclude(include) } }
  );
  return response.data;
}
