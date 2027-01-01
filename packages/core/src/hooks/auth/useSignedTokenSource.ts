import { useEffect, useRef } from "react";
import {
  getSignedTokenSource,
  setSignedTokenSource,
  type SignedTokenSource,
} from "../../config/signedTokenSource";

/**
 * Registers the provider's `getSignedToken` prop for the auth thunks. The
 * latest function is always the one called, so an inline arrow function
 * re-created on every render is fine.
 */
export default function useSignedTokenSource(
  getSignedToken: SignedTokenSource | undefined
): void {
  const latest = useRef(getSignedToken);
  latest.current = getSignedToken;

  const provided = getSignedToken !== undefined;

  useEffect(() => {
    if (!provided) return;
    const registered: SignedTokenSource = () => latest.current?.();
    setSignedTokenSource(registered);
    return () => {
      // Only clear our own registration: another provider may have replaced it.
      if (getSignedTokenSource() === registered) setSignedTokenSource(undefined);
    };
  }, [provided]);
}
