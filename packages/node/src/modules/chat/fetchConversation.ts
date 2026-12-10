import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";

export interface FetchConversationProps {
  conversationId: string;
  /** `"files"` adds the file records to the response: the conversation's `avatarFile`. */
  include?: FilesIncludeParam;
  /** The user to act as (must be a member). Service key required to name a user. */
  actingUserId: string;
}

export async function fetchConversation(
  client: SublayHttpClient,
  data: FetchConversationProps
): Promise<Conversation> {
  const { conversationId, actingUserId, include } = data;
  const response = await client.projectInstance.get<Conversation>(
    `/chat/conversations/${conversationId}`,
    { params: { actingUserId, include: serializeInclude(include) } }
  );
  return response.data;
}
