import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";

export interface RestoreEntityProps {
  entityId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
}

/**
 * Restores one of the signed-in user's soft-deleted entities: the entity, its
 * comments, its files and the reputation for creating it come back. Answers
 * 404 `entity/not-found` for an entity that isn't soft-deleted, or that was
 * deleted in ghost mode.
 */
export async function restoreEntity(
  client: SublayHttpClient,
  data: RestoreEntityProps
): Promise<Entity> {
  const { entityId, include } = data;
  const response = await client.projectInstance.post<Entity>(
    `/entities/${entityId}/restore`,
    { include }
  );
  return response.data;
}
