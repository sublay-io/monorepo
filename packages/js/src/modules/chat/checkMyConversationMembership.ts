import { SublayHttpClient } from "../../core/client";
import { CheckMyConversationMembershipResponse } from "../../interfaces/ConversationMember";

export interface CheckMyConversationMembershipProps {
  conversationId: string;
}

/**
 * GET /chat/conversations/:conversationId/members/me — the signed-in user's
 * own membership. Anyone who can't see the conversation gets the same
 * 404 `chat/not-found` as reading it, exactly like a missing conversation.
 */
export async function checkMyConversationMembership(
  client: SublayHttpClient,
  data: CheckMyConversationMembershipProps
): Promise<CheckMyConversationMembershipResponse> {
  const { conversationId } = data;
  const response =
    await client.projectInstance.get<CheckMyConversationMembershipResponse>(
      `/chat/conversations/${conversationId}/members/me`
    );
  return response.data;
}
