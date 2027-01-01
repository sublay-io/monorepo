import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";

import { makeSublayStore, resetAxiosMocks } from "../../test-utils";
import {
  renewSessionThunk,
  initializeAuthThunk,
  SESSION_USER_CHANGED_MESSAGE,
  ACCOUNT_LIMIT_MESSAGE,
} from "./authThunks";
import { setTokens, setUser } from "./authSlice";
import { setAccountMap } from "./accountsSlice";
import { setUser as setUserInUserSlice } from "./userSlice";
import axiosPublic from "../../config/axios";
import {
  resetSignedTokenSource,
  setSignedTokenSource,
  wasSignedTokenExchanged,
} from "../../config/signedTokenSource";
import type { AuthUser } from "../../interfaces/models/User";

type Handler = (body: any) => Promise<unknown>;

function axiosRefusal(status: number, code: string) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status, data: { error: "No", code }, headers: {}, config: {} },
    config: {},
  });
}

/** Routes axiosPublic.post by URL ending. */
function routePosts(routes: Record<string, Handler>) {
  const calls: { url: string; body: any }[] = [];
  vi.spyOn(axiosPublic, "post").mockImplementation((async (url: string, body: any) => {
    calls.push({ url, body });
    const key = Object.keys(routes).find((k) => url.endsWith(k));
    if (!key) throw new Error(`unexpected POST ${url}`);
    return { data: await routes[key](body) };
  }) as never);
  return calls;
}

const refused = async () => {
  throw axiosRefusal(401, "auth/token-reuse-detected");
};

const session = (userId: string, n: number) => async () => ({
  success: true,
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  user: { id: userId },
});

function accountEntry(id: string) {
  return {
    refreshToken: `stored-${id}`,
    tokenExpiresAt: Date.now() + 100_000,
    user: { id, name: id, email: null, avatar: null },
  };
}

function seedSignedIn(extraAccounts: string[] = []) {
  const store = makeSublayStore();
  const user = { id: "user-1" } as AuthUser;
  store.dispatch(setTokens({ accessToken: "access-1", refreshToken: "refresh-1" }));
  store.dispatch(setUser(user));
  store.dispatch(setUserInUserSlice(user));
  const accounts: Record<string, ReturnType<typeof accountEntry>> = {
    "user-1": { ...accountEntry("user-1"), refreshToken: "refresh-1" },
  };
  for (const id of extraAccounts) accounts[id] = accountEntry(id);
  store.dispatch(
    setAccountMap({ activeAccountId: "user-1", accounts, deviceIdentifier: null }),
  );
  return store;
}

const renew = (store: ReturnType<typeof makeSublayStore>) =>
  store.dispatch(renewSessionThunk({ projectId: "project-1" }));

beforeEach(() => {
  resetSignedTokenSource({ timeoutMs: 50 });
});

afterEach(() => {
  resetSignedTokenSource();
  resetAxiosMocks();
  vi.restoreAllMocks();
});

describe("renewSessionThunk with getSignedToken", () => {
  it("replaces a refused session with a new one for the same user", async () => {
    const store = seedSignedIn();
    const source = vi.fn(async () => "signed-jwt");
    setSignedTokenSource(source);
    const calls = routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": session("user-1", 3),
    });

    const result = await renew(store);

    expect(renewSessionThunk.fulfilled.match(result)).toBe(true);
    expect(result.payload).toBe("access-3");
    expect(source).toHaveBeenCalledTimes(1);
    expect(calls.find((c) => c.url.endsWith("/verify-external-user"))?.body).toEqual({
      userJwt: "signed-jwt",
    });
    const { auth, accounts } = store.getState().sublay;
    expect(auth.user).toEqual({ id: "user-1" });
    expect(auth.refreshToken).toBe("refresh-3");
    expect(accounts.signedOut).toBe(false);
    expect(accounts.activeAccountId).toBe("user-1");
    expect(accounts.accounts["user-1"].needsReauth).not.toBe(true);
    // The provider won't exchange it a second time if the app passes it back in.
    expect(wasSignedTokenExchanged("signed-jwt")).toBe(true);
  });

  it("keeps a new session for a different user but fails the waiting request", async () => {
    const store = seedSignedIn();
    setSignedTokenSource(async () => "signed-jwt");
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": session("user-2", 3),
    });

    const result = await renew(store);

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect(result.payload).toMatchObject({
      message: SESSION_USER_CHANGED_MESSAGE,
      code: "sdk/session-user-changed",
    });
    const { auth, accounts } = store.getState().sublay;
    expect(auth.user).toEqual({ id: "user-2" });
    expect(auth.refreshToken).toBe("refresh-3");
    expect(accounts.signedOut).toBe(false);
    expect(accounts.accounts["user-1"].needsReauth).toBe(true);
  });

  it.each([
    ["returns null", async () => null],
    ["returns an empty string", async () => ""],
    ["throws", async () => {
      throw new Error("app backend down");
    }],
    ["never settles", () => new Promise<string>(() => {})],
  ])("signs the user out when getSignedToken %s", async (_label, source) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = seedSignedIn();
    setSignedTokenSource(source);
    const calls = routePosts({ "/auth/request-new-access-token": refused });

    const result = await renew(store);

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect(calls.some((c) => c.url.endsWith("/verify-external-user"))).toBe(false);
    const { auth, accounts } = store.getState().sublay;
    expect(auth.user).toBeNull();
    expect(accounts.signedOut).toBe(true);
    expect(accounts.accounts["user-1"].needsReauth).toBe(true);
  });

  it("signs the user out when the fresh token is refused too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = seedSignedIn();
    setSignedTokenSource(async () => "expired-jwt");
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": async () => {
        throw axiosRefusal(401, "auth/invalid-token");
      },
    });

    const result = await renew(store);

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect(store.getState().sublay.auth.user).toBeNull();
    expect(store.getState().sublay.accounts.signedOut).toBe(true);
    // Not exchanged, so the provider may still try it.
    expect(wasSignedTokenExchanged("expired-jwt")).toBe(false);
  });

  it("doesn't ask the app when the refresh failed for another reason", async () => {
    const store = seedSignedIn();
    const source = vi.fn(async () => "signed-jwt");
    setSignedTokenSource(source);
    routePosts({
      "/auth/request-new-access-token": async () => {
        throw axiosRefusal(500, "auth/server-error");
      },
    });

    await renew(store);

    expect(source).not.toHaveBeenCalled();
    expect(store.getState().sublay.auth.user).toEqual({ id: "user-1" });
  });

  it("does nothing when the session changed while the app fetched the token", async () => {
    const store = seedSignedIn();
    let resolveToken!: (token: string) => void;
    setSignedTokenSource(
      () => new Promise<string>((resolve) => {
        resolveToken = resolve;
      }),
    );
    const calls = routePosts({ "/auth/request-new-access-token": refused });

    const pending = renew(store);
    await vi.waitFor(() => expect(resolveToken).toBeDefined());
    store.dispatch(setTokens({ accessToken: "other-access", refreshToken: "other-refresh" }));
    resolveToken("signed-jwt");
    const result = await pending;

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect(calls.some((c) => c.url.endsWith("/verify-external-user"))).toBe(false);
    expect(store.getState().sublay.auth.refreshToken).toBe("other-refresh");
    expect(store.getState().sublay.accounts.signedOut).toBe(false);
  });

  it("discards the new session when the session changed during the exchange", async () => {
    const store = seedSignedIn();
    setSignedTokenSource(async () => "signed-jwt");
    const calls = routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": async () => {
        store.dispatch(
          setTokens({ accessToken: "other-access", refreshToken: "other-refresh" }),
        );
        return session("user-1", 3)();
      },
      "/auth/sign-out": async () => ({ success: true }),
    });

    const result = await renew(store);

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect(store.getState().sublay.auth.refreshToken).toBe("other-refresh");
    expect(store.getState().sublay.accounts.signedOut).toBe(false);
    expect(calls.find((c) => c.url.endsWith("/auth/sign-out"))?.body).toEqual({
      refreshToken: "refresh-3",
    });
  });

  it("asks the app once when two renewals find the same refusal", async () => {
    const store = seedSignedIn();
    const source = vi.fn(async () => "signed-jwt");
    setSignedTokenSource(source);
    const calls = routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": session("user-1", 3),
    });

    const [a, b] = await Promise.all([renew(store), renew(store)]);

    expect(a.payload).toBe("access-3");
    expect(b.payload).toBe("access-3");
    expect(source).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.url.endsWith("/verify-external-user"))).toHaveLength(1);
  });

  it("at the account limit: tears the session down without recording a sign-out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = seedSignedIn(["user-2", "user-3", "user-4", "user-5"]);
    setSignedTokenSource(async () => "signed-jwt");
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": session("user-6", 3),
      "/auth/sign-out": async () => ({ success: true }),
    });

    const result = await renew(store);

    expect(renewSessionThunk.rejected.match(result)).toBe(true);
    expect(result.payload).toMatchObject({ message: ACCOUNT_LIMIT_MESSAGE });
    const { auth, accounts } = store.getState().sublay;
    expect(auth.user).toBeNull();
    expect(auth.refreshToken).toBeNull();
    expect(accounts.signedOut).toBe(false);
    expect(accounts.accountLimitReached).toBe(true);
    expect(accounts.accounts["user-1"].needsReauth).toBe(true);
    expect(accounts.accounts["user-6"]).toBeUndefined();
  });
});

function seedStoredOnly(extraAccounts: string[] = []) {
  const store = makeSublayStore();
  store.dispatch(setTokens({ accessToken: null as never, refreshToken: "refresh-1" }));
  const accounts: Record<string, ReturnType<typeof accountEntry>> = {
    "user-1": { ...accountEntry("user-1"), refreshToken: "refresh-1" },
  };
  for (const id of extraAccounts) accounts[id] = accountEntry(id);
  store.dispatch(
    setAccountMap({ activeAccountId: "user-1", accounts, deviceIdentifier: null }),
  );
  return store;
}

describe("initializeAuthThunk with getSignedToken", () => {
  it("replaces a refused stored session at launch", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = makeSublayStore();
    store.dispatch(setTokens({ accessToken: null as never, refreshToken: "refresh-1" }));
    store.dispatch(
      setAccountMap({
        activeAccountId: "user-1",
        accounts: { "user-1": { ...accountEntry("user-1"), refreshToken: "refresh-1" } },
        deviceIdentifier: null,
      }),
    );
    const source = vi.fn(async () => "signed-jwt");
    setSignedTokenSource(source);
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": session("user-1", 3),
    });

    await store.dispatch(initializeAuthThunk({ projectId: "project-1" }));

    expect(source).toHaveBeenCalledTimes(1);
    const { auth, accounts } = store.getState().sublay;
    expect(auth.user).toEqual({ id: "user-1" });
    expect(auth.refreshToken).toBe("refresh-3");
    expect(auth.initialized).toBe(true);
    expect(accounts.signedOut).toBe(false);
    expect(accounts.accounts["user-1"].needsReauth).not.toBe(true);
  });

  it.each([
    ["a different user", () => session("user-2", 3)],
    ["the fresh token refused", () => async () => {
      throw axiosRefusal(401, "auth/invalid-token");
    }],
  ])("at launch with %s", async (label, verify) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = seedStoredOnly();
    setSignedTokenSource(async () => "signed-jwt");
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": verify(),
    });

    await store.dispatch(initializeAuthThunk({ projectId: "project-1" }));

    const { auth, accounts } = store.getState().sublay;
    expect(accounts.accounts["user-1"].needsReauth).toBe(true);
    if (label === "a different user") {
      expect(auth.user).toEqual({ id: "user-2" });
      expect(accounts.signedOut).toBe(false);
    } else {
      expect(auth.user).toBeNull();
      expect(accounts.signedOut).toBe(true);
      expect(accounts.activeAccountId).toBeNull();
    }
    expect(auth.initialized).toBe(true);
  });

  it("at launch, a new user at the account limit: no sign-out recorded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = seedStoredOnly(["user-2", "user-3", "user-4", "user-5"]);
    setSignedTokenSource(async () => "signed-jwt");
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": session("user-6", 3),
      "/auth/sign-out": async () => ({ success: true }),
    });

    await store.dispatch(initializeAuthThunk({ projectId: "project-1" }));

    const { auth, accounts } = store.getState().sublay;
    expect(auth.user).toBeNull();
    expect(accounts.signedOut).toBe(false);
    expect(accounts.activeAccountId).toBe("user-1");
    expect(accounts.accountLimitReached).toBe(true);
    expect(accounts.accounts["user-1"].needsReauth).toBe(true);
  });

  it("doesn't ask the app when nothing is stored", async () => {
    const store = makeSublayStore();
    const source = vi.fn(async () => "signed-jwt");
    setSignedTokenSource(source);
    const post = vi.spyOn(axiosPublic, "post");

    await store.dispatch(initializeAuthThunk({ projectId: "project-1" }));

    expect(source).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(store.getState().sublay.auth.user).toBeNull();
  });
});
