import { useCallback } from "react";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { Conversation } from "../../../interfaces/models/Conversation";
import {
  appendFields,
  appendImageSlot,
  nullsAsBlank,
  type ImageSlotUpload,
} from "../../../utils/uploads";
import { SublayError } from "../../../errors/SublayError";

export interface UpdateConversationParams {
  conversationId: string;
  /** `null` (or an empty string) clears it. */
  name?: string | null;
  /** `null` (or an empty string) clears it. */
  description?: string | null;
  /**
   * New avatar image, replacing the old avatar. When present the request is
   * sent as multipart form data.
   */
  avatarFile?: ImageSlotUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * Files to remove: the conversation's `avatarFileId`. Removing it clears
   * the avatar. Any other id refuses the whole update.
   */
  removeFileIds?: string[];
  postingPermission?: "members" | "team";
}

/**
 * Updates a conversation. The hook always asks for `files`, so the updated
 * conversation carries its `avatarFile` as it now is (`null` once removed).
 */
function useUpdateConversation(): (
  params: UpdateConversationParams
) => Promise<Conversation> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const update = useCallback(
    async ({
      conversationId,
      avatarFile,
      ...rest
    }: UpdateConversationParams): Promise<Conversation> => {
      if (!projectId) throw new SublayError("No projectId available.");
      if (!conversationId) throw new SublayError("Please pass a conversationId.");

      const path = `/${projectId}/chat/conversations/${conversationId}`;

      if (avatarFile) {
        // Every field as text (lists as JSON). A `null` field goes as `""`,
        // which the server reads as "no value", the same as `null`.
        const formData = new FormData();
        appendFields(formData, nullsAsBlank(rest));
        formData.append("include", "files");
        appendImageSlot(formData, "avatarFile", avatarFile);

        const response = await axios.patch(path, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        return response.data as Conversation;
      }

      const response = await axios.patch(path, { ...rest, include: ["files"] });
      return response.data as Conversation;
    },
    [projectId, axios]
  );

  return update;
}

export default useUpdateConversation;
