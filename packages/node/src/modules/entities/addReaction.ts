import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { ReactionType } from "../../interfaces/Reaction";
import { Entity } from "../../interfaces/Entity";

export interface AddEntityReactionProps {
  entityId: string;
  reactionType: ReactionType;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  actingUserId: string;
}

export async function addReaction(
  client: SublayHttpClient,
  data: AddEntityReactionProps
): Promise<Entity> {
  const { entityId, reactionType, actingUserId, include } = data;
  // The server returns the updated entity, as `actingUserId` sees it.
  const response = await client.projectInstance.post<Entity>(
    `/entities/${entityId}/reactions`,
    { reactionType, actingUserId, include }
  );
  return response.data;
}
