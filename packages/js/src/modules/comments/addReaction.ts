import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { ReactionType } from "../../interfaces/Reaction";
import { Comment } from "../../interfaces/Comment";

export interface AddCommentReactionProps {
  commentId: string;
  reactionType: ReactionType;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
}

export async function addReaction(
  client: SublayHttpClient,
  data: AddCommentReactionProps
): Promise<Comment> {
  const { commentId, reactionType, include } = data;
  // The server returns the full populated comment (mirrors entity addReaction).
  const response = await client.projectInstance.post<Comment>(
    `/comments/${commentId}/reactions`,
    { reactionType, include }
  );
  return response.data;
}
