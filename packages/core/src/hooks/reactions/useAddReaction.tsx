import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { withInclude } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { useSublayDispatch } from "../../store/hooks";
import { updateEntityInLists } from "../../store/slices/entityListsSlice";
import { Entity } from "../../interfaces/models/Entity";
import { Comment } from "../../interfaces/models/Comment";
import { ReactionType } from "../../interfaces/models/Reaction";
import { SublayError } from "../../errors/SublayError";

export interface AddReactionProps {
  targetType: "entity" | "comment";
  targetId: string;
  reactionType: ReactionType;
  /** `"files"` adds the target's own `files` and, on an entity, its author's `avatarFile`. */
  include?: FilesIncludeParam;
}

function useAddReaction(): (props: AddReactionProps) => Promise<Entity | Comment> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const dispatch = useSublayDispatch();

  const addReaction = useCallback(
    async (props: AddReactionProps): Promise<Entity | Comment> => {
      const { targetType, targetId, reactionType, include } = props;

      if (!targetId) {
        throw new SublayError("No target ID provided");
      }

      if (!reactionType) {
        throw new SublayError("No reaction type provided");
      }

      if (!projectId) {
        throw new SublayError("No project specified");
      }

      // Determine endpoint based on targetType
      const endpoint =
        targetType === "entity"
          ? `/${projectId}/entities/${targetId}/reactions`
          : `/${projectId}/comments/${targetId}/reactions`;

      const response = await axios.post(endpoint, withInclude({ reactionType }, include));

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

  return addReaction;
}

export default useAddReaction;
