import { useCallback, useRef } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Entity, EntityUpdateIncludeParam } from "../../interfaces/models/Entity";
import { Mention } from "../../interfaces/models/Mention";
import useEntity from "./useEntity";
import { useSublayDispatch } from "../../store/hooks";
import { updateEntityInLists } from "../../store/slices/entityListsSlice";
import {
  appendFields,
  appendFileList,
  appendImageList,
  hasListFiles,
  includeField,
  nullsAsBlank,
  updateIncludeFor,
  type FileListUpload,
  type ImageListUpload,
} from "../../utils/uploads";
import { SublayError } from "../../errors/SublayError";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";

/**
 * The entity's id and, next to it, the changes. Fields left out are kept as
 * they are.
 */
export interface UpdateEntityProps {
  entityId: string;
  /** `null` (or an empty string) clears it. */
  title?: string | null;
  /** `null` (or an empty string) clears it. */
  content?: string | null;
  attachments?: Record<string, any>[];
  keywords?: string[];
  /** `null` clears it. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  metadata?: Record<string, any>;
  mentions?: Mention[];
  nsfw?: boolean;
  /**
   * Ids of the entity's files to remove (ids in its `files`). Each must be
   * one of this entity's files, or the whole update is refused. Works alone
   * or with `images` / `files`.
   */
  removeFileIds?: string[];
  /** Images APPENDED to the entity's files. Sends multipart. */
  images?: ImageListUpload;
  /** Files APPENDED to the entity's files, stored as uploaded. Sends multipart. */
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
   * What the response adds: `"files"`, the entity's files as they now are and
   * its author's avatar. Defaults to `"files"` when the update uploads or
   * removes files, so the copies the hook updates get the new list;
   * otherwise none.
   */
  include?: EntityUpdateIncludeParam;
}

/**
 * The fields of an entity-update response that are applied over a copy of the
 * entity already held (an `EntityProvider`'s, a loaded list's). Fields the
 * response doesn't carry (`saved`, `space`, `topComments`, ...) stay as the
 * copy has them; `files` comes back (and replaces the copy's) only when the
 * update asked for it with `include: "files"`, which the hook sends whenever
 * the update uploads or removes files. Two fields it does carry are left out: its
 * `userReaction` is always null (the response isn't read as the viewer), and
 * its `user` (a user summary, its avatar only with `"files"`) is the same
 * author the copy already holds, read with whatever the copy's own read
 * asked for, so the held one is kept.
 */
export function entityUpdateChanges(updated: Entity): Partial<Entity> {
  const { userReaction: _userReaction, user: _user, ...changes } = updated;
  return changes;
}

/**
 * `updated` applied over `current` when it is the same entity. Anything else
 * is kept as it is: an edit of B made inside A's `EntityProvider` doesn't
 * replace A, and a provider with no entity yet (loading, or not found) doesn't
 * take on another entity's edit.
 */
export function applyEntityUpdate<T extends Entity | null | undefined>(
  current: T,
  updated: Entity,
): T | Entity {
  if (!current || current.id !== updated.id) return current;
  return { ...current, ...entityUpdateChanges(updated) };
}

function useUpdateEntity(): (props: UpdateEntityProps) => Promise<Entity> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { setEntity } = useEntity();
  const dispatch = useSublayDispatch();

  const updateEntity = useCallback(
    async (props: UpdateEntityProps) => {
      refuseUpdateWrapper("useUpdateEntity", props, "next to entityId");
      // The id goes in the path and the files as multipart parts; everything
      // else is a field.
      const { entityId, images, files, include: includeProp, ...fields } = props;

      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const hasImages = hasListFiles(images);
      const hasFiles = hasListFiles(files);
      const include = updateIncludeFor(
        includeProp,
        hasImages || hasFiles || (fields.removeFileIds?.length ?? 0) > 0,
      );
      const path = `/${projectId}/entities/${entityId}`;

      // The fields an entity update sends (anything else passed is left out).
      const {
        title,
        content,
        attachments,
        keywords,
        location,
        metadata,
        mentions,
        nsfw,
        removeFileIds,
        pathParts,
      } = fields;
      const changes = {
        title,
        content,
        attachments,
        keywords,
        location,
        metadata,
        mentions,
        nsfw,
        removeFileIds,
        pathParts,
      };

      let response;
      if (hasImages || hasFiles) {
        // Multipart: every field as text (objects and arrays as JSON, which
        // the server parses back). A `null` field goes as `""`, which the
        // server reads as "no value", the same as `null`.
        const formData = new FormData();
        appendFields(formData, nullsAsBlank(changes));
        if (include !== undefined) formData.append("include", includeField(include));

        if (hasImages) appendImageList(formData, images!);
        if (hasFiles) appendFileList(formData, files!);

        response = await axios.patch(path, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        response = await axios.patch(path, { ...changes, include });
      }

      const updatedEntity = response.data as Entity;
      // The nearest `EntityProvider` and every loaded entity list show the
      // edit, applied over their copy (see `entityUpdateChanges`).
      setEntity?.((current) => applyEntityUpdate(current, updatedEntity));
      dispatch(
        updateEntityInLists({
          entityId,
          changes: entityUpdateChanges(updatedEntity),
        })
      );
      return updatedEntity;
    },
    [projectId, axios, setEntity, dispatch],
  );

  return updateEntity;
}

export default useUpdateEntity;
