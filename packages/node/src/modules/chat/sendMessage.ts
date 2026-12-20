import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import {
  appendFields,
  appendListUploads,
  hasListUploads,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../core/formData";
import { SentChatMessage } from "../../interfaces/ChatMessage";
import { GifData } from "../../interfaces/Comment";
import { Mention } from "../../interfaces/Mention";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface SendMessageProps extends SpaceReputationContextParams {
  conversationId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /** The message author (must be a member). Service key required to name a user. */
  actingUserId: string;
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
   * Images on the message.
   * Each carries its bytes and, for raw bytes, a `filename` and `mimeType`.
   * When present the request is sent as `multipart/form-data`. Requires the
   * `files-images` bundle.
   */
  images?: ImageListUpload;
  /**
   * Files on the message, stored as uploaded. When
   * present the request is sent as `multipart/form-data`. Requires the
   * `files-images` bundle.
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
    spaceReputation,
    ...body
  } = data;
  const url = `/chat/conversations/${conversationId}/messages`;

  // Space-reputation opts are body fields, like everything else on a POST: JSON
  // keys, or form fields on a multipart send (booleans become "true"/"false").
  // On a create a `null` field means the same as leaving it out.
  const fields = withoutNulls({
    ...body,
    ...buildSpaceReputationParams({ spaceReputation }),
  });

  // With images or files, send multipart: object fields are JSON-stringified (the
  // server parses them back) and the files are appended. Otherwise send JSON.
  if (hasListUploads({ images, files })) {
    const formData = new FormData();
    appendFields(formData, fields);
    appendListUploads(formData, { images, files });
    const response = await client.projectInstance.post<SendMessageResponse>(
      url,
      formData
    );
    return response.data;
  }

  const response = await client.projectInstance.post<SendMessageResponse>(url, fields);
  return response.data;
}
