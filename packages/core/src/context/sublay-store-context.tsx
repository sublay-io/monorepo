import React, { useEffect, useRef, useState } from "react";
import { Provider } from "react-redux";
import { sublayStore } from "../store";
import type { ReactNode } from "react";
import { useSublayDispatch, useSublaySelector } from "../store/hooks";
import { initializeAuthThunk } from "../store/slices/authThunks";
import { selectInitialized } from "../store/slices/authSlice";
import {
  selectAccountsReady,
  selectAccountManagerRegistered,
} from "../store/slices/accountsSlice";
import useAuthGate from "../hooks/auth/useAuthGate";
import useSignedTokenSource from "../hooks/auth/useSignedTokenSource";
import {
  wasSignedTokenExchanged,
  type SignedTokenSource,
} from "../config/signedTokenSource";

export interface SublayStoreProviderProps {
  children: ReactNode;
  projectId: string;
  signedToken?: string | null;
  /**
   * Called when the Sublay session ends while the app is running (the server
   * refused it): return a fresh signed token for the user your own login has
   * signed in, or null if nobody is. The SDK exchanges it for a new session.
   */
  getSignedToken?: SignedTokenSource;
}

/**
 * Component that initializes auth state in Redux
 * Must be inside the Redux Provider to dispatch actions
 */
const AuthInitializer: React.FC<{
  children: ReactNode;
  projectId: string;
  signedToken?: string | null;
  getSignedToken?: SignedTokenSource;
}> = ({ children, projectId, signedToken, getSignedToken }) => {
  const dispatch = useSublayDispatch();
  const accountsReady = useSublaySelector(selectAccountsReady);
  const accountManagerRegistered = useSublaySelector(selectAccountManagerRegistered);
  const [hasWaitedForManager, setHasWaitedForManager] = useState(false);
  // Read inside the effect, not a dependency: flipping to true must not
  // re-run the bootstrap.
  const initialized = useSublaySelector(selectInitialized);
  const initializedRef = useRef(initialized);
  initializedRef.current = initialized;

  // Holds outbound requests until the bootstrap below settles. `children` still
  // render immediately — only the requests wait.
  useAuthGate(projectId);
  useSignedTokenSource(getSignedToken);

  // Give AccountManager one microtask to register itself
  useEffect(() => {
    Promise.resolve().then(() => setHasWaitedForManager(true));
  }, []);

  useEffect(() => {
    // Still waiting for the microtask check
    if (!hasWaitedForManager) return;

    // If an AccountManager registered, wait until it signals ready
    if (accountManagerRegistered && !accountsReady) return;

    // A token the SDK already exchanged itself, into the session it holds
    // now (the app passed what its `getSignedToken` returned back in as the
    // prop): exchanging it again would start a second session for nothing.
    if (initializedRef.current && wasSignedTokenExchanged(signedToken)) return;

    // Either: no AccountManager (core-only user) OR AccountManager is ready
    dispatch(initializeAuthThunk({ projectId, signedToken }));
  }, [dispatch, projectId, signedToken, hasWaitedForManager, accountManagerRegistered, accountsReady]);

  return <>{children}</>;
};

/**
 * Redux store provider for Sublay
 * This component provides the Redux store and initializes auth state
 */
export const SublayStoreProvider: React.FC<SublayStoreProviderProps> = ({ 
  children,
  projectId,
  signedToken,
  getSignedToken,
}) => {
  return (
    <Provider store={sublayStore}>
      <AuthInitializer
        projectId={projectId}
        signedToken={signedToken}
        getSignedToken={getSignedToken}
      >
        {children}
      </AuthInitializer>
    </Provider>
  );
};

// Clean Redux-only architecture
// Always integrated with SublayProvider

export default SublayStoreProvider;