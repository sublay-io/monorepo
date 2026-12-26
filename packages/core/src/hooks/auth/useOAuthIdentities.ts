import { useState, useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { SublayError, toSublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";

export interface OAuthIdentity {
  id: string;
  provider: string;
  providerAccountId: string;
  email: string | null;
  name: string | null;
  avatar: string | null;
  isVerified: boolean;
  createdAt: string;
}

export interface UseOAuthIdentitiesValues {
  identities: OAuthIdentity[];
  hasPassword: boolean;
  fetchIdentities: () => Promise<void>;
  /**
   * Unlinks an identity and removes it from `identities`. Rejects with a
   * `SublayError` on failure, also set in `error`.
   */
  unlinkIdentity: ({ identityId }: { identityId: string }) => Promise<void>;
  loading: boolean;
  error: SublayError | null;
}

function useOAuthIdentities(): UseOAuthIdentitiesValues {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();
  const [identities, setIdentities] = useState<OAuthIdentity[]>([]);
  const [hasPassword, setHasPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<SublayError | null>(null);

  const fetchIdentities = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await axios.get<{
        data: OAuthIdentity[];
        hasPassword: boolean;
      }>(`/${projectId}/oauth/identities`);
      setIdentities(response.data.data);
      setHasPassword(Boolean(response.data.hasPassword));
    } catch (err) {
      setError(toSublayError(err));
    } finally {
      setLoading(false);
    }
  }, [projectId, axios]);

  const unlinkIdentity = useCallback(
    async ({ identityId }: { identityId: string }): Promise<void> => {
      if (!projectId) {
        throw new SublayError("No project specified");
      }
      if (!identityId) {
        throw sdkError(SDK_ERROR_CODES.invalidInput, "[Sublay] unlinkIdentity: no identityId.");
      }
      setLoading(true);
      setError(null);
      try {
        await axios.delete(`/${projectId}/oauth/identities/${identityId}`);
        setIdentities((prev) => prev.filter((i) => i.id !== identityId));
      } catch (err) {
        // Still set for apps that render `error`; the rejection is the report.
        const sublayError = toSublayError(err);
        setError(sublayError);
        throw sublayError;
      } finally {
        setLoading(false);
      }
    },
    [projectId, axios]
  );

  return { identities, hasPassword, fetchIdentities, unlinkIdentity, loading, error };
}

export default useOAuthIdentities;
