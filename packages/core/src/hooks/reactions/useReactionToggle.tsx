import { useCallback, useState, useEffect, useRef } from "react";
import { Entity } from "../../interfaces/models/Entity";
import { Comment } from "../../interfaces/models/Comment";
import { ReactionType, ReactionCounts } from "../../interfaces/models/Reaction";
import useAddReaction from "./useAddReaction";
import useRemoveReaction from "./useRemoveReaction";
import { useStableObject } from "../useStableObject";
import { useSublaySelector } from "../../store/hooks";
import { selectUser } from "../../store/slices/authSlice";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";

export interface UseReactionToggleProps {
  targetType: "entity" | "comment";
  targetId: string | undefined;
  initialReaction?: ReactionType | null | undefined;
  initialReactionCounts?: ReactionCounts | null | undefined;
}

export interface ToggleReactionProps {
  reactionType: ReactionType;
}

export interface UseReactionToggleValues {
  currentReaction: ReactionType | null;
  reactionCounts: Partial<ReactionCounts>;
  /**
   * Adds, switches or removes the signed-in user's reaction. The new reaction
   * and counts show at once. Resolves with the updated entity or comment.
   * On failure the shown reaction and counts go back (unless something newer,
   * such as a refetch, replaced them meanwhile) and the promise rejects with a
   * `SublayError`. Refused before sending, with nothing shown: no signed-in
   * user → `sdk/not-signed-in`; no `targetId` → `sdk/not-loaded`; a
   * toggle already running for this target → `sdk/in-progress`. If the target
   * or the signed-in account changes while a toggle runs, its result is still
   * returned but isn't shown on the new target.
   */
  toggleReaction: (props: ToggleReactionProps) => Promise<Entity | Comment>;
  loading: boolean;
}

interface ReactionState {
  reaction: ReactionType | null;
  counts: Partial<ReactionCounts>;
}

function useReactionToggle({
  targetType,
  targetId,
  initialReaction,
  initialReactionCounts,
}: UseReactionToggleProps): UseReactionToggleValues {
  const addReaction = useAddReaction();
  const removeReaction = useRemoveReaction();
  const userId = useSublaySelector(selectUser)?.id ?? null;

  const [state, setState] = useState<ReactionState>(() => ({
    reaction: initialReaction ?? null,
    counts: initialReactionCounts ?? {},
  }));
  const [loading, setLoading] = useState(false);

  // What a toggle is bound to: the target and the account. A result or revert
  // from a toggle started for another key is never shown.
  const key = `${targetType}:${targetId ?? ""}:${userId ?? ""}`;
  const keyRef = useRef(key);
  keyRef.current = key;

  // The toggle in flight, if any. A ref, so two calls in one tick are caught;
  // bound to its key, so a new target's first tap isn't refused.
  const inFlightRef = useRef<{ key: string } | null>(null);

  // Stable while its content is the same, so an object created again on every
  // render (an inline `{ upvote: 3 }`) isn't a change.
  const stableInitialReactionCounts = useStableObject(initialReactionCounts ?? undefined);

  // Reset when the target, the account or the starting values change.
  useEffect(() => {
    setState({
      reaction: initialReaction ?? null,
      counts: stableInitialReactionCounts ?? {},
    });
  }, [key, initialReaction, stableInitialReactionCounts]);

  // `loading` describes the current key only.
  useEffect(() => {
    setLoading(inFlightRef.current?.key === key);
  }, [key]);

  const toggleReaction = useCallback(
    async (props: ToggleReactionProps): Promise<Entity | Comment> => {
      const { reactionType } = props;
      if (!userId) {
        throw sdkError(
          SDK_ERROR_CODES.notSignedIn,
          "[Sublay] toggleReaction: no signed-in user.",
        );
      }
      if (!targetId) {
        throw sdkError(
          SDK_ERROR_CODES.notLoaded,
          "[Sublay] toggleReaction: no targetId.",
        );
      }
      if (inFlightRef.current?.key === key) {
        throw sdkError(
          SDK_ERROR_CODES.inProgress,
          "[Sublay] toggleReaction: a toggle is already running for this target.",
        );
      }

      const token = { key };
      inFlightRef.current = token;

      const original = state;
      const newReaction = state.reaction === reactionType ? null : reactionType;
      const counts = { ...state.counts };
      if (state.reaction) {
        counts[state.reaction] = Math.max((counts[state.reaction] || 0) - 1, 0);
      }
      if (newReaction) {
        counts[newReaction] = (counts[newReaction] || 0) + 1;
      }
      const optimistic: ReactionState = { reaction: newReaction, counts };
      setState(optimistic);
      setLoading(true);

      try {
        const result =
          newReaction === null
            ? await removeReaction({ targetType, targetId })
            : await addReaction({ targetType, targetId, reactionType });

        if (keyRef.current === key) {
          setState({
            reaction: result.userReaction ?? null,
            counts: result.reactionCounts ? { ...result.reactionCounts } : {},
          });
        }
        return result;
      } catch (err) {
        // Revert only if nothing newer (a refetch, a reset) replaced the
        // optimistic value meanwhile, and only on the same key.
        if (keyRef.current === key) {
          setState((current) => (current === optimistic ? original : current));
        }
        throw err;
      } finally {
        if (inFlightRef.current === token) {
          inFlightRef.current = null;
          if (keyRef.current === key) setLoading(false);
        }
      }
    },
    [state, key, userId, targetType, targetId, addReaction, removeReaction],
  );

  return {
    currentReaction: state.reaction,
    reactionCounts: state.counts,
    toggleReaction,
    loading,
  };
}

export default useReactionToggle;
