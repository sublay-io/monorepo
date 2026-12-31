import { describe, it, expect, afterEach, vi } from "vitest";

import { renderHookWithAxios, resetAxiosMocks } from "../../test-utils";

// Capture whatever `useAuthGate` registers, so the contract can be exercised
// DIRECTLY: the gate wraps the refresher in its own try/catch.
const captured: { refresher?: () => Promise<string | undefined> } = {};

vi.mock("../../config/authGate", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../config/authGate")>();
  return {
    ...actual,
    setAuthGateRefresher: (refresher?: () => Promise<string | undefined>) => {
      captured.refresher = refresher;
      actual.setAuthGateRefresher(refresher);
    },
  };
});

import useAuthGate from "./useAuthGate";

afterEach(() => {
  resetAxiosMocks();
  captured.refresher = undefined;
});

describe("useAuthGate's registered refresher", () => {
  it("REJECTS with the refresh's error and signs the user out when the server refuses the session", async () => {
    // The gate catches this and fails only the requests whose token can no
    // longer be used (see `getAuthorizedToken`); it needs the reason to do so.
    const { axiosPublic, store } = renderHookWithAxios(
      () => useAuthGate("project-1"),
      {
        accessToken: "stale",
        refreshToken: "refresh-1",
        user: { id: "user-1" } as never,
      },
    );
    axiosPublic.mockError("post", 403, {
      error: "Refresh token revoked",
      code: "auth/refresh-token-mismatch",
    });

    expect(captured.refresher).toBeTypeOf("function");
    await expect(captured.refresher!()).rejects.toMatchObject({
      status: 403,
      code: "auth/refresh-token-mismatch",
    });
    const auth = store.getState().sublay.auth;
    expect(auth.user).toBeNull();
    expect(auth.accessToken).toBeNull();
    expect(auth.refreshToken).toBeNull();
  });

  it("REJECTS but keeps the session when the refresh never reached the server", async () => {
    const { axiosPublic, store } = renderHookWithAxios(
      () => useAuthGate("project-1"),
      {
        accessToken: "stale",
        refreshToken: "refresh-1",
        user: { id: "user-1" } as never,
      },
    );
    axiosPublic.mockError("post", 503, { error: "Unavailable" });

    await expect(captured.refresher!()).rejects.toMatchObject({ status: 503 });
    const auth = store.getState().sublay.auth;
    expect(auth.user).toEqual({ id: "user-1" });
    expect(auth.refreshToken).toBe("refresh-1");
  });

  it("REJECTS, signing nobody out, when there is no stored refresh token", async () => {
    // The thunk rejects here without any network call at all.
    const { store } = renderHookWithAxios(() => useAuthGate("project-1"), {
      accessToken: "stale",
      refreshToken: null,
      user: { id: "user-1" } as never,
    });

    await expect(captured.refresher!()).rejects.toBeTruthy();
    expect(store.getState().sublay.auth.user).toEqual({ id: "user-1" });
  });

  it("resolves the rotated access token on success", async () => {
    const { axiosPublic } = renderHookWithAxios(
      () => useAuthGate("project-1"),
      { accessToken: "stale", refreshToken: "refresh-1" },
    );
    axiosPublic.mockResponse("post", {
      accessToken: "fresh",
      refreshToken: "refresh-2",
      user: { id: "user-1" },
    });

    await expect(captured.refresher!()).resolves.toBe("fresh");
  });
});
