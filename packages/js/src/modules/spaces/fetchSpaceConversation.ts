import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";

export interface FetchSpaceConversationProps {
  spaceId: string;
}

export async function fetchSpaceConversation(
  client: SublayHttpClient,
  data: FetchSpaceConversationProps
): Promise<Conversation> {
  const { spaceId } = data;
  const response = await client.projectInstance.get<Conversation>(
    `/spaces/${spaceId}/conversation`
  );
  return response.data;
}
