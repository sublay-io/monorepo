import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";

export interface FetchConversationProps {
  conversationId: string;
  /** `"files"` adds the file records to the response: the conversation's `avatarFile`. */
  include?: FilesIncludeParam;
}

export async function fetchConversation(
  client: SublayHttpClient,
  data: FetchConversationProps
): Promise<Conversation> {
  const { conversationId, include } = data;
  const response = await client.projectInstance.get<Conversation>(
    `/chat/conversations/${conversationId}`,
    { params: { include: serializeInclude(include) } }
  );
  return response.data;
}
