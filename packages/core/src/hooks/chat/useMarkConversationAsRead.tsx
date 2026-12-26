import { useCallback } from "react";
import { useSublayDispatch } from "../../store/hooks";
import { clearUnread } from "../../store/slices/chatSlice";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { SublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";

export interface UseMarkConversationAsReadProps {
  conversationId: string;
}

/**
 * Marks a conversation as read up to a message. `ConversationProvider` (and
 * `useConversationData`) call it as the newest loaded message changes; call it
 * yourself to mark a conversation read without them. Advances the server-side
 * lastReadAt to the given message's createdAt and resets the local unread
 * count to 0 immediately (optimistic clear).
 *
 * Rejects with a `SublayError` when the request fails; the local clear stays
 * (the user has read the messages). Refused before anything changes: no
 * `conversationId` → `sdk/not-loaded`, no `messageId` → `sdk/invalid-input`.
 */
function useMarkConversationAsRead({
  conversationId,
}: UseMarkConversationAsReadProps): ({ messageId }: { messageId: string }) => Promise<void> {
  const dispatch = useSublayDispatch();
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const mark = useCallback(
    async ({ messageId }: { messageId: string }): Promise<void> => {
      if (!projectId) {
        throw new SublayError("No project specified");
      }
      if (!conversationId) {
        throw sdkError(SDK_ERROR_CODES.notLoaded, "[Sublay] mark: no conversationId.");
      }
      if (!messageId) {
        throw sdkError(SDK_ERROR_CODES.invalidInput, "[Sublay] mark: no messageId.");
      }

      // Clear unread count locally for immediate UI update. It stays on a
      // failure: the user has read the messages, and restoring a snapshot
      // would wipe unread counts that live updates added meanwhile.
      dispatch(clearUnread(conversationId));

      await axios.post(
        `/${projectId}/chat/conversations/${conversationId}/read`,
        { messageId }
      );
    },
    [projectId, conversationId, axios, dispatch]
  );

  return mark;
}

export default useMarkConversationAsRead;
