import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";
import { appendField, appendFields, appendFile, withoutNulls } from "../../core/multipart";
import type { ImageSlotUpload } from "../../interfaces/ImageProcessing";

export interface CreateGroupConversationProps {
  /** `"files"` adds the file records to the response: the conversation's `avatarFile`. */
  include?: FilesIncludeParam;
  /** `null` (or an empty string) for none. */
  name?: string | null;
  /** `null` (or an empty string) for none. */
  description?: string | null;
  /** Member user IDs to add to the group. Defaults to []. */
  memberIds?: string[];
  metadata?: Record<string, any>;
  /**
   * The group's avatar image. When present the request is sent as
   * `multipart/form-data`.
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
}

export async function createGroupConversation(
  client: SublayHttpClient,
  data: CreateGroupConversationProps = {}
): Promise<Conversation> {
  const { avatarFile, ...fields } = data;
  // On a create a `null` field means the same as leaving it out.
  const body = withoutNulls(fields);

  if (avatarFile) {
    const formData = new FormData();
    appendField(formData, "type", "group");
    appendFile(formData, "avatarFile", avatarFile.file, { fallback: "avatar" });
    appendFields(formData, body);

    const response = await client.projectInstance.post<Conversation>(
      "/chat/conversations",
      formData
    );
    return response.data;
  }

  const response = await client.projectInstance.post<Conversation>(
    "/chat/conversations",
    { type: "group", ...body }
  );
  return response.data;
}
