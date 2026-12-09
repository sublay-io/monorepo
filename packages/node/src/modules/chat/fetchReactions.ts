import { SublayHttpClient } from "../../core/client";
import { UserSummary } from "../../interfaces/User";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";
import { PaginationMetadata } from "../../interfaces/IPaginatedResponse";

export interface FetchMessageReactionsProps extends SpaceReputationContextParams {
  conversationId: string;
  messageId: string;
  /** The reaction emoji to list reactors for (required). */
  emoji: string;
  /** The user to act as (must be a member). Service key required to name a user. */
  actingUserId: string;
  page?: number;
  limit?: number;
  /** By when each reaction was added. Left out: `"desc"` (newest first). */
  sortDir?: "asc" | "desc";
}

export interface MessageReaction {
  emoji: string;
  user: UserSummary;
  createdAt: string;
}

export interface FetchMessageReactionsResponse {
  data: MessageReaction[];
  pagination: PaginationMetadata;
}

export async function fetchReactions(
  client: SublayHttpClient,
  data: FetchMessageReactionsProps
): Promise<FetchMessageReactionsResponse> {
  const {
    conversationId,
    messageId,
    spaceReputation,
    ...rest
  } = data;
  const response = await client.projectInstance.get<FetchMessageReactionsResponse>(
    `/chat/conversations/${conversationId}/messages/${messageId}/reactions`,
    {
      params: {
        ...rest,
        ...buildSpaceReputationParams({ spaceReputation }),
      },
    }
  );
  return response.data;
}
