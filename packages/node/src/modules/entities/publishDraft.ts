import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";

export interface PublishDraftProps {
  entityId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /**
   * The user this publish acts as: the draft's author, and the request runs
   * exactly as their own access token's. Required: a draft always has an
   * author (one without is answered as not found, 404), and a service key
   * that names nobody gets 400 `entity/missing-user-id`.
   */
  actingUserId: string;
}

export async function publishDraft(
  client: SublayHttpClient,
  data: PublishDraftProps
): Promise<Entity> {
  const { entityId, actingUserId, include } = data;
  const response = await client.projectInstance.post<Entity>(
    `/entities/${entityId}/publish`,
    { actingUserId, include }
  );
  return response.data;
}
