import { SublayHttpClient } from "../../core/client";

export interface UnreadCountResponse {
  totalUnread: number;
  unreadConversationCount: number;
}

export async function fetchUnreadCount(
  client: SublayHttpClient
): Promise<UnreadCountResponse> {
  const response = await client.projectInstance.get<UnreadCountResponse>(
    "/chat/conversations/unread-count"
  );
  return response.data;
}
