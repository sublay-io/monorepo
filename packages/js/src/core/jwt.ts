// Reads the expiry of the tokens the SDK holds, WITHOUT verifying them. The
// server is the only authority on whether a token is valid: this is only for
// the local decision "is this token worth renewing before it goes out".
//
// A small copy of `@sublay/core`'s `utils/jwt.ts`: this package doesn't depend
// on core (that would pull React into a framework-agnostic SDK).

/**
 * base64url -> UTF-8 string, or null for anything that isn't base64url. Adds
 * the padding base64url strips, and re-decodes `atob`'s byte-wise output so
 * non-ASCII claims survive `JSON.parse`.
 */
function base64UrlDecode(value: string): string | null {
  // Validate first: `atob` throws on a stray character, but Node's
  // `Buffer.from(.., "base64")` silently drops it, so the two runtimes would
  // disagree on a corrupted token.
  const unpadded = value.replace(/=+$/, "");
  if (!/^[A-Za-z0-9_-]*$/.test(unpadded) || unpadded.length % 4 === 1) {
    return null;
  }

  const base64 = unpadded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    "="
  );

  if (typeof atob === "function") {
    const binary = atob(padded);
    return decodeURIComponent(
      Array.from(
        binary,
        (char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`
      ).join("")
    );
  }

  // Runtimes without `atob` (old Node, some React Native setups). Typed
  // locally: this package doesn't depend on @types/node.
  const GlobalBuffer = (
    globalThis as {
      Buffer?: {
        from(input: string, encoding: "base64"): {
          toString(encoding: "utf-8"): string;
        };
      };
    }
  ).Buffer;
  if (GlobalBuffer && typeof GlobalBuffer.from === "function") {
    return GlobalBuffer.from(padded, "base64").toString("utf-8");
  }

  return null;
}

/**
 * The token's expiry as a millisecond epoch, or null when it carries no
 * readable, finite numeric `exp`. Null means "don't know", and the caller
 * treats it as "don't renew early" (the 401/403 fallback still covers it).
 */
function readJwtPayload(
  token: string | null | undefined
): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const segment = token.split(".")[1];
    if (!segment) return null;
    const json = base64UrlDecode(segment);
    if (json === null) return null;
    const payload = JSON.parse(json);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return null;
    }
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** The token's `sub` (the Sublay user id), or null when it has none. */
export function readJwtSub(token: string | null | undefined): string | null {
  const sub = readJwtPayload(token)?.sub;
  return typeof sub === "string" && sub ? sub : null;
}

export function readJwtExp(token: string | null | undefined): number | null {
  const payload = readJwtPayload(token);
  if (!payload) return null;
  try {
    const exp = (payload as { exp?: unknown }).exp;
    // `JSON.parse('{"exp":1e400}')` is Infinity, which is a number.
    if (typeof exp !== "number" || !Number.isFinite(exp)) return null;
    const expiresAt = exp * 1000;
    return Number.isFinite(expiresAt) ? expiresAt : null;
  } catch {
    return null;
  }
}
