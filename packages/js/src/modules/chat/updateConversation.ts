import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";
import { appendFields, appendFile, nullsAsBlank } from "../../core/multipart";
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
   * New avatar image, replacing the old avatar. When present the request is
   * sent as `multipart/form-data`.
   */
  avatarFile?: ImageSlotUpload;
  /**
   * The sub-folder the uploaded files go in, under the project's base folder
   * for this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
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
    // A `null` field goes as `""`, which the server reads as "no value".
    appendFields(formData, nullsAsBlank(body));

    const response = await client.projectInstance.patch<Conversation>(path, formData);
    return response.data;
  }

  const response = await client.projectInstance.patch<Conversation>(path, body);
  return response.data;
}
