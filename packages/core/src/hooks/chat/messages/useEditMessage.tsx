import { useCallback } from "react";
import { useSublayDispatch } from "../../../store/hooks";
import { upsertMessage } from "../../../store/slices/chatSlice";
import { SentChatMessage } from "../../../interfaces/models/ChatMessage";
import { GifData } from "../../../interfaces/models/Comment";
import { Mention } from "../../../interfaces/models/Mention";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { handleError } from "../../../utils/handleError";
import { SublayError, toSublayError } from "../../../errors/SublayError";

export interface EditMessageParams {
  conversationId: string;
  messageId: string;
  /**
   * `null` (or an empty string) removes the text. The message must still have
   * text, a GIF or a file.
   */
  content?: string | null;
  gif?: GifData | null;
  mentions?: Mention[];
  metadata?: Record<string, any>;
}

/**
 * Edits a message. The hook always asks for `files`, so the updated message
 * comes back with its files and the avatars of its sender and of the message
 * it quotes, like the loaded copy it replaces.
 */
function useEditMessage(): (params: EditMessageParams) => Promise<SentChatMessage> {
  const dispatch = useSublayDispatch();
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const edit = useCallback(
    async ({
      conversationId,
      messageId,
      content,
      gif,
      mentions,
      metadata,
    }: EditMessageParams): Promise<SentChatMessage> => {
      if (!projectId) throw new SublayError("No projectId available.");

      try {
        const response = await axios.patch(
          `/${projectId}/chat/conversations/${conversationId}/messages/${messageId}`,
          { content, gif, mentions, metadata, include: ["files"] }
        );
        const updated = response.data as SentChatMessage;
        dispatch(upsertMessage(updated));
        return updated;
      } catch (err) {
        handleError(err, "Failed to edit message");
        throw toSublayError(err);
      }
    },
    [projectId, axios, dispatch]
  );

  return edit;
}

export default useEditMessage;
