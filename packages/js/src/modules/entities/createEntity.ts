import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Entity } from "../../interfaces/Entity";
import { Mention } from "../../interfaces/Mention";
import {
  appendFields,
  appendListUploads,
  hasListUploads,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../core/multipart";

export interface CreateEntityProps {
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /** `null` (or an empty string) is the same as leaving it out. */
  foreignId?: string | null;
  /**
   * Where the entity comes from (free text, e.g. `"blog"`). `"none"`,
   * `"null"` and `"undefined"` are reserved and refused. For no source, leave
   * it out or pass `null`.
   */
  sourceId?: string | null;
  /**
   * Set at creation only. Leave it out or pass `null` for none; an empty
   * string is refused.
   */
  spaceId?: string | null;
  /** `null` (or an empty string) for none. */
  title?: string | null;
  /** `null` (or an empty string) for none. */
  content?: string | null;
  attachments?: Record<string, any>[];
  keywords?: string[];
  mentions?: Mention[];
  /** `null` for none. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  metadata?: Record<string, any>;
  nsfw?: boolean;
  isDraft?: boolean;
  /**
   * Images. When present the request is sent as `multipart/form-data`. Requires the
   * `files-images` bundle.
   */
  images?: ImageListUpload;
  /**
   * Files stored as uploaded. When present the request is sent as `multipart/form-data`. Requires the `files-images`
   * bundle.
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

export async function createEntity(
  client: SublayHttpClient,
  data: CreateEntityProps = {}
): Promise<Entity> {
  const path = `/entities`;
  const { images, files, ...fields } = data;
  // On a create a `null` field means the same as leaving it out.
  const body = withoutNulls(fields);

  if (hasListUploads({ images, files })) {
    const formData = new FormData();
    appendListUploads(formData, { images, files });
    // Object fields go as JSON strings (the server parses them back).
    appendFields(formData, body);
    const response = await client.projectInstance.post<Entity>(path, formData);
    return response.data;
  }

  const response = await client.projectInstance.post<Entity>(path, body);
  return response.data;
}
