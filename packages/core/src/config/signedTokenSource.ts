// The app's `getSignedToken` provider prop, reachable from the auth thunks.
//
// Apps that sign users in with their own login hand the SDK a short-lived
// signed JWT. When the Sublay session later ends (the server refuses the
// refresh token), the token the SDK was given has almost always expired, so
// the SDK asks the app for a fresh one instead. See `recoverExternalSession`
// in `store/slices/authThunks.ts`.
//
// Module-level, like the auth gate's refresher: one store per app. Registered
// from an effect, never during render, so a server render never leaves one
// request's function here for another.

export type SignedTokenSource = () =>
  | Promise<string | null | undefined>
  | string
  | null
  | undefined;

/**
 * How long the SDK waits for the app's `getSignedToken`. Every request that
 * needs the session waits on it, so a call that never settles must not hold
 * them forever: after this it counts as "no token".
 */
export const SIGNED_TOKEN_TIMEOUT_MS = 15_000;

let source: SignedTokenSource | undefined;
let timeoutMs = SIGNED_TOKEN_TIMEOUT_MS;
/**
 * The last token the SDK exchanged on its own. `SublayStoreProvider`
 * exchanges `signedToken` whenever the prop changes, and an app that also
 * passes what `getSignedToken` returned back in as the prop would otherwise
 * have the same token exchanged twice.
 */
let lastExchanged: string | null = null;

export function setSignedTokenSource(next: SignedTokenSource | undefined): void {
  source = next;
}

export function getSignedTokenSource(): SignedTokenSource | undefined {
  return source;
}

export function hasSignedTokenSource(): boolean {
  return source !== undefined;
}

/**
 * Asks the app for a fresh signed token. Resolves with null when there is no
 * source, it returns nothing, it throws, or it takes longer than
 * `SIGNED_TOKEN_TIMEOUT_MS`.
 */
export async function requestSignedToken(): Promise<string | null> {
  const current = source;
  if (!current) return null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
    (timer as unknown as { unref?: () => void }).unref?.();
  });

  try {
    const token = await Promise.race([
      Promise.resolve()
        .then(() => current())
        .catch((error: unknown) => {
          console.error("Sublay: getSignedToken failed:", error);
          return null;
        }),
      timeout,
    ]);
    return typeof token === "string" && token.trim() ? token : null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function markSignedTokenExchanged(token: string): void {
  lastExchanged = token;
}

/** True when the SDK itself already exchanged this exact token. */
export function wasSignedTokenExchanged(token: string | null | undefined): boolean {
  return Boolean(token) && token === lastExchanged;
}

/** Test seam — the module-level state above is shared across a whole run. */
export function resetSignedTokenSource(options?: { timeoutMs?: number }): void {
  source = undefined;
  lastExchanged = null;
  timeoutMs = options?.timeoutMs ?? SIGNED_TOKEN_TIMEOUT_MS;
}
