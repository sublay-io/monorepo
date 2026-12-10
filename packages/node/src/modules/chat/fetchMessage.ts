import { serializeInclude } from "../../core/includeParam";
import { SublayHttpClient } from "../../core/client";
import {
  ChatMessage,
  ChatMessageIncludeParam,
} from "../../interfaces/ChatMessage";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchMessageProps extends SpaceReputationContextParams {
  conversationId: string;
  messageId: string;
  /** The user to act as (must be a member). Service key required to name a user. */
  actingUserId: string;
  /**
   * Associations to populate: `"files"` adds the message's files, its
   * sender's `avatarFile` and the quoted message's files and sender avatar;
   * `"grants"` attaches the message's reputation-grant summary.
   */
  include?: ChatMessageIncludeParam;
}

export async function fetchMessage(
  client: SublayHttpClient,
  data: FetchMessageProps
): Promise<ChatMessage> {
  const {
    conversationId,
    messageId,
    spaceReputation,
    ...rest
  } = data;
  const response = await client.projectInstance.get<ChatMessage>(
    `/chat/conversations/${conversationId}/messages/${messageId}`,
    {
      params: {
        ...rest,
        include: serializeInclude(rest.include),
        ...buildSpaceReputationParams({ spaceReputation }),
      },
    }
  );
  return response.data;
}
