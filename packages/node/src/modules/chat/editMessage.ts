import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { SentChatMessage } from "../../interfaces/ChatMessage";
import { GifData } from "../../interfaces/Comment";
import { Mention } from "../../interfaces/Mention";

export interface EditMessageProps {
  conversationId: string;
  messageId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /** The acting user (must be the message author). Service key required to name a user. */
  actingUserId: string;
  /**
   * `null` (or an empty string) removes the text. The message must still have
   * text, a GIF or a file.
   */
  content?: string | null;
  /** A GIF attachment, or null to clear it. */
  gif?: GifData | null;
  mentions?: Mention[];
  metadata?: Record<string, any>;
}

export async function editMessage(
  client: SublayHttpClient,
  data: EditMessageProps
): Promise<SentChatMessage> {
  const { conversationId, messageId, ...body } = data;
  const response = await client.projectInstance.patch<SentChatMessage>(
    `/chat/conversations/${conversationId}/messages/${messageId}`,
    body
  );
  return response.data;
}
