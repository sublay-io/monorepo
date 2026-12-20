import { useCallback } from "react";
import useProject from "../projects/useProject";
import {
  SpaceWithPermissions,
  ReadingPermission,
  PostingPermission,
  SpaceVisibility,
} from "../../interfaces/models/Space";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useSpace from "./useSpace";
import {
  appendImageSlot,
  nullsAsBlank,
  updateIncludeFor,
  type ImageSlotUpload,
} from "../../utils/uploads";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { SublayError } from "../../errors/SublayError";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";

/**
 * The space's id and, next to it, the changes. Fields left out are kept as
 * they are.
 */
export interface UpdateSpaceProps {
  spaceId: string;
  /** 3–100 characters after trimming. A name can't be cleared. */
  name?: string;
  /**
   * An empty value (`null` or an empty string) clears it, and another space
   * can then take it; leave the field out if you don't mean to change it.
   */
  slug?: string | null;
  description?: string | null;
  /** A new avatar image, replacing the current one. */
  avatarFile?: ImageSlotUpload;
  /** A new banner image, replacing the current one. */
  bannerFile?: ImageSlotUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * Files to remove: the space's `avatarFileId` and/or `bannerFileId`.
   * Removing one clears that image.
   */
  removeFileIds?: string[];
  readingPermission?: ReadingPermission;
  postingPermission?: PostingPermission;
  visibility?: SpaceVisibility;
  requireJoinApproval?: boolean;
  metadata?: Record<string, any>;
  nsfw?: boolean;
  /**
   * `"files"` returns the space's `avatarFile` and `bannerFile` as they now
   * are. Sent automatically when the update uploads or removes an avatar or
   * a banner, so a removed image comes back as `null`.
   */
  include?: FilesIncludeParam;
}

/**
 * A space update's response merged onto the space held: the response has no
 * `parentSpace` / `childSpaces`, so those are kept, and the viewer's standing
 * (`userStatus`, `isMember`) is kept unless the response carries it.
 * A held `avatarFile` / `bannerFile` the response didn't bring (it didn't ask
 * for `files`) is kept only while it is still the space's image (its id
 * equals the response's `avatarFileId` / `bannerFileId`).
 */
export function mergeSpaceUpdate<T extends Partial<SpaceWithPermissions>>(
  prev: T,
  updated: Partial<SpaceWithPermissions>,
): T {
  const merged: Record<string, any> = { ...prev, ...updated };
  // An update never changes the viewer's standing: a response without it
  // keeps the one held.
  for (const key of ["userStatus", "isMember"] as const) {
    if (updated[key] === undefined && prev[key] !== undefined) merged[key] = prev[key];
  }
  for (const [slot, idKey] of [
    ["avatarFile", "avatarFileId"],
    ["bannerFile", "bannerFileId"],
  ] as const) {
    if (!(slot in updated) && merged[slot] && merged[slot].id !== merged[idKey]) {
      delete merged[slot];
    }
  }
  return merged as T;
}

function useUpdateSpace(): (
  props: UpdateSpaceProps,
) => Promise<SpaceWithPermissions> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { setSpace } = useSpace();

  const updateSpace = useCallback(
    async (props: UpdateSpaceProps) => {
      refuseUpdateWrapper("useUpdateSpace", props, "next to spaceId");
      // The id goes in the path; everything else is a change.
      const { spaceId, avatarFile, bannerFile, include: includeProp, ...rest } = props;
      const include = updateIncludeFor(
        includeProp,
        !!avatarFile || !!bannerFile || (rest.removeFileIds?.length ?? 0) > 0,
      );
      const fields = include !== undefined ? { ...rest, include } : rest;
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      const path = `/${projectId}/spaces/${spaceId}`;
      let updatedSpace: SpaceWithPermissions;

      if (avatarFile || bannerFile) {
        // Files go as multipart form data; every other field as a string
        // (objects and arrays as JSON). A `null` field goes as `""`, which the
        // server reads as "no value", the same as `null`.
        const formData = new FormData();
        for (const [key, value] of Object.entries(nullsAsBlank(fields))) {
          if (value === undefined) continue;
          formData.append(
            key,
            typeof value === "object" ? JSON.stringify(value) : String(value),
          );
        }
        if (avatarFile) appendImageSlot(formData, "avatarFile", avatarFile);
        if (bannerFile) appendImageSlot(formData, "bannerFile", bannerFile);

        const response = await axios.patch(path, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        updatedSpace = response.data as SpaceWithPermissions;
      } else {
        // No files: a JSON request.
        const response = await axios.patch(path, fields);
        updatedSpace = response.data as SpaceWithPermissions;
      }

      // The response carries the caller's standing and powers but not
      // `parentSpace` / `childSpaces`, so merge it onto the provider's space.
      setSpace?.((prev) =>
        prev && prev.id === updatedSpace.id
          ? mergeSpaceUpdate(prev, updatedSpace)
          : prev,
      );
      return updatedSpace;
    },
    [projectId, axios, setSpace],
  );

  return updateSpace;
}

export default useUpdateSpace;
