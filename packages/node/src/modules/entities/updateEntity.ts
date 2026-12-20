import { SublayHttpClient } from "../../core/client";
import { Entity, EntityUpdateIncludeParam } from "../../interfaces/Entity";
import { Mention } from "../../interfaces/Mention";
import {
  appendFields,
  appendListUploads,
  hasListUploads,
  nullsAsBlank,
  type FileListUpload,
  type ImageListUpload,
} from "../../core/formData";

export interface UpdateEntityProps {
  entityId: string;
  /** `null` (or an empty string) clears it. */
  title?: string | null;
  /** `null` (or an empty string) clears it. */
  content?: string | null;
  attachments?: Record<string, any>[];
  keywords?: string[];
  mentions?: Mention[];
  /** `null` clears it. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  metadata?: Record<string, any>;
  nsfw?: boolean;
  /**
   * The user this edit acts as (service key only). Required when the entity
   * has an author: name the author, and the request runs exactly as their own
   * access token's. Omit it only for an app-owned entity (no author).
   */
  actingUserId?: string;
  /**
   * Ids of the entity's files to remove (ids in its `files`). Each must be one
   * of this entity's files, or the whole update is refused. Works alone or
   * with `images` / `files`.
   */
  removeFileIds?: string[];
  /**
   * What the response adds: `"files"`, the entity's files as they now are
   * and its author's `avatarFile`.
   * Without it the response has no `files`, even after an upload or removal.
   */
  include?: EntityUpdateIncludeParam;
  /**
   * Images APPENDED to the entity's files.
   * Each carries its bytes and, for raw bytes, a `filename` and `mimeType`.
   * When present the request is sent as `multipart/form-data`. Requires the
   * `files-images` bundle.
   */
  images?: ImageListUpload;
  /**
   * Files APPENDED to the entity's files, stored as uploaded. When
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

export async function updateEntity(
  client: SublayHttpClient,
  data: UpdateEntityProps
): Promise<Entity> {
  const { entityId, images, files, ...restOfProps } = data;
  const path = `/entities/${entityId}`;

  if (hasListUploads({ images, files })) {
    const formData = new FormData();
    // Object fields (and `removeFileIds`) go as JSON strings; the server
    // parses them back.
    // `include` as one comma-separated field. A `null` field goes as `""`,
    // which the server reads as "no value".
    const { include, ...fields } = restOfProps;
    appendFields(formData, {
      ...nullsAsBlank(fields),
      include: Array.isArray(include) ? include.join(",") : include,
    });
    appendListUploads(formData, { images, files });
    const response = await client.projectInstance.patch<Entity>(path, formData);
    return response.data;
  }
  const response = await client.projectInstance.patch<Entity>(
    path,
    restOfProps
  );
  return response.data;
}
