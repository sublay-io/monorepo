import { SublayHttpClient } from "../../core/client";
import { ConversationMember } from "../../interfaces/ConversationMember";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchConversationMembersProps extends SpaceReputationContextParams {
  conversationId: string;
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
  const params = {
    ...rest,
    ...buildSpaceReputationParams({ spaceReputation }),
  };
  const response = await client.projectInstance.get<
    PaginatedResponse<ConversationMember>
  >(`/chat/conversations/${conversationId}/members`, { params });
  return response.data;
}
