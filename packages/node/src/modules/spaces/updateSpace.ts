import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import {
  SpaceWithPermissions,
  ReadingPermission,
  PostingPermission,
  SpaceVisibility,
} from "../../interfaces/Space";
import {
  appendFields,
  appendImageSlot,
  nullsAsBlank,
  type ImageSlotUpload,
} from "../../core/formData";

export interface UpdateSpaceProps {
  /** `"files"` adds the file records to the response: the space's `avatarFile` and `bannerFile`. */
  include?: FilesIncludeParam;
  spaceId: string;
  /** 3–100 characters after trimming; leave it out to keep the name. A name can't be cleared. */
  name?: string;
  /**
   * An empty value (`null` or an empty string) clears it, and another space
   * can then take it; leave the field out if you don't mean to change it.
   */
  slug?: string | null;
  description?: string | null;
  readingPermission?: ReadingPermission;
  postingPermission?: PostingPermission;
  visibility?: SpaceVisibility;
  requireJoinApproval?: boolean;
  metadata?: Record<string, any>;
  nsfw?: boolean;
  /**
   * A new avatar image, replacing the current one. When present (or
   * `bannerFile` is), the request is sent as `multipart/form-data`.
   */
  avatarFile?: ImageSlotUpload;
  /** A new banner image; same contract as {@link UpdateSpaceProps.avatarFile}. */
  bannerFile?: ImageSlotUpload;
  /**
   * The sub-folder the uploaded files go in, under the project's base folder
   * for this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * Files to remove: the space's `avatarFileId` and/or `bannerFileId` (no other
   * id is accepted). Removing one clears that image. Works with or without
   * uploads in the same request.
   */
  removeFileIds?: string[];
  /**
   * The user this request acts as. The request has exactly that user's
   * permissions in the space and is recorded as theirs. Required.
   */
  actingUserId: string;
}

export async function updateSpace(
  client: SublayHttpClient,
  data: UpdateSpaceProps
): Promise<SpaceWithPermissions> {
  const { spaceId, avatarFile, bannerFile, ...body } = data;
  const path = `/spaces/${spaceId}`;

  if (avatarFile || bannerFile) {
    const formData = new FormData();
    // A `null` field goes as `""`, which the server reads as "no value".
    appendFields(formData, nullsAsBlank(body));
    if (avatarFile) appendImageSlot(formData, "avatarFile", avatarFile, "avatar");
    if (bannerFile) appendImageSlot(formData, "bannerFile", bannerFile, "banner");
    const response = await client.projectInstance.patch<SpaceWithPermissions>(path, formData);
    return response.data;
  }

  const response = await client.projectInstance.patch<SpaceWithPermissions>(path, body);
  return response.data;
}
