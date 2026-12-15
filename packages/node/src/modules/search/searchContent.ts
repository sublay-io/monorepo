import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";
import { Comment } from "../../interfaces/Comment";
import { ChatMessage } from "../../interfaces/ChatMessage";
import { UserSummary } from "../../interfaces/User";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface SearchContentProps extends SpaceReputationContextParams {
  query: string;
  /** `"files"` adds the file records to the response: each result's own `files` and its author's `avatarFile`. */
  include?: FilesIncludeParam;
  sourceTypes?: ("entity" | "comment" | "message")[];
  spaceId?: string;
  /**
   * With a `spaceId`, also search every space nested under it (children,
   * grandchildren — the whole subtree, any depth). Ignored without a `spaceId`.
   * Defaults to false (exact-space search).
   */
  includeChildSpaces?: boolean;
  conversationId?: string;
  limit?: number;
  /**
   * The user to search as: the result is exactly what their own access token
   * would get (their chats, their blocks, the moderation details they may
   * see). Without it, the anonymous view: no chat messages, no block
   * filtering, no comment moderation details.
   */
  actingUserId?: string;
}

/**
 * A chat message as content search returns it: the stored message and its
 * sender (a user summary), without the reactions, grants and quoted message
 * the chat reads attach. Its `files` come with `include: "files"`.
 */
export type ContentSearchChatMessage = Omit<
  ChatMessage,
  "user" | "quotedMessage" | "reactionCounts" | "userReactions" | "grants"
> & {
  user: UserSummary | null; // null when the sender's account has been deleted
};

/** One search hit, most similar first. `record`'s type follows `sourceType`. */
export type ContentSearchResult =
  | { sourceType: "entity"; similarity: number; record: Entity }
  | { sourceType: "comment"; similarity: number; record: Comment }
  | { sourceType: "message"; similarity: number; record: ContentSearchChatMessage };

export interface SearchContentResponse {
  data: ContentSearchResult[];
}

export async function searchContent(
  client: SublayHttpClient,
  data: SearchContentProps
): Promise<SearchContentResponse> {
  const { spaceReputation, ...body } =
    data;
  // Every field goes in the body on a POST, the space-reputation options too.
  const response = await client.projectInstance.post<SearchContentResponse>("/search/content", {
    ...body,
    ...buildSpaceReputationParams({ spaceReputation }),
  });
  return response.data;
}
