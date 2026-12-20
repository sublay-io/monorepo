import { SublayHttpClient } from "../../core/client";

export interface DeleteCommentProps {
  commentId: string;
  /**
   * The user this delete acts as (service key only). Required: name the
   * comment's author, and the delete runs exactly as their own.
   */
  actingUserId?: string;
}

export async function deleteComment(
  client: SublayHttpClient,
  data: DeleteCommentProps
): Promise<void> {
  const { commentId, actingUserId } = data;
  const path = `/comments/${commentId}`;

  const response = await client.projectInstance.delete<void>(path, {
    params: { actingUserId },
  });
  return response.data;
}
