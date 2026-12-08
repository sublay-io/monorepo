import { SublayHttpClient } from "../../core/client";
import { ModerationResponse } from "./moderateSpaceEntity";

export interface ModerateSpaceCommentProps {
  spaceId: string;
  commentId: string;
  action: "approve" | "remove";
  /**
   * Why it was moderated, up to 1000 characters; stored as the content's
   * `moderationReason`, which its author and moderators can see. `null` (or
   * an empty string) for no reason.
   */
  moderationReason?: string | null;
}

export async function moderateSpaceComment(
  client: SublayHttpClient,
  data: ModerateSpaceCommentProps
): Promise<ModerationResponse> {
  const { spaceId, commentId, ...body } = data;
  const response = await client.projectInstance.patch<ModerationResponse>(
    `/spaces/${spaceId}/comments/${commentId}/moderation`,
    body
  );
  return response.data;
}
