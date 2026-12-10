import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";
import { ReactionType } from "../../interfaces/Reaction";

export interface AddEntityReactionProps {
  entityId: string;
  reactionType: ReactionType;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
}

export async function addReaction(
  client: SublayHttpClient,
  data: AddEntityReactionProps
): Promise<Entity> {
  const { entityId, reactionType, include } = data;
  const response = await client.projectInstance.post<Entity>(
    `/entities/${entityId}/reactions`,
    { reactionType, include }
  );
  return response.data;
}
