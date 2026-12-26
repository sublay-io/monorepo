import { useState, useEffect, useCallback, useRef } from "react";
import useBlockUser from "./useBlockUser";
import useUnblockUser from "./useUnblockUser";
import useFetchBlockStatus from "./useFetchBlockStatus";
import useUser from "../../user/useUser";
import { SDK_ERROR_CODES, sdkError } from "../../../errors/sdkErrorCodes";

export interface UseBlockManagerProps {
  userId: string;
}

export interface UseBlockManagerValues {
  /** Whether the signed-in user blocks `userId` (null until loaded). */
  isBlocking: boolean | null;
  loading: boolean;
  /**
   * Resolves with the new state (`true` = now blocking). Rejects with a
   * `SublayError` on failure, and before sending: `sdk/not-signed-in`,
   * `sdk/invalid-state` (your own user id), `sdk/not-loaded` (the status
   * hasn't loaded), `sdk/in-progress` (a toggle is already running).
   */
  toggleBlock: () => Promise<boolean>;
}

function useBlockManager({ userId }: UseBlockManagerProps): UseBlockManagerValues {
  const { user } = useUser();

  const [isBlocking, setIsBlocking] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  const blockUser = useBlockUser();
  const unblockUser = useUnblockUser();
  const fetchBlockStatus = useFetchBlockStatus();

  // Keep a ref so the effect always calls the latest version without being in deps
  const fetchBlockStatusRef = useRef(fetchBlockStatus);
  fetchBlockStatusRef.current = fetchBlockStatus;

  useEffect(() => {
    const loadBlockStatus = async () => {
      try {
        setLoading(true);
        const result = await fetchBlockStatusRef.current({ userId });
        setIsBlocking(result.isBlocking);
      } catch (error) {
        console.error("Failed to fetch block status:", error);
        setIsBlocking(false);
      } finally {
        setLoading(false);
      }
    };

    if (userId && user?.id && user.id !== userId) {
      loadBlockStatus();
    }
  }, [userId, user?.id]);

  // The target a toggle is about; a result landing after it changed isn't
  // written.
  const pairKey = `${user?.id ?? ""}:${userId}`;
  const pairKeyRef = useRef(pairKey);
  pairKeyRef.current = pairKey;
  // A ref, so two calls in one tick are caught.
  const inFlightRef = useRef<string | null>(null);

  const toggleBlock = useCallback(async (): Promise<boolean> => {
    // Refused before sending, in a fixed order: not signed in, your own user
    // id, the status not loaded yet, a toggle already running.
    if (!user?.id) {
      throw sdkError(SDK_ERROR_CODES.notSignedIn, "[Sublay] toggleBlock: no signed-in user.");
    }
    if (user.id === userId) {
      throw sdkError(
        SDK_ERROR_CODES.invalidState,
        "[Sublay] toggleBlock: userId is the signed-in user.",
      );
    }
    if (isBlocking === null || loading) {
      throw sdkError(
        SDK_ERROR_CODES.notLoaded,
        "[Sublay] toggleBlock: the block status hasn't loaded yet.",
      );
    }
    if (inFlightRef.current === pairKey) {
      throw sdkError(
        SDK_ERROR_CODES.inProgress,
        "[Sublay] toggleBlock: a toggle is already running.",
      );
    }

    const key = pairKey;
    inFlightRef.current = key;
    try {
      const next = !isBlocking;
      if (isBlocking) {
        await unblockUser({ userId });
      } else {
        await blockUser({ userId });
      }
      if (pairKeyRef.current === key) setIsBlocking(next);
      return next;
    } finally {
      if (inFlightRef.current === key) inFlightRef.current = null;
    }
  }, [isBlocking, loading, user?.id, userId, pairKey, blockUser, unblockUser]);

  return {
    isBlocking,
    loading,
    toggleBlock,
  };
}

export default useBlockManager;
