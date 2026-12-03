import { useCallback } from "react";
import useProject from "../../projects/useProject";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import type { CheckMyConversationMembershipResponse } from "../../../interfaces/models/ConversationMember";
import { SublayError } from "../../../errors/SublayError";

export interface CheckMyConversationMembershipProps {
  conversationId: string;
}

/**
 * Read the signed-in user's own membership in a conversation: active members
 * get `{ isMember: true, role, lastReadAt, mutedForever, mutedUntil }`, a user
 * who left or was removed `{ isMember: false, leftAt }`, and a user with no
 * membership yet (a space chat they haven't opened) `{ isMember: false }`.
 * A caller who can't see the conversation gets the same 404 `chat/not-found`
 * as reading it, exactly like a conversation that doesn't exist.
 */
function useCheckMyConversationMembership(): (
  props: CheckMyConversationMembershipProps
) => Promise<CheckMyConversationMembershipResponse> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const checkMyConversationMembership = useCallback(
    async ({ conversationId }: CheckMyConversationMembershipProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!conversationId) {
        throw new SublayError("Please pass a conversationId");
      }

      const response = await axios.get<CheckMyConversationMembershipResponse>(
        `/${projectId}/chat/conversations/${conversationId}/members/me`
      );

      return response.data;
    },
    [projectId, axios]
  );

  return checkMyConversationMembership;
}

export default useCheckMyConversationMembership;
