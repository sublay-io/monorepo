import { SublayHttpClient } from "../../core/client";
import { ReactionType } from "../../interfaces/Reaction";

export interface FetchMyCommentReactionProps {
  commentId: string;
  actingUserId: string;
}

export interface FetchMyCommentReactionResponse {
  reactionType: ReactionType | null;
}

export async function fetchMyReaction(
  client: SublayHttpClient,
  data: FetchMyCommentReactionProps
): Promise<FetchMyCommentReactionResponse> {
  const { commentId, actingUserId } = data;
  const response =
    await client.projectInstance.get<FetchMyCommentReactionResponse>(
      `/comments/${commentId}/reactions/me`,
      { params: { actingUserId } }
    );
  return response.data;
}
