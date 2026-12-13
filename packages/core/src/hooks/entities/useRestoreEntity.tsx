import { useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Entity } from "../../interfaces/models/Entity";
import { SublayError } from "../../errors/SublayError";
import type { FilesIncludeParam } from "../../interfaces/models/File";

export interface RestoreEntityProps {
  entityId: string;
  /** `"files"` returns the entity's files and its author's avatar. */
  include?: FilesIncludeParam;
}

/**
 * Restores one of the signed-in user's soft-deleted entities: the entity, its
 * comments, its files and the reputation for creating it come back. Answers
 * 404 `entity/not-found` for an entity that isn't soft-deleted, or that was
 * deleted in ghost mode.
 */
function useRestoreEntity(): (props: RestoreEntityProps) => Promise<Entity> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const restoreEntity = useCallback(
    async ({ entityId, include }: RestoreEntityProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!entityId) {
        throw new SublayError("No entityId provided.");
      }

      const response = await axios.post<Entity>(
        `/${projectId}/entities/${entityId}/restore`,
        include !== undefined ? { include } : {}
      );

      return response.data;
    },
    [projectId, axios]
  );

  return restoreEntity;
}

export default useRestoreEntity;
