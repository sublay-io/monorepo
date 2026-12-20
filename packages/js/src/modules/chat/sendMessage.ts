import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { SentChatMessage } from "../../interfaces/ChatMessage";
import { GifData } from "../../interfaces/Comment";
import { Mention } from "../../interfaces/Mention";
import {
  appendFields,
  appendListUploads,
  hasListUploads,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../core/multipart";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface SendMessageProps extends SpaceReputationContextParams {
  conversationId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /**
   * `null` (or an empty string) for no text. A message needs text, a GIF or
   * a file.
   */
  content?: string | null;
  gif?: GifData | null;
  mentions?: Mention[];
  /**
   * The message this one replies to in a thread. Set at creation only. Leave
   * it out or pass `null` for none; an empty string is refused.
   */
  parentMessageId?: string | null;
  /**
   * The message this one quotes. Set at creation only. Leave it out or pass
   * `null` for none; an empty string is refused.
   */
  quotedMessageId?: string | null;
  metadata?: Record<string, any>;
  /**
   * Client-generated id echoed back on the created message (not stored).
   * `null` (or an empty string) is the same as leaving it out.
   */
  localId?: string | null;
  /**
   * Images on the message. When present the request is sent as
   * `multipart/form-data`.
   * Requires the `files-images` bundle.
   */
  images?: ImageListUpload;
  /**
   * Files on the message, stored as uploaded. When present the request is
   * sent as `multipart/form-data`. Requires the `files-images` bundle.
   */
  files?: FileListUpload;
  /**
   * The sub-folder the uploaded files go in, under the project's base folder
   * for this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
}

/** The created message; `localId` is echoed back when the send passed one. */
export type SendMessageResponse = SentChatMessage & { localId?: string };

export async function sendMessage(
  client: SublayHttpClient,
  data: SendMessageProps
): Promise<SendMessageResponse> {
  const {
    conversationId,
    images,
    files,
    // Body fields like everything else on a POST (JSON keys, or form fields on
    // a multipart send), flattened via the helper so the `spaceReputation`
    // object never reaches the serializer.
    spaceReputation,
    ...body
  } = data;
  const path = `/chat/conversations/${conversationId}/messages`;
  // On a create a `null` field means the same as leaving it out.
  const fields = withoutNulls({
    ...body,
    ...buildSpaceReputationParams({ spaceReputation }),
  });

  if (hasListUploads({ images, files })) {
    const formData = new FormData();
    appendListUploads(formData, { images, files });
    // Multer delivers non-file fields as strings; the server's
    // parseChatMessageFields middleware JSON-parses gif/mentions/metadata back,
    // so object/array fields must be stringified here.
    appendFields(formData, fields);
    const response = await client.projectInstance.post<SendMessageResponse>(
      path,
      formData
    );
    return response.data;
  }

  const response = await client.projectInstance.post<SendMessageResponse>(path, fields);
  return response.data;
}
