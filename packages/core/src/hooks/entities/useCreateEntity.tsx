import { useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { Entity } from "../../interfaces/models/Entity";
import useProject from "../projects/useProject";
import { Mention } from "../../interfaces/models/Mention";
import {
  appendFields,
  appendFileList,
  appendImageList,
  hasListFiles,
  includeField,
  updateIncludeFor,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../utils/uploads";
import { SublayError } from "../../errors/SublayError";
import type { FilesIncludeParam } from "../../interfaces/models/File";

export interface CreateEntityProps {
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
  /** Images. Sends multipart. Requires the files-images bundle. */
  images?: ImageListUpload;
  /** Files stored as uploaded. Sends multipart. Requires the files-images bundle. */
  files?: FileListUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * `"files"` returns the entity's files and its author's avatar. Sent
   * automatically when the create uploads images or files, so the response
   * carries what was uploaded.
   */
  include?: FilesIncludeParam;
}

function useCreateEntity(): (props: CreateEntityProps) => Promise<Entity> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const createEntity = useCallback(
    async (props: CreateEntityProps) => {
      const {
        foreignId,
        sourceId,
        spaceId,
        title,
        content,
        attachments,
        keywords,
        mentions,
        location,
        metadata,
        nsfw,
        isDraft,
        images,
        files,
        pathParts,
        include: includeProp,
      } = props;

      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const hasImages = hasListFiles(images);
      const hasFiles = hasListFiles(files);
      const include = updateIncludeFor(includeProp, hasImages || hasFiles);

      // On a create a `null` field means the same as leaving it out.
      const fields = withoutNulls({
        foreignId,
        sourceId,
        spaceId,
        title,
        content,
        attachments,
        keywords,
        mentions,
        location,
        metadata,
        nsfw,
        isDraft,
        pathParts,
      });

      if (hasImages || hasFiles) {
        // Multipart: the files go as `images` / `files`; every other field as
        // text (objects and arrays as JSON).
        const formData = new FormData();
        appendFields(formData, fields);
        if (include !== undefined) formData.append("include", includeField(include));

        if (hasImages) appendImageList(formData, images!);
        if (hasFiles) appendFileList(formData, files!);

        const response = await axios.post<Entity>(
          `/${projectId}/entities`,
          formData,
          {
            headers: { "Content-Type": "multipart/form-data" },
          }
        );

        return response.data as Entity;
      }

      const response = await axios.post<Entity>(
        `/${projectId}/entities`,
        include !== undefined ? { ...fields, include } : fields
      );
      return response.data as Entity;
    },
    [projectId, axios]
  );

  return createEntity;
}

export default useCreateEntity;
