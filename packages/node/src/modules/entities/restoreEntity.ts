import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";

export interface RestoreEntityProps {
  entityId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /**
   * The user this restore acts as. Required when the entity has an author:
   * name the author, and the request runs exactly as their own access
   * token's. Omit it only for an app-owned entity (no author).
   */
  actingUserId?: string;
}

/**
 * Restores a soft-deleted entity: the entity, its comments, its files and its
 * author's reputation for creating it come back. Answers 404
 * `entity/not-found` for an entity that isn't soft-deleted, or that was
 * deleted by its author in ghost mode.
 */
export async function restoreEntity(
  client: SublayHttpClient,
  data: RestoreEntityProps
): Promise<Entity> {
  const { entityId, actingUserId, include } = data;
  const response = await client.projectInstance.post<Entity>(
    `/entities/${entityId}/restore`,
    { actingUserId, include }
  );
  return response.data;
}
