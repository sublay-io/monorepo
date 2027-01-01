import React, { createContext } from "react";
import useProjectData, {
  UseProjectDataProps,
  UseProjectDataValues,
} from "../hooks/projects/useProjectData";
import { SublayStoreProvider } from "./sublay-store-context";
import { SublayError } from "../errors/SublayError";
import type { SignedTokenSource } from "../config/signedTokenSource";

export interface SublayContextProps extends UseProjectDataProps {
  signedToken?: string | null | undefined;
  /**
   * Called when the Sublay session ends while the app is running (the server
   * refused it): return a fresh signed token for the user your own login has
   * signed in, or null if nobody is. The SDK exchanges it for a new session.
   */
  getSignedToken?: SignedTokenSource;
  children: React.ReactNode;
}

export interface SublayContextValues extends UseProjectDataValues {}

export const SublayContext = createContext<SublayContextValues>({
  projectId: "",
  project: null,
});

export const SublayProvider: React.FC<SublayContextProps> = ({
  projectId,
  signedToken,
  getSignedToken,
  children,
}: SublayContextProps) => {
  const data = useProjectData({ projectId });

  if (!projectId)
    throw new SublayError("projectId in SublayProvider is " + typeof projectId);

  return (
    <SublayContext.Provider value={data}>
      <SublayStoreProvider
        projectId={projectId}
        signedToken={signedToken}
        getSignedToken={getSignedToken}
      >
        {children}
      </SublayStoreProvider>
    </SublayContext.Provider>
  );
};
