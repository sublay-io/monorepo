import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";
import {
  appendFields,
  appendImageSlot,
  withoutNulls,
  type ImageSlotUpload,
} from "../../core/formData";

export interface CreateGroupConversationProps {
  /** `"files"` adds the file records to the response: the conversation's `avatarFile`. */
  include?: FilesIncludeParam;
  /** The acting user (becomes the group admin). Service key required to name a user. */
  actingUserId: string;
  /** `null` (or an empty string) for none. */
  name?: string | null;
  /** `null` (or an empty string) for none. */
  description?: string | null;
  memberIds?: string[];
  metadata?: Record<string, any>;
  /**
   * The group's avatar image, processed per `options`. When present the
   * request is sent as `multipart/form-data`.
   */
  avatarFile?: ImageSlotUpload;
}

export async function createGroupConversation(
  client: SublayHttpClient,
  data: CreateGroupConversationProps
): Promise<Conversation> {
  const { avatarFile, ...fields } = data;
  // On a create a `null` field means the same as leaving it out.
  const body = withoutNulls(fields);

  if (avatarFile) {
    const formData = new FormData();
    appendFields(formData, { type: "group", ...body });
    appendImageSlot(formData, "avatarFile", avatarFile, "avatar");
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
