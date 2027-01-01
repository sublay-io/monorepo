import axios, { InternalAxiosRequestConfig } from "axios";
import { SublayHttpClient, SESSION_USER_CHANGED_MESSAGE } from "../src/core/client";
import { okAxiosResponse, stubAdapter } from "./helpers/client";

/** An unsigned JWT-shaped token for `sub`, expiring `secondsFromNow` from now. */
function jwt(secondsFromNow: number, sub = "user-1"): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + secondsFromNow;
  return `${encode({ alg: "HS256" })}.${encode({ sub, exp })}.sig`;
}

const BASE = "https://api.sublay.io/v8/proj1";

function refusal(status = 401, code = "auth/token-reuse-detected") {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status, data: { error: "No", code } },
  });
}

type Route = (body: any) => Promise<unknown>;

function routePosts(routes: Record<string, Route>) {
  const calls: { url: string; body: any }[] = [];
  jest.spyOn(axios, "post").mockImplementation((async (url: string, body: any) => {
    calls.push({ url, body });
    const key = Object.keys(routes).find((k) => url === `${BASE}${k}`);
    if (!key) throw new Error(`unexpected POST ${url}`);
    return { data: await routes[key](body) };
  }) as never);
  return calls;
}

const refused: Route = async () => {
  throw refusal();
};

function makeClient(getSignedToken?: () => Promise<string | null>) {
  const onAuthChange = jest.fn();
  const refreshToken = jwt(86_400, "user-1");
  const client = new SublayHttpClient({
    projectId: "proj1",
    initialTokens: { accessToken: jwt(-60, "user-1"), refreshToken },
    onAuthChange,
    getSignedToken,
  });
  const sent: (string | undefined)[] = [];
  stubAdapter(
    client.projectInstance,
    jest.fn(async (config: InternalAxiosRequestConfig) => {
      sent.push(config.headers.Authorization as string | undefined);
      return okAxiosResponse({ ok: true }, 200, config);
    })
  );
  return { client, onAuthChange, sent, refreshToken };
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("SublayHttpClient — getSignedToken after a refused session", () => {
  it("replaces the session for the same user, and the request goes out with it", async () => {
    const getSignedToken = jest.fn(async () => "signed-jwt");
    const { client, sent, onAuthChange } = makeClient(getSignedToken);
    const fresh = jwt(1800, "user-1");
    const calls = routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": async () => ({
        success: true,
        accessToken: fresh,
        refreshToken: "refresh-new",
        user: { id: "user-1" },
      }),
    });

    await client.projectInstance.post("/entities", { title: "hi" });

    expect(getSignedToken).toHaveBeenCalledTimes(1);
    expect(calls[1]).toEqual({
      url: `${BASE}/auth/verify-external-user`,
      body: { userJwt: "signed-jwt" },
    });
    expect(sent).toEqual([`Bearer ${fresh}`]);
    expect(client.getRefreshToken()).toBe("refresh-new");
    expect(onAuthChange).not.toHaveBeenCalledWith(null);
  });

  it("keeps a session for a different user but fails the request", async () => {
    const { client, sent } = makeClient(async () => "signed-jwt");
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": async () => ({
        success: true,
        accessToken: jwt(1800, "user-2"),
        refreshToken: "refresh-user-2",
        user: { id: "user-2" },
      }),
    });

    await expect(client.projectInstance.post("/entities", {})).rejects.toMatchObject({
      message: SESSION_USER_CHANGED_MESSAGE,
      code: "sdk/session-user-changed",
    });
    expect(sent).toEqual([]);
    expect(client.getRefreshToken()).toBe("refresh-user-2");
  });

  it.each([
    ["returns null", async () => null],
    ["throws", async () => {
      throw new Error("down");
    }],
  ])("signs out as before when getSignedToken %s", async (_label, hook) => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const { client, onAuthChange } = makeClient(hook);
    const calls = routePosts({ "/auth/request-new-access-token": refused });

    await expect(client.projectInstance.get("/entities")).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(calls).toHaveLength(1);
    expect(onAuthChange).toHaveBeenCalledWith(null);
  });

  it("gives up on a getSignedToken that never settles", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
    const { client, onAuthChange } = makeClient(() => new Promise(() => {}));
    routePosts({ "/auth/request-new-access-token": refused });

    const outcome = client.refreshSession();
    await jest.advanceTimersByTimeAsync(15_000);

    await expect(outcome).resolves.toMatchObject({ ok: false, refused: true });
    expect(onAuthChange).toHaveBeenCalledWith(null);
  });

  it("signs out as before when the fresh token is refused too", async () => {
    const { client, onAuthChange } = makeClient(async () => "expired-jwt");
    routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": async () => {
        throw refusal(401, "auth/invalid-token");
      },
    });

    const outcome = await client.refreshSession();

    expect(outcome).toMatchObject({ ok: false, refused: true });
    expect(onAuthChange).toHaveBeenCalledWith(null);
  });

  it("writes nothing when the tokens changed while the app fetched the token", async () => {
    let resolve!: (token: string) => void;
    const { client } = makeClient(
      () => new Promise<string>((r) => {
        resolve = r;
      })
    );
    const calls = routePosts({ "/auth/request-new-access-token": refused });

    const outcome = client.refreshSession();
    await new Promise((r) => setImmediate(r));
    client.setTokens({ accessToken: "other-access", refreshToken: "other-refresh" });
    resolve("signed-jwt");

    await expect(outcome).resolves.toMatchObject({ ok: false, refused: false });
    expect(calls).toHaveLength(1);
    expect(client.getRefreshToken()).toBe("other-refresh");
  });

  it("signs the new session back out when the tokens changed during the exchange", async () => {
    let client!: SublayHttpClient;
    ({ client } = makeClient(async () => "signed-jwt"));
    const calls = routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": async () => {
        client.setTokens({ accessToken: "other-access", refreshToken: "other-refresh" });
        return {
          success: true,
          accessToken: jwt(1800),
          refreshToken: "refresh-new",
          user: { id: "user-1" },
        };
      },
      "/auth/sign-out": async () => ({ success: true }),
    });

    const outcome = await client.refreshSession();

    expect(outcome).toMatchObject({ ok: false, refused: false });
    expect(client.getRefreshToken()).toBe("other-refresh");
    expect(calls.find((c) => c.url.endsWith("/auth/sign-out"))?.body).toEqual({
      refreshToken: "refresh-new",
    });
  });

  it("doesn't ask the app when the refresh failed for another reason", async () => {
    const getSignedToken = jest.fn(async () => "signed-jwt");
    const { client } = makeClient(getSignedToken);
    routePosts({
      "/auth/request-new-access-token": async () => {
        throw refusal(500, "auth/server-error");
      },
    });

    await client.refreshSession();

    expect(getSignedToken).not.toHaveBeenCalled();
  });

  it("asks the app once for a burst of requests", async () => {
    const getSignedToken = jest.fn(async () => "signed-jwt");
    const { client } = makeClient(getSignedToken);
    const calls = routePosts({
      "/auth/request-new-access-token": refused,
      "/auth/verify-external-user": async () => ({
        success: true,
        accessToken: jwt(1800),
        refreshToken: "refresh-new",
        user: { id: "user-1" },
      }),
    });

    await Promise.all([
      client.projectInstance.get("/a"),
      client.projectInstance.get("/b"),
      client.projectInstance.get("/c"),
    ]);

    expect(getSignedToken).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.url.endsWith("/verify-external-user"))).toHaveLength(1);
  });
});
