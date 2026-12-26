import { useCallback } from "react";
import { useSublayDispatch, useSublaySelector } from "../../../store/hooks";
import {
  addOptimisticMessage,
  upsertMessage,
  failOptimisticMessage,
  selectConversation,
} from "../../../store/slices/chatSlice";
import { selectUser } from "../../../store/slices/userSlice";
import { selectUser as selectAuthUser } from "../../../store/slices/authSlice";
import {
  ChatMessage,
  SentChatMessage,
} from "../../../interfaces/models/ChatMessage";
import { GifData } from "../../../interfaces/models/Comment";
import { Mention } from "../../../interfaces/models/Mention";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { handleError } from "../../../utils/handleError";
import { SpaceReputationContextParams } from "../../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../../utils/spaceReputationParams";
import {
  appendFields,
  appendFileList,
  appendImageList,
  hasListFiles,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../../utils/uploads";
import { SublayError, toSublayError } from "../../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../../errors/sdkErrorCodes";
import { authUserToSummary } from "../../../utils/userSummary";

export interface SendMessageParams extends SpaceReputationContextParams {
  /**
   * `null` (or an empty string) for no text. A message needs text, a GIF or
   * a file.
   */
  content?: string | null;
  gif?: GifData | null;
  mentions?: Mention[];
  metadata?: Record<string, any>;
  /**
   * The message this one quotes. Set at creation only. Leave it out or pass
   * `null` for none; an empty string is refused.
   */
  quotedMessageId?: string | null;
  /**
   * The message this one replies to in a thread. Set at creation only. Leave
   * it out or pass `null` for none; an empty string is refused.
   */
  parentMessageId?: string | null;
  /** Images on the message. Sends multipart. Requires the files-images bundle. */
  images?: ImageListUpload;
  /**
   * Files on the message, stored as uploaded. Sends multipart. Requires the
   * files-images bundle.
   */
  files?: FileListUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
}

/**
 * The created message, with its `files` and the avatars of its sender and of
 * the message it quotes (the hook always asks for `files`); `localId` is the
 * one this send generated.
 */
export type SendMessageResult = SentChatMessage & { localId?: string };

export interface UseSendMessageProps {
  conversationId: string;
}

function useSendMessage({
  conversationId,
}: UseSendMessageProps): (
  params: SendMessageParams
) => Promise<SendMessageResult> {
  const dispatch = useSublayDispatch();
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  // Get current user for the optimistic message
  const user = useSublaySelector(selectUser);
  const authUser = useSublaySelector(selectAuthUser);
  const currentUser = user || authUser;
  const conversation = useSublaySelector(selectConversation(conversationId));
  const spaceId = conversation?.spaceId ?? null;

  const send = useCallback(
    async ({
      content,
      gif,
      mentions,
      metadata,
      quotedMessageId,
      parentMessageId,
      images,
      files,
      pathParts,
      spaceReputation,
    }: SendMessageParams): Promise<SendMessageResult> => {
      if (!projectId) throw new SublayError("No projectId available.");
      if (!conversationId) {
        throw sdkError(SDK_ERROR_CODES.notLoaded, "[Sublay] send: no conversationId.");
      }

      // Body fields like everything else on a POST: JSON keys, or form fields
      // on a multipart send.
      const reputationFields = buildSpaceReputationParams({ spaceReputation });

      const localId = crypto.randomUUID();
      const now = new Date().toISOString();

      // Insert optimistic message immediately
      const optimisticMsg: ChatMessage = {
        id: `temp-${localId}`,
        localId,
        conversationId,
        spaceId,
        userId: currentUser?.id ?? null,
        // Blank content ("" or whitespace) is "no content" on the server, so
        // the optimistic copy shows `null`. What's sent is unchanged.
        content: content != null && content.trim() !== "" ? content : null,
        gif: gif ?? null,
        mentions: mentions ?? [],
        metadata: metadata ?? {},
        parentMessageId: parentMessageId ?? null,
        quotedMessageId: quotedMessageId ?? null,
        threadReplyCount: 0,
        reactionCounts: {},
        userReactions: [],
        editedAt: null,
        userDeletedAt: null,
        moderationStatus: null,
        moderatedAt: null,
        moderatedById: null,
        moderatedByType: null,
        moderationReason: null,
        createdAt: now,
        updatedAt: now,
        user: currentUser ? authUserToSummary(currentUser) : null,
        quotedMessage: null,
      };
      dispatch(addOptimisticMessage(optimisticMsg));

      try {
        let response;

        const hasImages = hasListFiles(images);
        const hasFiles = hasListFiles(files);

        // Sent as given; on a create a `null` field means the same as
        // leaving it out.
        const fields = withoutNulls({
          localId,
          content,
          gif,
          mentions,
          metadata,
          quotedMessageId,
          parentMessageId,
          pathParts,
          ...reputationFields,
        });

        if (hasImages || hasFiles) {
          // Multipart upload when images or files are attached: every field
          // as text (objects and arrays as JSON).
          const formData = new FormData();
          appendFields(formData, fields);
          formData.append("include", "files");
          if (hasImages) appendImageList(formData, images!);
          if (hasFiles) appendFileList(formData, files!);
          response = await axios.post(
            `/${projectId}/chat/conversations/${conversationId}/messages`,
            formData,
            { headers: { "Content-Type": "multipart/form-data" } }
          );
        } else {
          // JSON body for text/gif-only messages
          response = await axios.post(
            `/${projectId}/chat/conversations/${conversationId}/messages`,
            { ...fields, include: ["files"] }
          );
        }

        const confirmedMsg = response.data as SendMessageResult;
        dispatch(upsertMessage(confirmedMsg));
        return confirmedMsg;
      } catch (err) {
        dispatch(failOptimisticMessage({ conversationId, localId }));
        handleError(err, "Failed to send message");
        throw toSublayError(err);
      }
    },
    [projectId, conversationId, spaceId, currentUser, axios, dispatch]
  );

  return send;
}

export default useSendMessage;
