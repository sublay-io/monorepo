import { SublayHttpClient } from "../../core/client";
import { ConversationMember } from "../../interfaces/ConversationMember";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchConversationMembersProps extends SpaceReputationContextParams {
  conversationId: string;
  /** The user to act as (must be a member). Service key required to name a user. */
  actingUserId: string;
  page?: number;
  limit?: number;
  role?: "admin" | "member";
}

export async function fetchConversationMembers(
  client: SublayHttpClient,
  data: FetchConversationMembersProps
): Promise<PaginatedResponse<ConversationMember>> {
  const {
    conversationId,
    spaceReputation,
    ...rest
  } = data;
  const response = await client.projectInstance.get<
    PaginatedResponse<ConversationMember>
  >(`/chat/conversations/${conversationId}/members`, {
    params: {
      ...rest,
      ...buildSpaceReputationParams({ spaceReputation }),
    },
  });
  return response.data;
}
