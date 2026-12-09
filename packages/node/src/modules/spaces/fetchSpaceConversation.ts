import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";

export interface FetchSpaceConversationProps {
  spaceId: string;
  /**
   * The user to act as. Must be a (non-banned) member of the space — the call
   * fetches-or-creates the space conversation and joins this user to it.
   * Service key required to name a user.
   */
  actingUserId: string;
}

export async function fetchSpaceConversation(
  client: SublayHttpClient,
  data: FetchSpaceConversationProps
): Promise<Conversation> {
  const { spaceId, actingUserId } = data;
  const response = await client.projectInstance.get<Conversation>(
    `/spaces/${spaceId}/conversation`,
    { params: { actingUserId } }
  );
  return response.data;
}
