import type { FilesIncludeParam } from "../../interfaces/File";
import { serializeInclude } from "../../core/includeParam";
import { SublayHttpClient } from "../../core/client";
import { ConversationMember } from "../../interfaces/ConversationMember";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchConversationMembersProps extends SpaceReputationContextParams {
  conversationId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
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
      include: serializeInclude(rest.include),
      ...buildSpaceReputationParams({ spaceReputation }),
    },
  });
  return response.data;
}
