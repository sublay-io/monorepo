import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { ConversationMember } from "../../interfaces/ConversationMember";

export interface AddMemberProps {
  conversationId: string;
  /** `"files"` adds the file records to the response: the member's `user.avatarFile`. */
  include?: FilesIncludeParam;
  /** The member to add (the target). */
  userId: string;
  /** The acting caller (must be a group admin). Service key required to name a user. */
  actingUserId: string;
}

export async function addMember(
  client: SublayHttpClient,
  data: AddMemberProps
): Promise<ConversationMember> {
  const { conversationId, userId, actingUserId, include } = data;
  const response = await client.projectInstance.post<ConversationMember>(
    `/chat/conversations/${conversationId}/members`,
    { userId, actingUserId, include }
  );
  return response.data;
}
