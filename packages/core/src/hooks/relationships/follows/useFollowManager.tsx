import { useState, useEffect, useCallback, useRef } from "react";
import useFollowUser from "./useFollowUser";
import useUnfollowUserByUserId from "./useUnfollowUserByUserId";
import useFetchFollowStatus from "./useFetchFollowStatus";
import useUser from "../../user/useUser";
import { SDK_ERROR_CODES, sdkError } from "../../../errors/sdkErrorCodes";

export interface UseFollowManagerProps {
  userId: string;
}

export interface UseFollowManagerValues {
  isFollowing: boolean | null;
  loading: boolean;
  /**
   * Resolves with the new state (`true` = now following). Rejects with a
   * `SublayError` on failure, and before sending: `sdk/not-signed-in`,
   * `sdk/invalid-state` (your own user id), `sdk/not-loaded` (the status
   * hasn't loaded), `sdk/in-progress` (a toggle is already running).
   */
  toggleFollow: () => Promise<boolean>;
}

function useFollowManager({ userId }: UseFollowManagerProps): UseFollowManagerValues {
  const { user } = useUser();

  const [isFollowing, setIsFollowing] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  const followUser = useFollowUser();
  const unfollowUserByUserId = useUnfollowUserByUserId();
  const fetchFollowStatus = useFetchFollowStatus();

  // Keep a ref so the effect always calls the latest version without being in deps
  const fetchFollowStatusRef = useRef(fetchFollowStatus);
  fetchFollowStatusRef.current = fetchFollowStatus;

  useEffect(() => {
    const loadFollowStatus = async () => {
      try {
        setLoading(true);
        const result = await fetchFollowStatusRef.current({ userId });
        setIsFollowing(result.isFollowing);
      } catch (error) {
        console.error("Failed to fetch follow status:", error);
        setIsFollowing(false);
      } finally {
        setLoading(false);
      }
    };

    if (userId && user?.id && user.id !== userId) {
      loadFollowStatus();
    }
  }, [userId, user?.id]);

  // The target a toggle is about; a result landing after it changed isn't
  // written.
  const pairKey = `${user?.id ?? ""}:${userId}`;
  const pairKeyRef = useRef(pairKey);
  pairKeyRef.current = pairKey;
  // A ref, so two calls in one tick are caught.
  const inFlightRef = useRef<string | null>(null);

  const toggleFollow = useCallback(async (): Promise<boolean> => {
    // Refused before sending, in a fixed order: not signed in, your own user
    // id, the status not loaded yet, a toggle already running.
    if (!user?.id) {
      throw sdkError(SDK_ERROR_CODES.notSignedIn, "[Sublay] toggleFollow: no signed-in user.");
    }
    if (user.id === userId) {
      throw sdkError(
        SDK_ERROR_CODES.invalidState,
        "[Sublay] toggleFollow: userId is the signed-in user.",
      );
    }
    if (isFollowing === null || loading) {
      throw sdkError(
        SDK_ERROR_CODES.notLoaded,
        "[Sublay] toggleFollow: the follow status hasn't loaded yet.",
      );
    }
    if (inFlightRef.current === pairKey) {
      throw sdkError(
        SDK_ERROR_CODES.inProgress,
        "[Sublay] toggleFollow: a toggle is already running.",
      );
    }

    const key = pairKey;
    inFlightRef.current = key;
    try {
      const next = !isFollowing;
      if (isFollowing) {
        await unfollowUserByUserId({ userId });
      } else {
        await followUser({ userId });
      }
      if (pairKeyRef.current === key) setIsFollowing(next);
      return next;
    } finally {
      if (inFlightRef.current === key) inFlightRef.current = null;
    }
  }, [isFollowing, loading, user?.id, userId, pairKey, followUser, unfollowUserByUserId]);

  return {
    isFollowing,
    loading,
    toggleFollow,
  };
}

export default useFollowManager;
