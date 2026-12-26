import { useState, useEffect, useCallback, useRef } from "react";
import useRequestConnection from "./useRequestConnection";
import useAcceptConnection from "./useAcceptConnection";
import useDeclineConnection from "./useDeclineConnection";
import useRemoveConnection from "./useRemoveConnection";
import useRemoveConnectionByUserId from "./useRemoveConnectionByUserId";
import useFetchConnectionStatus from "./useFetchConnectionStatus";
import useUser from "../../user/useUser";
import type { ConnectionRow } from "../../../interfaces/models/Connection";
import { SublayError, toSublayError } from "../../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../../errors/sdkErrorCodes";
import { handleError } from "../../../utils/handleError";

export interface UseConnectionManagerProps {
  userId: string;
}

/**
 * The signed-in user's connection with `userId`, as one value: the
 * connection's `status`, joined with its `type` while it is a request
 * (`"pending-sent"`: the signed-in user sent the request), or `"none"` when no
 * connection exists. A decline is private to the receiver: the requester sees
 * a declined request as `"pending-sent"`, and only the receiver sees
 * `"declined-received"` (they can still accept it).
 */
export type ConnectionState =
  | "none"
  | "pending-sent"
  | "pending-received"
  | "accepted"
  | "declined-received";

export interface UseConnectionManagerValues {
  connectionStatus: ConnectionState;
  connectionId: string | null;
  /** The connection row (`user` = `userId`), or null when there is none. */
  connection: ConnectionRow | null;
  loading: boolean;
  /**
   * The last status load's failure, or null. A failed load keeps the last
   * known status. Cleared by the next successful load.
   */
  error: SublayError | null;
  /**
   * Resolves with the request row. `message`: `null` (or an empty string) for
   * none. Rejects with a `SublayError` on failure, and before sending:
   * `sdk/not-signed-in`, `sdk/invalid-state` (your own user id, or a
   * connection already exists), `sdk/not-loaded` (the status is still loading).
   */
  sendConnectionRequest: (props?: { message?: string | null }) => Promise<ConnectionRow>;
  /** Resolves with the accepted row. Rejects like `sendConnectionRequest`. */
  acceptConnectionRequest: () => Promise<ConnectionRow>;
  /** Resolves with the declined row. Rejects like `sendConnectionRequest`. */
  declineConnectionRequest: () => Promise<ConnectionRow>;
  /** Rejects like `sendConnectionRequest`. */
  withdrawConnectionRequest: () => Promise<void>;
  /** Rejects like `sendConnectionRequest`. */
  disconnectUser: () => Promise<void>;
  /**
   * Removes an accepted connection or withdraws a sent request. A received
   * request isn't the signed-in user's to remove: `sdk/invalid-state`.
   */
  removeConnectionSmart: () => Promise<void>;
  /** A load: never rejects; a failure keeps the last status and sets `error`. */
  refreshConnectionStatus: () => Promise<void>;
}

function stateOf(connection: ConnectionRow | null): ConnectionState {
  if (!connection) return "none";
  if (connection.status === "accepted") return "accepted";
  if (connection.status === "declined") return "declined-received";
  return `pending-${connection.type}`;
}

function useConnectionManager({ userId }: UseConnectionManagerProps): UseConnectionManagerValues {
  const { user } = useUser();
  const signedInId = user?.id ?? null;

  const [connection, setConnection] = useState<ConnectionRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<SublayError | null>(null);

  const connectionStatus = stateOf(connection);
  const connectionId = connection?.id ?? null;

  const requestConnection = useRequestConnection();
  const acceptConnection = useAcceptConnection();
  const declineConnection = useDeclineConnection();
  const removeConnection = useRemoveConnection();
  const removeConnectionByUserId = useRemoveConnectionByUserId();
  const getConnectionStatus = useFetchConnectionStatus();

  // The pair the state is about. A result that lands after either changed is
  // not written.
  const pairKey = `${signedInId ?? ""}:${userId ?? ""}`;
  const pairKeyRef = useRef(pairKey);
  pairKeyRef.current = pairKey;
  // The pair the stored connection belongs to, and the latest load, so an
  // older load landing late doesn't overwrite a newer one.
  const loadedForRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);

  const loadConnectionStatus = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    if (!userId || !signedInId || signedInId === userId) {
      loadedForRef.current = null;
      setConnection(null);
      setError(null);
      setLoading(false);
      return;
    }

    const key = `${signedInId}:${userId}`;
    // Another pair's connection is never "the last known status" of this one.
    if (loadedForRef.current !== key) {
      loadedForRef.current = key;
      setConnection(null);
    }

    try {
      setLoading(true);
      const status = await getConnectionStatus({ userId });
      if (seq !== loadSeqRef.current) return;
      setConnection("connection" in status ? status.connection : null);
      setError(null);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      // A load: keep the last known status, report the failure in `error`.
      handleError(err, "Failed to fetch connection status:");
      setError(toSublayError(err));
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [userId, signedInId, getConnectionStatus]);

  useEffect(() => {
    loadConnectionStatus();
  }, [loadConnectionStatus]);

  // Refused before sending, in a fixed order: not signed in, your own user
  // id, the status still loading, a status the action doesn't apply to.
  const guard = useCallback(
    (fn: string, statusApplies: boolean) => {
      if (!signedInId) {
        throw sdkError(SDK_ERROR_CODES.notSignedIn, `[Sublay] ${fn}: no signed-in user.`);
      }
      if (!userId) {
        throw sdkError(SDK_ERROR_CODES.invalidInput, `[Sublay] ${fn}: no userId.`);
      }
      if (signedInId === userId) {
        throw sdkError(
          SDK_ERROR_CODES.invalidState,
          `[Sublay] ${fn}: userId is the signed-in user.`,
        );
      }
      if (loading) {
        throw sdkError(
          SDK_ERROR_CODES.notLoaded,
          `[Sublay] ${fn}: the connection status is still loading.`,
        );
      }
      if (!statusApplies) {
        throw sdkError(
          SDK_ERROR_CODES.invalidState,
          `[Sublay] ${fn}: doesn't apply to the connection status "${connectionStatus}".`,
        );
      }
    },
    [signedInId, userId, loading, connectionStatus],
  );

  // Writes a result only while the hook is still about the same pair.
  const writeIfSamePair = useCallback((key: string, next: ConnectionRow | null) => {
    if (pairKeyRef.current === key) setConnection(next);
  }, []);

  const sendConnectionRequest = useCallback(
    async ({ message }: { message?: string | null } = {}): Promise<ConnectionRow> => {
      guard("sendConnectionRequest", connectionStatus === "none");
      const key = pairKey;
      try {
        // A repeat of a request still pending, or a request to a user already
        // connected, answers 200 with that row, so the state catches up.
        const result = await requestConnection({ userId, message });
        writeIfSamePair(key, result);
        return result;
      } catch (err) {
        // `userId` sent the signed-in user a request meanwhile: the 409 body
        // carries that row, so the state shows it (ready to accept) while the
        // call still fails.
        const sublayError = toSublayError(err);
        if (sublayError.code === "connection/request-received" && sublayError.body?.connection) {
          writeIfSamePair(key, sublayError.body.connection as ConnectionRow);
        }
        throw sublayError;
      }
    },
    [guard, connectionStatus, pairKey, userId, requestConnection, writeIfSamePair]
  );

  // A request the signed-in user declined can still be accepted.
  const acceptConnectionRequest = useCallback(async (): Promise<ConnectionRow> => {
    guard(
      "acceptConnectionRequest",
      (connectionStatus === "pending-received" || connectionStatus === "declined-received") &&
        !!connectionId,
    );
    const key = pairKey;
    const result = await acceptConnection({ connectionId: connectionId! });
    writeIfSamePair(key, result);
    return result;
  }, [guard, connectionStatus, connectionId, pairKey, acceptConnection, writeIfSamePair]);

  const declineConnectionRequest = useCallback(async (): Promise<ConnectionRow> => {
    guard("declineConnectionRequest", connectionStatus === "pending-received" && !!connectionId);
    const key = pairKey;
    const result = await declineConnection({ connectionId: connectionId! });
    writeIfSamePair(key, result);
    return result;
  }, [guard, connectionStatus, connectionId, pairKey, declineConnection, writeIfSamePair]);

  const withdrawConnectionRequest = useCallback(async (): Promise<void> => {
    guard("withdrawConnectionRequest", connectionStatus === "pending-sent" && !!connectionId);
    const key = pairKey;
    await removeConnection({ connectionId: connectionId! });
    writeIfSamePair(key, null);
  }, [guard, connectionStatus, connectionId, pairKey, removeConnection, writeIfSamePair]);

  const disconnectUser = useCallback(async (): Promise<void> => {
    guard("disconnectUser", connectionStatus === "accepted" && !!connectionId);
    const key = pairKey;
    await removeConnection({ connectionId: connectionId! });
    writeIfSamePair(key, null);
  }, [guard, connectionStatus, connectionId, pairKey, removeConnection, writeIfSamePair]);

  // Removes what the signed-in user can remove: an accepted connection, or a
  // request they sent (withdrawn). A request they received is only the
  // requester's to withdraw, so this refuses then (`sdk/invalid-state`);
  // decline it with `declineConnectionRequest`.
  const removeConnectionSmart = useCallback(async (): Promise<void> => {
    guard(
      "removeConnectionSmart",
      connectionStatus === "accepted" || connectionStatus === "pending-sent",
    );
    const key = pairKey;
    await removeConnectionByUserId({ userId });
    writeIfSamePair(key, null);
  }, [guard, connectionStatus, pairKey, userId, removeConnectionByUserId, writeIfSamePair]);

  return {
    connectionStatus,
    connectionId,
    connection,
    loading,
    error,
    sendConnectionRequest,
    acceptConnectionRequest,
    declineConnectionRequest,
    withdrawConnectionRequest,
    disconnectUser,
    removeConnectionSmart,
    refreshConnectionStatus: loadConnectionStatus,
  };
}

export default useConnectionManager;
