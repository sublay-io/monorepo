import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";

export interface FetchConversationProps {
  conversationId: string;
}

export async function fetchConversation(
  client: SublayHttpClient,
  data: FetchConversationProps
): Promise<Conversation> {
  const { conversationId } = data;
  const response = await client.projectInstance.get<Conversation>(
    `/chat/conversations/${conversationId}`
  );
  return response.data;
}
