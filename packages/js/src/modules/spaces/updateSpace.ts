import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { SpaceWithPermissions, ReadingPermission, PostingPermission, SpaceVisibility } from "../../interfaces/Space";
import { appendField, appendFields, appendFile, nullsAsBlank } from "../../core/multipart";
import type { ImageSlotUpload } from "../../interfaces/ImageProcessing";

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
   * New avatar image. When present the request is sent as `multipart/form-data`
   * and the server processes the image per `options`, replacing the old avatar.
   */
  avatarFile?: ImageSlotUpload;
  /** New banner image; same contract as {@link UpdateSpaceProps.avatarFile}. */
  bannerFile?: ImageSlotUpload;
  /**
   * Files to remove: the space's `avatarFileId` and/or `bannerFileId` (no other
   * id is accepted). Removing one clears that image. Works with or without
   * uploads in the same request.
   */
  removeFileIds?: string[];
}

export async function updateSpace(
  client: SublayHttpClient,
  data: UpdateSpaceProps
): Promise<SpaceWithPermissions> {
  const { spaceId, avatarFile, bannerFile, ...body } = data;
  const path = `/spaces/${spaceId}`;

  if (avatarFile || bannerFile) {
    const formData = new FormData();

    if (avatarFile) {
      appendFile(formData, "avatarFile", avatarFile.file, { fallback: "avatar" });
      appendField(formData, "avatarFile.options", avatarFile.options);
    }
    if (bannerFile) {
      appendFile(formData, "bannerFile", bannerFile.file, { fallback: "banner" });
      appendField(formData, "bannerFile.options", bannerFile.options);
    }

    // A `null` field goes as `""`, which the server reads as "no value".
    appendFields(formData, nullsAsBlank(body));

    const response = await client.projectInstance.patch<SpaceWithPermissions>(path, formData);
    return response.data;
  }

  const response = await client.projectInstance.patch<SpaceWithPermissions>(path, body);
  return response.data;
}
