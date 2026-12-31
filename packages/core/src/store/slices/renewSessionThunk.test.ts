import { describe, it, expect, afterEach, vi } from "vitest";

import { makeSublayStore, mockAxiosPublic, resetAxiosMocks } from "../../test-utils";
import { renewSessionThunk } from "./authThunks";
import { setTokens, setUser } from "./authSlice";
import { setAccountMap } from "./accountsSlice";
import { setUser as setUserInUserSlice } from "./userSlice";
import axiosPublic from "../../config/axios";
import type { AuthUser } from "../../interfaces/models/User";

afterEach(() => {
  resetAxiosMocks();
  vi.restoreAllMocks();
});

function seedSignedIn() {
  const store = makeSublayStore();
  const user = { id: "user-1" } as AuthUser;
  store.dispatch(setTokens({ accessToken: "access-1", refreshToken: "refresh-1" }));
  store.dispatch(setUser(user));
  store.dispatch(setUserInUserSlice(user));
  store.dispatch(
    setAccountMap({
      activeAccountId: "user-1",
      accounts: {
        "user-1": {
          refreshToken: "refresh-1",
          tokenExpiresAt: Date.now() + 100_000,
          user: { id: "user-1", name: "A", email: null, avatar: null },
        },
      },
      deviceIdentifier: null,
    }),
  );
  return store;
}

describe("renewSessionThunk", () => {
  it("fulfils with the new access token and keeps the user", async () => {
    const store = seedSignedIn();
    mockAxiosPublic().mockResponse("post", {
      accessToken: "access-2",
      refreshToken: "refresh-2",
      user: { id: "user-1" },
    });

    const result = await store.dispatch(renewSessionThunk({ projectId: "project-1" }));

    expect(renewSessionThunk.fulfilled.match(result)).toBe(true);
    expect(result.payload).toBe("access-2");
    expect(store.getState().sublay.auth.user).toEqual({ id: "user-1" });
  });

  it.each([
    [401, "auth/token-reuse-detected"],
    [403, "auth/refresh-token-mismatch"],
    [404, "auth/user-not-found"],
  ])(
    "signs the user out when the server refuses the session (%i %s)",
    async (status, code) => {
      const store = seedSignedIn();
      mockAxiosPublic().mockError("post", status, { error: "No", code });

      const result = await store.dispatch(renewSessionThunk({ projectId: "project-1" }));

      expect(renewSessionThunk.rejected.match(result)).toBe(true);
      expect(result.payload).toMatchObject({ status, code });
      expect((result.meta as { credentialRejected?: boolean }).credentialRejected).toBe(true);

      const { auth, user, accounts } = store.getState().sublay;
      expect(auth.user).toBeNull();
      expect(auth.accessToken).toBeNull();
      expect(auth.refreshToken).toBeNull();
      expect(user.user).toBeNull();
      expect(accounts.activeAccountId).toBeNull();
      expect(accounts.signedOut).toBe(true);
      // The entry stays, marked, so the account switcher can offer a new sign-in.
      expect(accounts.accounts["user-1"]).toBeDefined();
      expect(accounts.accounts["user-1"].needsReauth).toBe(true);
    },
  );

  it.each([
    ["no network", (m: ReturnType<typeof mockAxiosPublic>) => m.mockNetworkError("post")],
    ["a server error", (m: ReturnType<typeof mockAxiosPublic>) => m.mockError("post", 500, { code: "auth/server-error" })],
    ["a 429", (m: ReturnType<typeof mockAxiosPublic>) => m.mockError("post", 429, { code: "project/mau-limit" })],
  ])("keeps the session when the refresh fails for another reason (%s)", async (_label, arrange) => {
    const store = seedSignedIn();
    arrange(mockAxiosPublic());

    const result = await store.dispatch(renewSessionThunk({ projectId: "project-1" }));

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect((result.meta as { credentialRejected?: boolean }).credentialRejected).toBe(false);
    const { auth, accounts } = store.getState().sublay;
    expect(auth.user).toEqual({ id: "user-1" });
    expect(auth.refreshToken).toBe("refresh-1");
    expect(accounts.activeAccountId).toBe("user-1");
    expect(accounts.signedOut).toBe(false);
  });

  it.each([
    ["a 403 with no code (a proxy page)", 403, undefined],
    ["a 403 with a non-auth code", 403, { code: "database/tables-not-available" }],
  ])("keeps the session on %s", async (_label, status, data) => {
    const store = seedSignedIn();
    mockAxiosPublic().mockError("post", status, data);

    const result = await store.dispatch(renewSessionThunk({ projectId: "project-1" }));

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect((result.meta as { credentialRejected?: boolean }).credentialRejected).toBe(false);
    expect(store.getState().sublay.auth.user).toEqual({ id: "user-1" });
    expect(store.getState().sublay.accounts.signedOut).toBe(false);
  });

  it("signs nobody out when there is no refresh token to renew with", async () => {
    const store = makeSublayStore();
    store.dispatch(setUser({ id: "user-1" } as AuthUser));

    const result = await store.dispatch(renewSessionThunk({ projectId: "project-1" }));

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect(store.getState().sublay.auth.user).toEqual({ id: "user-1" });
    expect(store.getState().sublay.accounts.signedOut).toBe(false);
  });

  it("leaves a session that replaced the refused one mid-flight alone", async () => {
    const store = seedSignedIn();
    let reject!: (error: unknown) => void;
    vi.spyOn(axiosPublic, "post").mockReturnValueOnce(
      new Promise((_, r) => {
        reject = r;
      }) as never,
    );

    const pending = store.dispatch(renewSessionThunk({ projectId: "project-1" }));
    await Promise.resolve();
    store.dispatch(setTokens({ accessToken: "other-access", refreshToken: "other-refresh" }));
    // Shaped like a real axios refusal, so the thunk does read it as a refusal
    // and only the changed refresh token stops the teardown.
    const refusal = Object.assign(new Error("Request failed with status code 401"), {
      isAxiosError: true,
      response: { status: 401, data: { error: "No", code: "auth/token-reuse-detected" } },
      toJSON: () => ({}),
    });
    reject(refusal);
    const result = await pending;
    expect((result.meta as { credentialRejected?: boolean }).credentialRejected).toBe(true);

    const { auth } = store.getState().sublay;
    expect(auth.accessToken).toBe("other-access");
    expect(auth.refreshToken).toBe("other-refresh");
    expect(auth.user).toEqual({ id: "user-1" });
  });
});
