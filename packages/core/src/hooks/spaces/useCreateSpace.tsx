import { useCallback } from "react";
import useProject from "../projects/useProject";
import {
  SpaceWithPermissions,
  ReadingPermission,
  PostingPermission,
  SpaceVisibility,
} from "../../interfaces/models/Space";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import {
  appendImageSlot,
  includeField,
  updateIncludeFor,
  withoutNulls,
  type ImageSlotUpload,
} from "../../utils/uploads";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { SublayError } from "../../errors/SublayError";

export interface CreateSpaceProps {
  /** Required: 3–100 characters after trimming. Every space has a name. */
  name: string;
  /** `null` (or an empty string) for none. */
  slug?: string | null;
  description?: string | null;
  /** The space's avatar image. */
  avatarFile?: ImageSlotUpload;
  /** The space's banner image. */
  bannerFile?: ImageSlotUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  readingPermission?: ReadingPermission;
  postingPermission?: PostingPermission;
  visibility?: SpaceVisibility;
  requireJoinApproval?: boolean;
  metadata?: Record<string, any>;
  nsfw?: boolean;
  /**
   * Set at creation only. Leave it out or pass `null` for none (a top-level
   * space); an empty string is refused.
   */
  parentSpaceId?: string | null;
  /**
   * `"files"` returns the space's `avatarFile` and `bannerFile`. Sent
   * automatically when the create uploads an avatar or a banner.
   */
  include?: FilesIncludeParam;
}

function useCreateSpace(): (
  props: CreateSpaceProps
) => Promise<SpaceWithPermissions> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const createSpace = useCallback(
    async (props: CreateSpaceProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      // Build FormData if files are present, otherwise use JSON
      const hasFiles = props.avatarFile || props.bannerFile;
      const include = updateIncludeFor(props.include, !!hasFiles);

      if (hasFiles) {
        const formData = new FormData();
        const fields = withoutNulls({
          name: props.name,
          slug: props.slug,
          description: props.description,
          readingPermission: props.readingPermission,
          postingPermission: props.postingPermission,
          visibility: props.visibility,
          requireJoinApproval: props.requireJoinApproval,
          metadata: props.metadata,
          nsfw: props.nsfw,
          parentSpaceId: props.parentSpaceId,
          pathParts: props.pathParts,
        });

        // Every other field as a string (objects as JSON); a `null` field is
        // left out, the same as not sending it.
        for (const [key, value] of Object.entries(fields)) {
          if (value === undefined) continue;
          formData.append(
            key,
            typeof value === "object" ? JSON.stringify(value) : String(value),
          );
        }

        if (include !== undefined) formData.append("include", includeField(include));
        if (props.avatarFile) {
          appendImageSlot(formData, "avatarFile", props.avatarFile);
        }
        if (props.bannerFile) {
          appendImageSlot(formData, "bannerFile", props.bannerFile);
        }

        const response = await axios.post(`/${projectId}/spaces`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        return response.data as SpaceWithPermissions;
      } else {
        // No files: a JSON request. On a create a `null` field means the same
        // as leaving it out.
        const response = await axios.post(`/${projectId}/spaces`, withoutNulls({
          name: props.name,
          slug: props.slug,
          description: props.description,
          readingPermission: props.readingPermission,
          postingPermission: props.postingPermission,
          visibility: props.visibility,
          requireJoinApproval: props.requireJoinApproval,
          metadata: props.metadata,
          nsfw: props.nsfw,
          parentSpaceId: props.parentSpaceId,
          pathParts: props.pathParts,
          include,
        }));

        return response.data as SpaceWithPermissions;
      }
    },
    [projectId, axios]
  );

  return createSpace;
}

export default useCreateSpace;
