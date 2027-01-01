import axios, {
  AxiosInstance,
  InternalAxiosRequestConfig,
} from "axios";
import { readJwtExp, readJwtSub } from "./jwt";

const BASE_URL = "https://api.sublay.io/v8";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface ClientConfig {
  projectId: string;
  /**
   * Optional tokens to hydrate the SDK on init (SDK-managed mode) — e.g. tokens
   * the host app persisted from a previous session.
   */
  initialTokens?: AuthTokens;
  /**
   * Optional async hook returning the current access token. **Providing it puts
   * the SDK in "host-managed" mode**: the host owns the token and its refresh,
   * and the SDK never stores or refreshes tokens itself.
   */
  getToken?: () =>
    | string
    | null
    | undefined
    | Promise<string | null | undefined>;
  /**
   * Called whenever the SDK sets, rotates, or clears tokens (SDK-managed mode
   * only). Receives `null` on sign-out. Use it to persist tokens so a session
   * survives a reload.
   */
  onAuthChange?: (tokens: AuthTokens | null) => void;
  /**
   * For apps that sign users in with their own login (SDK-managed mode only).
   * Called when the server refuses the session while the app is running:
   * return a fresh signed token for the user your login has signed in, or
   * null if nobody is. The SDK exchanges it for a new session instead of
   * signing the user out.
   */
  getSignedToken?: () =>
    | string
    | null
    | undefined
    | Promise<string | null | undefined>;
}

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

/** What `/auth/request-new-access-token` answers. */
export interface RefreshSessionResponse {
  success: true;
  accessToken: string;
  refreshToken: string;
  user: unknown;
}

/**
 * The outcome of one refresh. `refused` means the server rejected the refresh
 * token itself (the session ended): the SDK has then signed the user out.
 */
type RefreshOutcome =
  | { ok: true; data: RefreshSessionResponse }
  | { ok: false; error: unknown; refused: boolean };

/**
 * How close to its expiry an access token may get before the SDK renews it
 * ahead of a request (the same margin `@sublay/core` uses).
 */
const EXPIRY_SKEW_MS = 60_000;

/**
 * How long the SDK waits for `getSignedToken`. Every request that needs the
 * session waits on it, so one that never settles counts as "no token".
 */
const SIGNED_TOKEN_TIMEOUT_MS = 15_000;

const SESSION_CHANGED_MESSAGE = "The session changed during the refresh.";

/**
 * The `code` of the error a request fails with when the session ended and
 * `getSignedToken` signed in a different user.
 */
export const SESSION_USER_CHANGED_CODE = "sdk/session-user-changed";

export const SESSION_USER_CHANGED_MESSAGE =
  "The session ended, and your app signed in a different user. The request was not sent.";

/**
 * Requests the early renewal skips:
 * - sign-out and request-new-access-token send the refresh token in their
 *   body. They read it before the request goes out, so renewing in between
 *   would rotate it under them and they would send a spent one;
 * - the rest start a new session or work without one. Renewing the old
 *   session first would spend a rotation (and count the old user as active
 *   this month) for nothing, and a dead or unreachable old session would make
 *   the new sign-in fail before it is sent.
 */
const NO_EARLY_REFRESH_PATHS = [
  "/auth/request-new-access-token",
  "/auth/sign-out",
  "/auth/sign-in",
  "/auth/sign-up",
  "/auth/verify-external-user",
  "/auth/request-password-reset",
  "/auth/reset-password",
  "/auth/verify-email",
  "/oauth/authorize",
];

/**
 * A refresh the server refused: the refresh token is expired, revoked, reused,
 * or its user is gone. Every such answer is a 401/403 (or a 404
 * `auth/user-not-found`) with an `auth/...` code. Anything else (no network, a
 * 5xx, a 429, a 403 from a proxy or a project-level gate) says nothing about
 * the session, so the tokens are kept.
 */
function isSessionRefusal(error: unknown): boolean {
  const response = (
    error as { response?: { status?: number; data?: { code?: unknown } } }
  )?.response;
  const status = response?.status;
  const code = response?.data?.code;
  if (status === 401 || status === 403) {
    return typeof code === "string" && code.startsWith("auth/");
  }
  return status === 404 && code === "auth/user-not-found";
}

function pathOf(url: string | undefined): string {
  return (url ?? "").split("?")[0];
}

export class SublayHttpClient {
  projectInstance: AxiosInstance;

  private readonly baseURL: string;
  private readonly hostManaged: boolean;
  private readonly getToken?: ClientConfig["getToken"];
  private readonly onAuthChange?: ClientConfig["onAuthChange"];
  private readonly getSignedToken?: ClientConfig["getSignedToken"];

  private accessToken: string | null;
  private refreshToken: string | null;
  /** Shared so concurrent refreshes become a single one (mutex). */
  private refreshPromise: Promise<RefreshOutcome> | null = null;
  /**
   * An access token, still valid, that an early renewal already failed for
   * (no network, a server error). It goes out as-is until it expires, rather
   * than every request retrying the renewal.
   */
  private earlyRefreshFailedFor: string | null = null;
  /**
   * Set when a token the server has just issued already reads as about to
   * expire. A fresh token lasts 30 minutes, so that means the device clock is
   * wrong: renewing early is abandoned (it would renew on every request) and
   * the 401/403 fallback carries on. Cleared when a token that reads as valid
   * arrives, i.e. the clock is right again.
   */
  private clockUnreliable = false;
  /** The last expired token `getToken` returned that was warned about. */
  private warnedExpiredHostToken: string | null = null;

  constructor({
    projectId,
    initialTokens,
    getToken,
    onAuthChange,
    getSignedToken,
  }: ClientConfig) {
    this.baseURL = `${BASE_URL}/${projectId}`;
    this.getToken = getToken;
    this.onAuthChange = onAuthChange;
    this.getSignedToken = getSignedToken;
    this.hostManaged = Boolean(getToken);
    this.accessToken = initialTokens?.accessToken ?? null;
    this.refreshToken = initialTokens?.refreshToken ?? null;

    this.projectInstance = axios.create({
      baseURL: this.baseURL,
      headers: { "Content-Type": "application/json" },
    });

    // Request: attach the bearer token. An explicit Authorization header on a
    // request always wins. Host-managed mode reads from getToken; SDK-managed
    // mode reads the in-memory token, renewing it first when it is expired or
    // about to expire. Endpoints where sign-in is optional don't refuse an
    // expired token, they answer as if nobody were signed in, so waiting for a
    // 401/403 would silently turn the user into a stranger there.
    this.projectInstance.interceptors.request.use(async (config) => {
      if (config.headers.Authorization) return config;
      const token = this.hostManaged
        ? await this.readHostToken()
        : NO_EARLY_REFRESH_PATHS.includes(pathOf(config.url))
          ? this.accessToken
          : await this.tokenForRequest();
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });

    // Response: on a bare auth failure, refresh once and retry the original
    // request. Only a 401/403 with no error `code` means a missing or expired
    // access token — the auth middleware sends `401` for an absent token and
    // `403` for one that fails verification. Every other 401/403 carries a
    // `code` (`*/forbidden`, `user/suspended`, plan errors, …): a refresh can't
    // fix those, so they are surfaced as-is rather than rotating the token and
    // repeating the request for nothing.
    this.projectInstance.interceptors.response.use(
      (response) => response,
      async (error) => {
        const prevRequest = error?.config as RetryableConfig | undefined;
        const status = error?.response?.status;
        const isBareAuthFailure =
          (status === 401 || status === 403) && !error?.response?.data?.code;
        if (!isBareAuthFailure || !prevRequest || prevRequest._retry) {
          return Promise.reject(error);
        }
        prevRequest._retry = true;

        let newToken: string | null | undefined = null;
        if (this.hostManaged) {
          // The host owns refresh; re-read getToken once in case it rotated.
          // If the token is unchanged or absent, surface the original error.
          const fresh = await this.getToken?.();
          if (
            fresh &&
            `Bearer ${fresh}` !== prevRequest.headers?.Authorization
          ) {
            newToken = fresh;
          }
        } else {
          // Nothing to refresh with (signed out): the original error stands.
          if (!this.refreshToken) return Promise.reject(error);
          const outcome = await this.refreshSession();
          // The refresh's own error says why (the session ended, no network…).
          if (!outcome.ok) return Promise.reject(outcome.error);
          newToken = outcome.data.accessToken;
        }

        if (!newToken) return Promise.reject(error);
        prevRequest.headers.Authorization = `Bearer ${newToken}`;
        return this.projectInstance(prevRequest);
      }
    );
  }

  /**
   * The SDK's own in-memory access token (SDK-managed mode). Distinct from the
   * `init({ getToken })` host hook, which supplies a token in host-managed mode.
   */
  getAccessToken(): string | null {
    return this.accessToken;
  }

  getRefreshToken(): string | null {
    return this.refreshToken;
  }

  /**
   * The `Authorization` header value (`Bearer <token>`) for the active auth
   * mode, or `undefined` if there is no token. Host-managed mode reads the
   * `getToken` hook; SDK-managed mode reads the in-memory access token,
   * renewing it first like every other request. Use this for requests that
   * bypass `projectInstance` (e.g. the SSE `askContent` stream, which needs
   * `fetch` rather than axios). Rejects when the token has expired and can't
   * be renewed.
   */
  async getAuthHeader(): Promise<string | undefined> {
    const token = this.hostManaged
      ? await this.readHostToken()
      : await this.tokenForRequest();
    return token ? `Bearer ${token}` : undefined;
  }

  /** Store a full token pair (SDK-managed mode only; no-op when host-managed). */
  setTokens(tokens: AuthTokens): void {
    if (this.hostManaged) return;
    this.accessToken = tokens.accessToken;
    this.refreshToken = tokens.refreshToken;
    this.noteNewAccessToken(tokens.accessToken);
    this.onAuthChange?.({
      accessToken: this.accessToken,
      refreshToken: this.refreshToken,
    });
  }

  /** Update just the access token, e.g. after a refresh (no-op when host-managed). */
  setAccessToken(accessToken: string): void {
    if (this.hostManaged) return;
    this.accessToken = accessToken;
    this.noteNewAccessToken(accessToken);
    if (this.refreshToken) {
      this.onAuthChange?.({ accessToken, refreshToken: this.refreshToken });
    }
  }

  /** Clear tokens and notify with null (SDK-managed mode only). */
  clearTokens(): void {
    if (this.hostManaged) return;
    this.accessToken = null;
    this.refreshToken = null;
    this.onAuthChange?.(null);
  }

  /**
   * Refresh the session with the in-memory refresh token and store the new
   * pair. A single shared promise (mutex) means concurrent callers — the
   * request and response interceptors, `getAuthHeader` and a manual
   * `auth.requestNewAccessToken` — cause only one refresh. The call goes
   * through a bare axios (not `projectInstance`) so it never re-enters the
   * interceptors.
   *
   * When the server refuses the refresh token (the session ended), the SDK
   * first asks `getSignedToken` for a fresh signed token, when one is
   * configured (`recoverWithSignedToken`). Without one, it clears its tokens,
   * which calls `onAuthChange(null)`: the user is signed out. Any other
   * failure keeps the tokens.
   */
  refreshSession(): Promise<RefreshOutcome> {
    if (!this.refreshToken) {
      return Promise.resolve({
        ok: false,
        error: new Error("No refresh token is stored."),
        refused: false,
      });
    }
    if (!this.refreshPromise) {
      const sent = this.refreshToken;
      this.refreshPromise = axios
        .post<RefreshSessionResponse>(
          `${this.baseURL}/auth/request-new-access-token`,
          { refreshToken: sent }
        )
        .then((res): RefreshOutcome => {
          // The tokens changed while the refresh was in flight (a sign-in, a
          // sign-out, setTokens): don't overwrite them with the old session's.
          if (this.refreshToken !== sent) {
            return {
              ok: false,
              error: new Error(SESSION_CHANGED_MESSAGE),
              refused: false,
            };
          }
          const { accessToken, refreshToken: rotated } = res.data;
          // The server ROTATES the refresh token on every refresh (with reuse
          // detection): the presented token is revoked and a new one returned.
          // Persist the new pair, or the next refresh re-sends a revoked token
          // and trips reuse detection — destroying the whole session family.
          if (rotated) this.setTokens({ accessToken, refreshToken: rotated });
          else this.setAccessToken(accessToken);
          return { ok: true, data: res.data };
        })
        .catch(async (error: unknown): Promise<RefreshOutcome> => {
          const refused = isSessionRefusal(error);
          if (!refused || this.refreshToken !== sent) {
            return { ok: false, error, refused };
          }
          // An app with its own login may have a fresh signed token for the
          // user: then the session is replaced instead of ended.
          const recovered = await this.recoverWithSignedToken(sent);
          if (recovered) return recovered;
          if (this.refreshToken === sent) this.clearTokens();
          return { ok: false, error, refused };
        })
        .finally(() => {
          this.refreshPromise = null;
        });
    }
    return this.refreshPromise;
  }

  /**
   * After the server refused the session: asks `getSignedToken` for a fresh
   * signed token and exchanges it for a new session. Null means "no recovery"
   * (no hook, no token, or the token was refused), and the caller signs out.
   *
   * - The same user comes back: the new session is stored and the refresh
   *   succeeds.
   * - Another user comes back: the new session is stored (the app's login
   *   says who is signed in), but the refresh fails, so a request made as the
   *   old user isn't sent as someone else.
   * - The tokens changed meanwhile (a sign-in, a sign-out): nothing is
   *   written, and a session minted in between is signed back out.
   */
  private async recoverWithSignedToken(
    sent: string
  ): Promise<RefreshOutcome | null> {
    const hook = this.getSignedToken;
    if (!hook) return null;

    const stale = (): RefreshOutcome => ({
      ok: false,
      error: new Error(SESSION_CHANGED_MESSAGE),
      refused: false,
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    let signedToken: string | null | undefined;
    try {
      signedToken = await Promise.race([
        Promise.resolve()
          .then(() => hook())
          .catch((error: unknown) => {
            console.error("Sublay: getSignedToken failed:", error);
            return null;
          }),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), SIGNED_TOKEN_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }

    if (this.refreshToken !== sent) return stale();
    if (typeof signedToken !== "string" || !signedToken.trim()) return null;

    let data: RefreshSessionResponse;
    try {
      const res = await axios.post<RefreshSessionResponse>(
        `${this.baseURL}/auth/verify-external-user`,
        { userJwt: signedToken }
      );
      data = res.data;
    } catch {
      return null;
    }

    if (this.refreshToken !== sent) {
      if (data?.refreshToken) {
        axios
          .post(`${this.baseURL}/auth/sign-out`, {
            refreshToken: data.refreshToken,
          })
          .catch(() => {});
      }
      return stale();
    }
    if (!data?.accessToken || !data.refreshToken) return null;

    this.setTokens({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });

    const refusedUserId = readJwtSub(sent);
    const newUserId = (data.user as { id?: unknown } | null | undefined)?.id;
    if (refusedUserId && newUserId !== refusedUserId) {
      return {
        ok: false,
        error: Object.assign(new Error(SESSION_USER_CHANGED_MESSAGE), {
          code: SESSION_USER_CHANGED_CODE,
        }),
        refused: true,
      };
    }
    return { ok: true, data };
  }

  /**
   * The access token a request should carry in SDK-managed mode: the stored
   * one, or a renewed one when it is expired or within a minute of expiring.
   *
   * When the renewal fails:
   * - the server refused the session: the SDK has signed the user out, and
   *   the request fails with the refresh's error;
   * - anything else, with the token already expired: the request fails with
   *   the refresh's error, rather than going out as a signed-out one;
   * - anything else, with the token still valid: it goes out as-is.
   */
  private async tokenForRequest(): Promise<string | null> {
    const token = this.accessToken;
    if (!token || !this.refreshToken || this.clockUnreliable) return token;

    const expiresAt = readJwtExp(token);
    // An unreadable expiry is "don't know", not "expired": renewing on it
    // would spend the refresh token for nothing. The 401/403 fallback stays.
    if (expiresAt === null) return token;
    const timeLeft = expiresAt - Date.now();
    if (timeLeft >= EXPIRY_SKEW_MS) return token;

    const expired = timeLeft <= 0;
    if (!expired && token === this.earlyRefreshFailedFor) return token;

    const outcome = await this.refreshSession();
    if (outcome.ok) {
      this.earlyRefreshFailedFor = null;
      const fresh = outcome.data.accessToken;
      if (this.isExpiringSoon(fresh)) this.clockUnreliable = true;
      return fresh;
    }
    if (outcome.refused || expired) throw outcome.error;
    this.earlyRefreshFailedFor = token;
    return token;
  }

  /**
   * Host-managed mode: the token `getToken` returns, sent as-is. The SDK can't
   * renew it, so an expired one gets a console warning (once per token): it
   * would quietly turn requests into signed-out ones where sign-in is
   * optional. It isn't refused, because the only evidence is the device
   * clock, and a wrong clock would block every request.
   */
  private async readHostToken(): Promise<string | null | undefined> {
    const token = await this.getToken?.();
    if (token && token !== this.warnedExpiredHostToken) {
      const expiresAt = readJwtExp(token);
      if (expiresAt !== null && expiresAt <= Date.now()) {
        this.warnedExpiredHostToken = token;
        console.warn(
          "Sublay: getToken returned an expired access token. Where sign-in " +
            "is optional the server treats the request as signed out. Return " +
            "a token that is still valid (renew it before it expires)."
        );
      }
    }
    return token;
  }

  private isExpiringSoon(token: string): boolean {
    const expiresAt = readJwtExp(token);
    return expiresAt !== null && expiresAt - Date.now() < EXPIRY_SKEW_MS;
  }

  /** A newly stored token that reads as valid means the clock is right again. */
  private noteNewAccessToken(token: string): void {
    if (this.clockUnreliable && !this.isExpiringSoon(token)) {
      this.clockUnreliable = false;
    }
  }
}
