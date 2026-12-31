import type { AuthUser } from "../interfaces/User";
import type { VerifyAccessTokenInactiveReason } from "../modules/auth/verifyAccessToken";

/**
 * Lets `req.sublayUser` type-check in an Express app. Merges into Express's
 * own `Request` when `@types/express` is installed, and does nothing otherwise.
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `sublayAuth`: the signed-in Sublay user who sent this request. */
      sublayUser?: AuthUser;
    }
  }
}

/** The part of `SublayClient` the middleware uses. */
interface VerifiesAccessTokens {
  auth: {
    verifyAccessToken(data: { accessToken: string }): Promise<
      | { active: true; user: AuthUser; sessionId: string; expiresAt: string }
      | { active: false; reason: VerifyAccessTokenInactiveReason }
    >;
  };
}

interface MinimalRequest {
  headers: Record<string, string | string[] | undefined>;
  sublayUser?: AuthUser;
}

interface MinimalResponse {
  status(code: number): { json(body: unknown): unknown };
}

/**
 * What `sublayAuth` passes to `next(err)` when it can't get an answer from
 * Sublay (no network, a wrong service key, a rate limit, a server error). It
 * carries only Sublay's HTTP status and error code, never the request that
 * failed, so logging it can't leak your service key or the user's token. It
 * has no `status` property, so Express's default handler answers 500.
 */
export class SublayAuthError extends Error {
  /** Sublay's HTTP status, or `null` when no response came back. */
  readonly sublayStatus: number | null;
  /** Sublay's error code (for example `request/rate-limited`), or `null`. */
  readonly sublayCode: string | null;

  constructor(sublayStatus: number | null, sublayCode: string | null) {
    super(
      sublayStatus === null
        ? "Couldn't reach Sublay to check the access token."
        : `Sublay refused the access-token check (${sublayStatus}${sublayCode ? ` ${sublayCode}` : ""}).`
    );
    this.name = "SublayAuthError";
    this.sublayStatus = sublayStatus;
    this.sublayCode = sublayCode;
  }
}

function toSublayAuthError(err: unknown): SublayAuthError {
  const response = (err as { response?: { status?: unknown; data?: { code?: unknown } } } | null)
    ?.response;
  const status = typeof response?.status === "number" ? response.status : null;
  const code = typeof response?.data?.code === "string" ? response.data.code : null;
  return new SublayAuthError(status, code);
}

/**
 * Why `sublayAuth` refused a request: `missing` when it carried no
 * `Authorization: Bearer <access token>` header, otherwise the reason Sublay
 * gave for the token.
 */
export type SublayAuthRefusalReason = "missing" | VerifyAccessTokenInactiveReason;

/**
 * Express middleware for your own routes: reads the Sublay access token from
 * `Authorization: Bearer <token>`, checks it with Sublay, and sets
 * `req.sublayUser`. A request with no token, or a token that isn't active,
 * gets `401 { error, reason }` and never reaches your handler. When Sublay
 * can't answer, a `SublayAuthError` goes to `next(err)`.
 */
export function sublayAuth(sublay: VerifiesAccessTokens) {
  return async (
    req: MinimalRequest,
    res: MinimalResponse,
    next: (err?: unknown) => void
  ): Promise<void> => {
    const refuse = (reason: SublayAuthRefusalReason) => {
      res.status(401).json({ error: "Sign in required.", reason });
    };
    const header = req.headers["authorization"];
    const match = typeof header === "string" ? /^Bearer\s+(\S+)\s*$/i.exec(header) : null;
    if (!match) {
      refuse("missing");
      return;
    }
    let result: Awaited<ReturnType<VerifiesAccessTokens["auth"]["verifyAccessToken"]>>;
    try {
      result = await sublay.auth.verifyAccessToken({ accessToken: match[1] });
    } catch (err) {
      next(toSublayAuthError(err));
      return;
    }
    if (!result.active) {
      refuse(result.reason);
      return;
    }
    req.sublayUser = result.user;
    next();
  };
}
