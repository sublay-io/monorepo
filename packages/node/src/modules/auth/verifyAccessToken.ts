import { SublayHttpClient } from "../../core/client";
import { AuthUser } from "../../interfaces/User";

export interface VerifyAccessTokenProps {
  /** The user's access token, as the app's frontend sent it to your backend. */
  accessToken: string;
}

/**
 * Why a token is not active:
 * - `expired`: a real token of this project, past its expiry. The frontend
 *   can refresh it and retry.
 * - `invalid`: forged, broken, not a user access token, or from another
 *   project.
 * - `signed-out`: the session ended, the user no longer exists, or the project
 *   requires email verification before sign-in and the account isn't verified.
 */
export type VerifyAccessTokenInactiveReason = "expired" | "invalid" | "signed-out";

export type VerifyAccessTokenResponse =
  | {
      active: true;
      /** The signed-in user's account record. A suspended user is active; see `suspensions`. */
      user: AuthUser;
      /** The session the token belongs to. */
      sessionId: string;
      /** When the access token expires (ISO 8601). */
      expiresAt: string;
    }
  | {
      active: false;
      reason: VerifyAccessTokenInactiveReason;
    };

/**
 * Checks which user an access token belongs to. Every call asks Sublay, so a
 * sign-out or deletion takes effect on the next check.
 */
export async function verifyAccessToken(
  client: SublayHttpClient,
  data: VerifyAccessTokenProps
): Promise<VerifyAccessTokenResponse> {
  const response = await client.projectInstance.post<VerifyAccessTokenResponse>(
    "/auth/verify-access-token",
    data
  );
  return response.data;
}
