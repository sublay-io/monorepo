import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";

export interface FetchConversationProps {
  conversationId: string;
  /** The user to act as (must be a member). Service key required to name a user. */
  actingUserId: string;
}

export async function fetchConversation(
  client: SublayHttpClient,
  data: FetchConversationProps
): Promise<Conversation> {
  const { conversationId, actingUserId } = data;
  const response = await client.projectInstance.get<Conversation>(
    `/chat/conversations/${conversationId}`,
    { params: { actingUserId } }
  );
  return response.data;
}
