import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";
import { appendField, appendFields, appendFile, nullsAsBlank } from "../../core/multipart";
import type { ImageSlotUpload } from "../../interfaces/ImageProcessing";

export interface UpdateConversationProps {
  conversationId: string;
  /** `"files"` adds the file records to the response: the conversation's `avatarFile`. */
  include?: FilesIncludeParam;
  /** `null` (or an empty string) clears it. */
  name?: string | null;
  /** `null` (or an empty string) clears it. */
  description?: string | null;
  /**
   * New avatar image. When present the request is sent as `multipart/form-data`
   * and the server processes the image per `options`, replacing the old avatar.
   */
  avatarFile?: ImageSlotUpload;
  /**
   * Files to remove: the conversation's `avatarFileId` (no other id is
   * accepted). Removing it clears the avatar. Works with or without a new
   * avatar in the same request.
   */
  removeFileIds?: string[];
  /** Space conversations only: who may post. */
  postingPermission?: "members" | "team";
}

export async function updateConversation(
  client: SublayHttpClient,
  data: UpdateConversationProps
): Promise<Conversation> {
  const { conversationId, avatarFile, ...body } = data;
  const path = `/chat/conversations/${conversationId}`;

  if (avatarFile) {
    const formData = new FormData();
    appendFile(formData, "avatarFile", avatarFile.file, { fallback: "avatar" });
    appendField(formData, "avatarFile.options", avatarFile.options);
    // A `null` field goes as `""`, which the server reads as "no value".
    appendFields(formData, nullsAsBlank(body));

    const response = await client.projectInstance.patch<Conversation>(path, formData);
    return response.data;
  }

  const response = await client.projectInstance.patch<Conversation>(path, body);
  return response.data;
}
