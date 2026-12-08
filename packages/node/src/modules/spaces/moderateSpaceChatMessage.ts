import { SublayHttpClient } from "../../core/client";

export interface ModerateSpaceChatMessageProps {
  spaceId: string;
  messageId: string;
  /** Chat messages are never held for approval, so `"remove"` is the only action. */
  action: "remove";
  /**
   * Why the message was removed, stored as the message's
   * `moderationReason`, which its author and moderators can see. Trimmed; at
   * most 1000 characters. `null` (or an empty string) for no reason.
   */
  moderationReason?: string | null;
  /**
   * The user this request acts as. The request has exactly that user's
   * permissions in the space and is recorded as theirs. Required.
   */
  actingUserId: string;
}

export interface ModerateSpaceChatMessageResponse {
  // null for a message its author deleted and nobody removed: it takes no
  // moderation change, so the response carries its existing status.
  moderationStatus: "removed" | null;
}

export async function moderateSpaceChatMessage(
  client: SublayHttpClient,
  data: ModerateSpaceChatMessageProps
): Promise<ModerateSpaceChatMessageResponse> {
  const { spaceId, messageId, ...body } = data;
  const response = await client.projectInstance.patch<ModerateSpaceChatMessageResponse>(
    `/spaces/${spaceId}/chat/messages/${messageId}/moderation`,
    body
  );
  return response.data;
}
