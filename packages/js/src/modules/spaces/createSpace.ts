import { SublayHttpClient } from "../../core/client";
import { SpaceWithPermissions, ReadingPermission, PostingPermission, SpaceVisibility } from "../../interfaces/Space";
import { ImageOptions } from "../../interfaces/ImageProcessing";
import { appendField, appendFields, appendFile, withoutNulls } from "../../core/multipart";

/** A file plus the image-processing options the server requires alongside it. */
export interface SpaceImageUpload {
  file: Blob | File;
  /** Image-processing config (must include `mode`) — see {@link ImageOptions}. */
  options: ImageOptions;
}

export interface CreateSpaceProps {
  /** Required: 3–100 characters after trimming. Every space has a name. */
  name: string;
  /** `null` (or an empty string) for none. */
  slug?: string | null;
  description?: string | null;
  readingPermission?: ReadingPermission;
  postingPermission?: PostingPermission;
  visibility?: SpaceVisibility;
  requireJoinApproval?: boolean;
  /**
   * Set at creation only. Leave it out or pass `null` for none (a top-level
   * space); an empty string is refused.
   */
  parentSpaceId?: string | null;
  metadata?: Record<string, any>;
  nsfw?: boolean;
  /**
   * Avatar image. When present the request is sent as `multipart/form-data` and
   * the server processes the image per `options`.
   */
  avatarFile?: SpaceImageUpload;
  /** Banner image; same contract as {@link CreateSpaceProps.avatarFile}. */
  bannerFile?: SpaceImageUpload;
}

export async function createSpace(
  client: SublayHttpClient,
  data: CreateSpaceProps
): Promise<SpaceWithPermissions> {
  const { avatarFile, bannerFile, ...fields } = data;
  // On a create a `null` field means the same as leaving it out.
  const body = withoutNulls(fields);

  if (avatarFile || bannerFile) {
    const formData = new FormData();

    // Files go under `avatarFile`/`bannerFile`; their options ride alongside as
    // `<field>.options` JSON strings (the server's parseImageOptions middleware
    // parses them). Object fields (metadata) and booleans are stringified by
    // appendFields; the server coerces them back.
    if (avatarFile) {
      appendFile(formData, "avatarFile", avatarFile.file, { fallback: "avatar" });
      appendField(formData, "avatarFile.options", avatarFile.options);
    }
    if (bannerFile) {
      appendFile(formData, "bannerFile", bannerFile.file, { fallback: "banner" });
      appendField(formData, "bannerFile.options", bannerFile.options);
    }

    appendFields(formData, body);

    const response = await client.projectInstance.post<SpaceWithPermissions>(
      "/spaces",
      formData
    );
    return response.data;
  }

  const response = await client.projectInstance.post<SpaceWithPermissions>("/spaces", body);
  return response.data;
}
