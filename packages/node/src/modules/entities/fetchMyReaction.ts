import { SublayHttpClient } from "../../core/client";
import { ReactionType } from "../../interfaces/Reaction";

export interface FetchMyEntityReactionProps {
  entityId: string;
  actingUserId: string;
}

export interface FetchMyEntityReactionResponse {
  reactionType: ReactionType | null;
}

export async function fetchMyReaction(
  client: SublayHttpClient,
  data: FetchMyEntityReactionProps
): Promise<FetchMyEntityReactionResponse> {
  const { entityId, actingUserId } = data;
  const response = await client.projectInstance.get<FetchMyEntityReactionResponse>(
    `/entities/${entityId}/reactions/me`,
    { params: { actingUserId } }
  );
  return response.data;
}
