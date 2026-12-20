import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { SpaceWithPermissions, ReadingPermission, PostingPermission, SpaceVisibility } from "../../interfaces/Space";
import type { ImageSlotUpload } from "../../interfaces/ImageProcessing";
import { appendFields, appendFile, withoutNulls } from "../../core/multipart";

export interface CreateSpaceProps {
  /** `"files"` adds the file records to the response: the space's `avatarFile` and `bannerFile`. */
  include?: FilesIncludeParam;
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
   * Avatar image. When present the request is sent as `multipart/form-data`.
   */
  avatarFile?: ImageSlotUpload;
  /** Banner image; same contract as {@link CreateSpaceProps.avatarFile}. */
  bannerFile?: ImageSlotUpload;
  /**
   * The sub-folder the uploaded files go in, under the project's base folder
   * for this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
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

    // Files go under `avatarFile`/`bannerFile`. Object fields (metadata,
    // pathParts) and booleans are stringified by appendFields; the server
    // coerces them back.
    if (avatarFile) {
      appendFile(formData, "avatarFile", avatarFile.file, { fallback: "avatar" });
    }
    if (bannerFile) {
      appendFile(formData, "bannerFile", bannerFile.file, { fallback: "banner" });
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
