import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Comment } from "../../interfaces/Comment";

export interface RemoveCommentReactionProps {
  commentId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
}

export async function removeReaction(
  client: SublayHttpClient,
  data: RemoveCommentReactionProps
): Promise<Comment> {
  const { commentId, include } = data;
  // The server returns the full populated comment (mirrors entity removeReaction).
  const response = await client.projectInstance.delete<Comment>(
    `/comments/${commentId}/reactions`,
    { params: { include: serializeInclude(include) } }
  );
  return response.data;
}
