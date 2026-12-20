import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Comment } from "../../interfaces/Comment";

export interface UpdateCommentProps {
  /** `"files"` adds the file records to the response: the comment's own files. */
  include?: FilesIncludeParam;
  commentId: string;
  /**
   * New text content. Omit to leave the content untouched. `null` or a blank
   * string clears the text when the comment keeps a GIF, attachments or files;
   * the edit is refused when nothing would remain.
   */
  content?: string | null;
  /** Replaces the comment's metadata wholesale (not merged). */
  metadata?: Record<string, any>;
  /**
   * The user this edit acts as (service key only). Required: name the
   * comment's author, and the request runs exactly as their own access token's.
   */
  actingUserId?: string;
}

export async function updateComment(
  client: SublayHttpClient,
  data: UpdateCommentProps
): Promise<Comment> {
  const { commentId, ...restOfProps } = data;
  const path = `/comments/${commentId}`;
  const response = await client.projectInstance.patch<Comment>(
    path,
    restOfProps
  );
  return response.data;
}
