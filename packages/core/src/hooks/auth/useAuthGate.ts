import { useEffect, useState } from "react";
import { useStore } from "react-redux";
import type { SublayState } from "../../store/sublayReducers";
import {
  armAuthGate,
  syncAuthGate,
  setAuthGateRefresher,
} from "../../config/authGate";
import { renewSessionThunk } from "../../store/slices/authThunks";
import { toAuthError } from "./useAuth";
import { useSublayDispatch } from "../../store/hooks";

/**
 * Keeps the request-path auth gate (`config/authGate`) in step with the store.
 * Mounted by both providers — `SublayStoreProvider` (store mode) and
 * `SublayIntegrationProvider` (integration mode) — because the gate has to work
 * regardless of whose store is underneath.
 *
 * Arming happens in the render body rather than an effect: React runs child
 * effects before parent effects, so a gate armed in the provider's effect would
 * already have let through the mount-time requests it exists to hold.
 *
 * State is mirrored via a raw `store.subscribe` instead of `useSelector` so
 * token rotations don't re-render the provider — and through it, every app that
 * mounts Sublay at its root.
 */
export default function useAuthGate(projectId: string): void {
  const store = useStore();
  const dispatch = useSublayDispatch();

  // Lazy initializer: runs once, during this component's render, which is
  // strictly before any child renders or schedules an effect.
  // `armAuthGate` is itself a no-op during SSR — see its own guard.
  useState(() => {
    armAuthGate();
    return null;
  });

  useEffect(() => {
    const sync = () => {
      const state = store.getState() as { sublay?: SublayState };
      syncAuthGate({
        accessToken: state.sublay?.auth?.accessToken ?? null,
        initialized: state.sublay?.auth?.initialized ?? false,
        hasRefreshToken: Boolean(state.sublay?.auth?.refreshToken),
      });
    };

    sync();
    return store.subscribe(sync);
  }, [store]);

  useEffect(() => {
    // Bound refresher for pre-emptive rotation of a near-expiry token. Shares
    // the single-flight lock in `refreshAccessToken` with the response
    // interceptor's reactive 403 path, so a burst of waking requests rotates
    // the refresh token exactly once.
    setAuthGateRefresher(async () => {
      if (!projectId) return undefined;

      // `renewSessionThunk` signs the user out when the server refuses the
      // session. A failure THROWS, carrying the reason: the gate catches it and
      // fails only the request whose token can no longer be used (expired, or
      // the session ended), and sends a still-valid one as-is. See
      // `getAuthorizedToken` in `config/authGate.ts`.
      const result = await dispatch(renewSessionThunk({ projectId }));
      if (renewSessionThunk.fulfilled.match(result) && result.payload) {
        return result.payload;
      }
      throw toAuthError(result.payload ?? "Failed to request a new access token");
    });

    // Deliberately no cleanup. Clearing on unmount is worse than leaving a
    // stale closure: with two providers mounted, unmounting one would strip the
    // survivor's refresher (this effect's deps wouldn't re-run to restore it),
    // silently dropping pre-emptive rotation back to the reactive 403 path. A
    // later mount overwrites this registration anyway.
  }, [projectId, dispatch]);
}
