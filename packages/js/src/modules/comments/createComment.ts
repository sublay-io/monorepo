import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Comment, GifData } from "../../interfaces/Comment";
import { Mention } from "../../interfaces/Mention";
import {
  appendFields,
  appendListUploads,
  hasListUploads,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../core/multipart";

export interface CreateCommentProps {
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  entityId: string;
  /** `null` (or an empty string) is the same as leaving it out. */
  foreignId?: string | null;
  /**
   * `null` (or an empty string) for none. A comment needs text, a GIF,
   * attachments or a file.
   */
  content?: string | null;
  /** `null` for none. */
  gif?: GifData | null;
  mentions?: Mention[];
  /**
   * The comment this one replies to. Set at creation only. Leave it out or
   * pass `null` for none; an empty string is refused.
   */
  parentCommentId?: string | null;
  /**
   * The comment this one quotes. Set at creation only. Leave it out or pass
   * `null` for none; an empty string is refused.
   */
  referencedCommentId?: string | null;
  attachments?: Record<string, any>[];
  metadata?: Record<string, any>;
  /**
   * Images on the comment. When present the request is sent as
   * `multipart/form-data`.
   * Requires the `files-images` bundle.
   */
  images?: ImageListUpload;
  /**
   * Files on the comment, stored as uploaded. When present the request is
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

export async function createComment(
  client: SublayHttpClient,
  data: CreateCommentProps
): Promise<Comment> {
  const { images, files, ...fields } = data;
  // On a create a `null` field means the same as leaving it out.
  const body = withoutNulls(fields);

  if (hasListUploads({ images, files })) {
    const formData = new FormData();
    appendListUploads(formData, { images, files });
    // Object fields go as JSON strings (the server parses them back).
    appendFields(formData, body);
    const response = await client.projectInstance.post<Comment>(
      "/comments",
      formData
    );
    return response.data;
  }

  const response = await client.projectInstance.post<Comment>(
    "/comments",
    body
  );
  return response.data;
}
