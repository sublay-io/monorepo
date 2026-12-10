import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeConfig } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { useSublayDispatch } from "../../store/hooks";
import { updateEntityInLists } from "../../store/slices/entityListsSlice";
import { Entity } from "../../interfaces/models/Entity";
import { Comment } from "../../interfaces/models/Comment";
import { SublayError } from "../../errors/SublayError";

export interface RemoveReactionProps {
  targetType: "entity" | "comment";
  targetId: string;
  /** `"files"` adds the target's own `files` and, on an entity, its author's `avatarFile`. */
  include?: FilesIncludeParam;
}

function useRemoveReaction(): (props: RemoveReactionProps) => Promise<Entity | Comment> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const dispatch = useSublayDispatch();

  const removeReaction = useCallback(
    async (props: RemoveReactionProps): Promise<Entity | Comment> => {
      const { targetType, targetId, include } = props;

      if (!targetId) {
        throw new SublayError("No target ID provided");
      }

      if (!projectId) {
        throw new SublayError("No project specified");
      }

      // Determine endpoint based on targetType
      const endpoint =
        targetType === "entity"
          ? `/${projectId}/entities/${targetId}/reactions`
          : `/${projectId}/comments/${targetId}/reactions`;

      const response = await axios.delete(endpoint, includeConfig(include));

      // Loaded entity lists show the viewer's reaction and the counts too.
      if (targetType === "entity") {
        const entity = response.data as Entity;
        dispatch(
          updateEntityInLists({
            entityId: targetId,
            changes: {
              userReaction: entity.userReaction ?? null,
              ...(entity.reactionCounts
                ? { reactionCounts: entity.reactionCounts }
                : {}),
            },
          })
        );
      }

      return response.data as Entity | Comment;
    },
    [axios, projectId, dispatch]
  );

  return removeReaction;
}

export default useRemoveReaction;
