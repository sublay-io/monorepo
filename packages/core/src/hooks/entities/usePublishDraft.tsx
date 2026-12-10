import { useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Entity } from "../../interfaces/models/Entity";
import { SublayError } from "../../errors/SublayError";
import type { FilesIncludeParam } from "../../interfaces/models/File";

export interface PublishDraftProps {
  entityId: string;
  /** `"files"` returns the entity's files and its author's avatar. */
  include?: FilesIncludeParam;
}

function usePublishDraft(): (props: PublishDraftProps) => Promise<Entity> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const publishDraft = useCallback(
    async ({ entityId, include }: PublishDraftProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!entityId) {
        throw new SublayError("No entityId provided.");
      }

      const response = await axios.post<Entity>(
        `/${projectId}/entities/${entityId}/publish`,
        include !== undefined ? { include } : {}
      );

      return response.data;
    },
    [projectId, axios]
  );

  return publishDraft;
}

export default usePublishDraft;
