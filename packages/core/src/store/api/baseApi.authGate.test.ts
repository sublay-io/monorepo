import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  makeRtkQueryStore,
  stubFetchMock,
  unstubFetchMock,
  jsonResponse,
  type FetchMockHandle,
  type RtkQueryStore,
} from "../../test-utils";
import {
  armAuthGate,
  syncAuthGate,
  setAuthGateRefresher,
  resetAuthGate,
} from "../../config/authGate";
import { setTokens, setInitialized } from "../slices/authSlice";
import { userApi } from "./userApi";

let fetchHandle: FetchMockHandle;
let store: RtkQueryStore;

beforeEach(() => {
  fetchHandle = stubFetchMock(async () => jsonResponse({ id: "user-1" }));
  store = makeRtkQueryStore();
});

afterEach(() => {
  unstubFetchMock();
  resetAuthGate();
  vi.restoreAllMocks();
});

/** Minimal unsigned JWT — only `exp` is ever read from it. */
function jwtExpiringIn(seconds: number) {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return `${encode({ alg: "HS256" })}.${encode({
    sub: "user-1",
    exp: Math.floor((Date.now() + seconds * 1000) / 1000),
  })}.sig`;
}

/**
 * Throws rather than returning null when the call shape is unreadable — a
 * silent null here would make every `toBeNull()` assertion below pass
 * vacuously, which is exactly the green-but-wrong shape this suite is guarding
 * against.
 */
function authHeaderOfCall(index: number): string | null {
  const call = fetchHandle.fetchMock.mock.calls[index];
  if (!call) throw new Error(`No fetch call at index ${index}`);

  const headers = (call[0] as { headers?: Headers })?.headers;
  if (!headers || typeof headers.get !== "function") {
    throw new Error(
      `Request at index ${index} carried no readable Headers — the harness's ` +
        `Request shim or prepareHeaders wiring changed.`,
    );
  }

  return headers.get("Authorization");
}

function dispatchFetchUser() {
  return store.dispatch(
    userApi.endpoints.updateUser.initiate({
      projectId: "test-project",
      userId: "user-1",
      update: { name: "New" },
    }),
  );
}

describe("baseApi prepareHeaders — auth gate", () => {
  it("sends no Authorization header when the gate is disarmed and the store has no token", async () => {
    // Unchanged pre-gate behavior: nothing armed, so nothing waits.
    await dispatchFetchUser();
    expect(authHeaderOfCall(0)).toBeNull();
  });

  it("uses the store token verbatim when the gate is disarmed", async () => {
    store.dispatch(setTokens({ accessToken: "token-a" }));

    await dispatchFetchUser();
    expect(authHeaderOfCall(0)).toBe("Bearer token-a");
  });

  it("holds the query until the bootstrap lands, then sends the ARRIVED token", async () => {
    // Without this, RTK Query caches the stranger-response under an args-only
    // key and never refetches when the token lands, because the args never
    // changed.
    armAuthGate();
    syncAuthGate({ accessToken: null, initialized: false });

    const inFlight = dispatchFetchUser();

    await Promise.resolve();
    await Promise.resolve();
    expect(fetchHandle.fetchMock).not.toHaveBeenCalled();

    const token = jwtExpiringIn(1800);
    store.dispatch(setTokens({ accessToken: token }));
    store.dispatch(setInitialized(true));
    syncAuthGate({ accessToken: token, initialized: true });

    await inFlight;

    expect(fetchHandle.fetchMock).toHaveBeenCalledTimes(1);
    expect(authHeaderOfCall(0)).toBe(`Bearer ${token}`);
  });

  it("sends no Authorization header once the bootstrap confirms nobody is signed in", async () => {
    armAuthGate();
    const inFlight = dispatchFetchUser();
    syncAuthGate({ accessToken: null, initialized: true });

    await inFlight;
    expect(authHeaderOfCall(0)).toBeNull();
  });

  it("rotates a near-expiry token before the query leaves", async () => {
    const fresh = jwtExpiringIn(1800);
    const refresher = vi.fn(async () => fresh);

    armAuthGate();
    setAuthGateRefresher(refresher);
    syncAuthGate({ accessToken: jwtExpiringIn(-60), initialized: true });

    await dispatchFetchUser();

    expect(refresher).toHaveBeenCalledTimes(1);
    expect(authHeaderOfCall(0)).toBe(`Bearer ${fresh}`);
  });

  it("doesn't send the request, and reports the refresh's error, when the expired token can't be renewed", async () => {
    const { SublayError } = await import("../../errors/SublayError");
    const refusal = new SublayError("Refresh token revoked", {
      status: 403,
      code: "auth/refresh-token-mismatch",
      body: { error: "Refresh token revoked", code: "auth/refresh-token-mismatch" },
    });
    armAuthGate();
    setAuthGateRefresher(async () => {
      throw refusal;
    });
    syncAuthGate({ accessToken: jwtExpiringIn(-60), initialized: true });

    const result = await dispatchFetchUser();

    expect(fetchHandle.fetchMock).not.toHaveBeenCalled();
    expect("error" in result && result.error).toEqual({
      status: 403,
      data: { error: "Refresh token revoked", code: "auth/refresh-token-mismatch" },
    });
  });

  it("reports a renewal that never reached the server as a non-HTTP error", async () => {
    armAuthGate();
    setAuthGateRefresher(async () => {
      const { SublayError } = await import("../../errors/SublayError");
      throw new SublayError("Network Error");
    });
    syncAuthGate({ accessToken: jwtExpiringIn(-60), initialized: true });

    const result = await dispatchFetchUser();

    expect(fetchHandle.fetchMock).not.toHaveBeenCalled();
    expect("error" in result && result.error).toEqual({
      status: "CUSTOM_ERROR",
      error: "Network Error",
    });
  });

  it("keeps an SDK-side code when a different user's session replaced the refused one", async () => {
    armAuthGate();
    setAuthGateRefresher(async () => {
      const { SublayError } = await import("../../errors/SublayError");
      throw new SublayError("The session ended.", { code: "sdk/session-user-changed" });
    });
    syncAuthGate({ accessToken: jwtExpiringIn(-60), initialized: true });

    const result = await dispatchFetchUser();

    const error = "error" in result ? result.error : undefined;
    expect(error).toEqual({
      status: "CUSTOM_ERROR",
      error: "The session ended.",
      data: { code: "sdk/session-user-changed" },
    });
    const { toSublayError } = await import("../../errors/SublayError");
    expect(toSublayError(error).code).toBe("sdk/session-user-changed");
  });
});
