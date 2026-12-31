import { SublayHttpClient } from "../../core/client";
import { AuthUser } from "../../interfaces/User";

export interface RequestNewAccessTokenProps {
  /** Defaults to the SDK's stored refresh token (SDK-managed mode). */
  refreshToken?: string;
}

/**
 * A new session: a fresh access token, the rotated refresh token (the SDK
 * stores it in place of the one sent) and the signed-in user.
 */
export interface RequestNewAccessTokenResponse {
  success: true;
  accessToken: string;
  /** The server rotates the refresh token on every refresh and returns the new one. */
  refreshToken: string;
  user: AuthUser;
}

/**
 * Manually rotate the access token. In SDK-managed mode the SDK renews the
 * access token itself before it expires (and again on a 401/403 with no error
 * `code`), so this is rarely needed directly; it's exposed for parity and for
 * host-managed callers that own their own refresh flow.
 *
 * With no `refreshToken` passed, the stored one is used, through the same
 * single refresh the SDK runs on its own, so a manual call and an automatic
 * one never send the same refresh token twice. If the server refuses it (the
 * session ended), the SDK clears its tokens and calls `onAuthChange(null)`.
 */
export async function requestNewAccessToken(
  client: SublayHttpClient,
  data?: RequestNewAccessTokenProps
): Promise<RequestNewAccessTokenResponse> {
  if (!data?.refreshToken && client.getRefreshToken()) {
    const outcome = await client.refreshSession();
    if (!outcome.ok) throw outcome.error;
    return outcome.data as RequestNewAccessTokenResponse;
  }

  const refreshToken = data?.refreshToken ?? client.getRefreshToken();
  if (!refreshToken) {
    throw new Error(
      "requestNewAccessToken: no refresh token available (none stored and none provided)."
    );
  }
  const response =
    await client.projectInstance.post<RequestNewAccessTokenResponse>(
      "/auth/request-new-access-token",
      { refreshToken }
    );
  // Persist the rotated refresh token (SDK-managed mode); a no-op in
  // host-managed mode where the host owns token storage.
  const { accessToken, refreshToken: rotated } = response.data;
  if (rotated) client.setTokens({ accessToken, refreshToken: rotated });
  else client.setAccessToken(accessToken);
  return response.data;
}
