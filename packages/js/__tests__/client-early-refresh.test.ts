import axios, { InternalAxiosRequestConfig } from "axios";
import { SublayHttpClient } from "../src/core/client";
import { okAxiosResponse, axiosErrorWithStatus, stubAdapter } from "./helpers/client";
import { signOut } from "../src/modules/auth/signOut";
import { askContent } from "../src/modules/search/askContent";

/** An unsigned JWT-shaped token expiring `secondsFromNow` from now. */
function jwt(secondsFromNow: number, tag = "u1"): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + secondsFromNow;
  return `${encode({ alg: "HS256" })}.${encode({ sub: tag, exp })}.sig`;
}

function okAdapter(client: SublayHttpClient) {
  const sent: (string | undefined)[] = [];
  const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
    sent.push(config.headers.Authorization as string | undefined);
    return okAxiosResponse({ ok: true }, 200, config);
  });
  stubAdapter(client.projectInstance, adapter);
  return { adapter, sent };
}

function makeClient(accessToken: string, refreshToken = "refresh-a") {
  const onAuthChange = jest.fn();
  const client = new SublayHttpClient({
    projectId: "proj1",
    initialTokens: { accessToken, refreshToken },
    onAuthChange,
  });
  return { client, onAuthChange };
}

const REFRESH_URL = "https://api.sublay.io/v8/proj1/auth/request-new-access-token";

afterEach(() => {
  jest.restoreAllMocks();
});

describe("SublayHttpClient — renewing the access token before a request", () => {
  it("sends a token with time left as-is, with no refresh", async () => {
    const token = jwt(600);
    const { client } = makeClient(token);
    const { sent } = okAdapter(client);
    const refresh = jest.spyOn(axios, "post");

    await client.projectInstance.get("/entities");

    expect(refresh).not.toHaveBeenCalled();
    expect(sent).toEqual([`Bearer ${token}`]);
  });

  it("renews an expired token before sending, and sends the new one", async () => {
    const fresh = jwt(1800, "fresh");
    const { client, onAuthChange } = makeClient(jwt(-60));
    const { sent, adapter } = okAdapter(client);
    const refresh = jest
      .spyOn(axios, "post")
      .mockResolvedValue({ data: { accessToken: fresh, refreshToken: "refresh-b" } });

    await client.projectInstance.post("/entities", { title: "hi" });

    expect(refresh).toHaveBeenCalledWith(REFRESH_URL, { refreshToken: "refresh-a" });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([`Bearer ${fresh}`]);
    expect(onAuthChange).toHaveBeenCalledWith({ accessToken: fresh, refreshToken: "refresh-b" });
  });

  it("renews a token within a minute of expiring", async () => {
    const fresh = jwt(1800, "fresh");
    const { client } = makeClient(jwt(30));
    const { sent } = okAdapter(client);
    jest
      .spyOn(axios, "post")
      .mockResolvedValue({ data: { accessToken: fresh, refreshToken: "refresh-b" } });

    await client.projectInstance.get("/entities");

    expect(sent).toEqual([`Bearer ${fresh}`]);
  });

  it("renews once for a burst of requests", async () => {
    const fresh = jwt(1800, "fresh");
    const { client } = makeClient(jwt(-60));
    const { sent } = okAdapter(client);
    const refresh = jest
      .spyOn(axios, "post")
      .mockResolvedValue({ data: { accessToken: fresh, refreshToken: "refresh-b" } });

    await Promise.all([
      client.projectInstance.get("/a"),
      client.projectInstance.get("/b"),
      client.projectInstance.get("/c"),
    ]);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([`Bearer ${fresh}`, `Bearer ${fresh}`, `Bearer ${fresh}`]);
  });

  it("leaves a token with no readable expiry to the 401/403 fallback", async () => {
    const { client } = makeClient("not-a-jwt");
    const { sent } = okAdapter(client);
    const refresh = jest.spyOn(axios, "post");

    await client.projectInstance.get("/entities");

    expect(refresh).not.toHaveBeenCalled();
    expect(sent).toEqual(["Bearer not-a-jwt"]);
  });

  it("sends nothing and refreshes nothing when signed out", async () => {
    const client = new SublayHttpClient({ projectId: "proj1" });
    const { sent } = okAdapter(client);
    const refresh = jest.spyOn(axios, "post");

    await client.projectInstance.get("/entities");

    expect(refresh).not.toHaveBeenCalled();
    expect(sent).toEqual([undefined]);
  });

  it("an explicit Authorization header skips the renewal", async () => {
    const { client } = makeClient(jwt(-60));
    const { sent } = okAdapter(client);
    const refresh = jest.spyOn(axios, "post");

    await client.projectInstance.get("/x", { headers: { Authorization: "Bearer mine" } });

    expect(refresh).not.toHaveBeenCalled();
    expect(sent).toEqual(["Bearer mine"]);
  });

  describe("when the server refuses the session", () => {
    it.each([
      [401, "auth/token-reuse-detected"],
      [403, "auth/refresh-token-mismatch"],
      [404, "auth/user-not-found"],
    ])("fails the request with the refresh's error and signs out (%i %s)", async (status, code) => {
      const { client, onAuthChange } = makeClient(jwt(-60));
      const { adapter } = okAdapter(client);
      const refusal = axiosErrorWithStatus(status, { error: "No", code });
      jest.spyOn(axios, "post").mockRejectedValue(refusal);

      await expect(client.projectInstance.post("/entities", {})).rejects.toBe(refusal);

      expect(adapter).not.toHaveBeenCalled();
      expect(client.getAccessToken()).toBeNull();
      expect(client.getRefreshToken()).toBeNull();
      expect(onAuthChange).toHaveBeenCalledWith(null);
    });

    it("fails the request even when the token still had a few seconds left", async () => {
      const { client } = makeClient(jwt(20));
      const { adapter } = okAdapter(client);
      const refusal = axiosErrorWithStatus(401, { code: "auth/token-reuse-detected" });
      jest.spyOn(axios, "post").mockRejectedValue(refusal);

      await expect(client.projectInstance.get("/entities")).rejects.toBe(refusal);
      expect(adapter).not.toHaveBeenCalled();
    });

    it("a request after the sign-out goes out signed out, with no further refresh", async () => {
      const { client } = makeClient(jwt(-60));
      const { sent } = okAdapter(client);
      const refresh = jest
        .spyOn(axios, "post")
        .mockRejectedValue(axiosErrorWithStatus(401, { code: "auth/token-reuse-detected" }));

      await expect(client.projectInstance.get("/a")).rejects.toBeTruthy();
      await client.projectInstance.get("/b");

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(sent).toEqual([undefined]);
    });

    it.each([
      ["a sign-out", (client: SublayHttpClient) => client.clearTokens(), null, null],
      [
        "a sign-in",
        (client: SublayHttpClient) =>
          client.setTokens({ accessToken: "other-access", refreshToken: "refresh-other" }),
        "other-access",
        "refresh-other",
      ],
    ])(
      "doesn't store the old session's rotated tokens after %s during the refresh",
      async (_label, change, accessAfter, refreshAfter) => {
        const { client, onAuthChange } = makeClient(jwt(-60));
        okAdapter(client);
        let resolve!: (value: unknown) => void;
        jest.spyOn(axios, "post").mockReturnValue(
          new Promise((r) => {
            resolve = r;
          }) as never
        );

        const request = client.projectInstance.get("/a");
        await new Promise((r) => setTimeout(r, 0));
        change(client);
        resolve({ data: { accessToken: jwt(1800, "rotated"), refreshToken: "refresh-rotated" } });

        await expect(request).rejects.toThrow("The session changed during the refresh.");
        expect(client.getAccessToken()).toBe(accessAfter);
        expect(client.getRefreshToken()).toBe(refreshAfter);
        expect(onAuthChange).not.toHaveBeenCalledWith(
          expect.objectContaining({ refreshToken: "refresh-rotated" })
        );
      }
    );

    it("doesn't sign out a session that replaced the refused one mid-flight", async () => {
      const { client } = makeClient(jwt(-60));
      okAdapter(client);
      let reject!: (error: unknown) => void;
      jest.spyOn(axios, "post").mockReturnValue(
        new Promise((_, r) => {
          reject = r;
        }) as never
      );

      const request = client.projectInstance.get("/a");
      await new Promise((r) => setTimeout(r, 0));
      const next = jwt(1800, "other");
      client.setTokens({ accessToken: next, refreshToken: "refresh-other" });
      reject(axiosErrorWithStatus(401, { code: "auth/token-reuse-detected" }));

      await expect(request).rejects.toBeTruthy();
      expect(client.getAccessToken()).toBe(next);
      expect(client.getRefreshToken()).toBe("refresh-other");
    });
  });

  describe("when the refresh fails for another reason", () => {
    it.each([
      ["no network", new Error("Network Error")],
      ["a server error", axiosErrorWithStatus(500, { code: "auth/server-error" })],
      ["the monthly active users limit", axiosErrorWithStatus(429, { code: "project/mau-limit" })],
    ])("fails an expired token's request and keeps the tokens (%s)", async (_label, error) => {
      const token = jwt(-60);
      const { client, onAuthChange } = makeClient(token);
      const { adapter } = okAdapter(client);
      jest.spyOn(axios, "post").mockRejectedValue(error);

      await expect(client.projectInstance.get("/entities")).rejects.toBe(error);

      expect(adapter).not.toHaveBeenCalled();
      expect(client.getAccessToken()).toBe(token);
      expect(client.getRefreshToken()).toBe("refresh-a");
      expect(onAuthChange).not.toHaveBeenCalled();
    });

    it("tries again on the next request (the network may be back)", async () => {
      const fresh = jwt(1800, "fresh");
      const { client } = makeClient(jwt(-60));
      const { sent } = okAdapter(client);
      const refresh = jest
        .spyOn(axios, "post")
        .mockRejectedValueOnce(new Error("Network Error"))
        .mockResolvedValueOnce({ data: { accessToken: fresh, refreshToken: "refresh-b" } });

      await expect(client.projectInstance.get("/a")).rejects.toBeTruthy();
      await client.projectInstance.get("/b");

      expect(refresh).toHaveBeenCalledTimes(2);
      expect(sent).toEqual([`Bearer ${fresh}`]);
    });

    it("sends a still-valid token as-is, and doesn't retry the renewal for it on every request", async () => {
      const token = jwt(30);
      const { client } = makeClient(token);
      const { sent } = okAdapter(client);
      const refresh = jest.spyOn(axios, "post").mockRejectedValue(new Error("Network Error"));

      await client.projectInstance.get("/a");
      await client.projectInstance.get("/b");

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(sent).toEqual([`Bearer ${token}`, `Bearer ${token}`]);
    });
  });

  it("tries the renewal again once a still-valid token whose renewal failed has expired", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "setTimeout", "queueMicrotask"] });
    try {
      const token = jwt(10);
      const fresh = jwt(1800, "fresh");
      const { client } = makeClient(token);
      const { sent } = okAdapter(client);
      const refresh = jest
        .spyOn(axios, "post")
        .mockRejectedValueOnce(new Error("Network Error"))
        .mockResolvedValueOnce({ data: { accessToken: fresh, refreshToken: "refresh-b" } });

      await client.projectInstance.get("/a");
      jest.setSystemTime(Date.now() + 20_000);
      await client.projectInstance.get("/b");

      expect(refresh).toHaveBeenCalledTimes(2);
      expect(sent).toEqual([`Bearer ${token}`, `Bearer ${fresh}`]);
    } finally {
      jest.useRealTimers();
    }
  });

  describe("a wrong device clock", () => {
    it("stops renewing early when a just-issued token already reads as expiring", async () => {
      // A clock ~an hour fast: every token, the new ones too, reads as expired.
      const freshButLooksExpired = jwt(-1800, "fresh");
      const { client } = makeClient(jwt(-3600));
      const { sent } = okAdapter(client);
      const refresh = jest.spyOn(axios, "post").mockResolvedValue({
        data: { accessToken: freshButLooksExpired, refreshToken: "refresh-b" },
      });

      await client.projectInstance.get("/a");
      await client.projectInstance.get("/b");
      await client.projectInstance.get("/c");

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(sent).toEqual([
        `Bearer ${freshButLooksExpired}`,
        `Bearer ${freshButLooksExpired}`,
        `Bearer ${freshButLooksExpired}`,
      ]);
    });

    it("renews early again once a token that reads as valid arrives", async () => {
      const { client } = makeClient(jwt(-3600));
      okAdapter(client);
      const refresh = jest.spyOn(axios, "post").mockResolvedValueOnce({
        data: { accessToken: jwt(-1800, "skewed"), refreshToken: "refresh-b" },
      });
      await client.projectInstance.get("/a");

      client.setTokens({ accessToken: jwt(1800, "ok"), refreshToken: "refresh-c" });
      client.setTokens({ accessToken: jwt(-60, "old-again"), refreshToken: "refresh-c" });
      refresh.mockResolvedValueOnce({
        data: { accessToken: jwt(1800, "fresh"), refreshToken: "refresh-d" },
      });
      await client.projectInstance.get("/b");

      expect(refresh).toHaveBeenCalledTimes(2);
    });
  });

  describe("requests that carry the refresh token", () => {
    it("sign-out doesn't renew first, so it ends the session it names", async () => {
      const token = jwt(-60);
      const { client } = makeClient(token);
      const adapter = jest.fn(async (config: InternalAxiosRequestConfig) =>
        okAxiosResponse("", 204, config)
      );
      stubAdapter(client.projectInstance, adapter);
      const refresh = jest.spyOn(axios, "post");

      await signOut(client);

      expect(refresh).not.toHaveBeenCalled();
      const config = adapter.mock.calls[0][0];
      expect(JSON.parse(config.data as string)).toEqual({ refreshToken: "refresh-a" });
    });

    it("a manual refresh with an explicit token doesn't trigger a second one", async () => {
      const { client } = makeClient(jwt(-60));
      const adapter = jest.fn(async (config: InternalAxiosRequestConfig) =>
        okAxiosResponse({ accessToken: jwt(1800), refreshToken: "refresh-x" }, 200, config)
      );
      stubAdapter(client.projectInstance, adapter);
      const refresh = jest.spyOn(axios, "post");

      await client.projectInstance.post("/auth/request-new-access-token", {
        refreshToken: "refresh-explicit",
      });

      expect(refresh).not.toHaveBeenCalled();
      expect(adapter).toHaveBeenCalledTimes(1);
    });
  });

  describe("requests that start a new session or need none", () => {
    it.each([
      "/auth/sign-in",
      "/auth/sign-up",
      "/auth/verify-external-user",
      "/auth/request-password-reset",
      "/auth/reset-password",
      "/auth/verify-email",
      "/oauth/authorize",
    ])("%s goes out without renewing a dead old session first", async (path) => {
      const { client, onAuthChange } = makeClient(jwt(-60));
      const { adapter } = okAdapter(client);
      const refresh = jest
        .spyOn(axios, "post")
        .mockRejectedValue(axiosErrorWithStatus(429, { code: "project/quota-reached" }));

      await client.projectInstance.post(path, {});

      expect(refresh).not.toHaveBeenCalled();
      expect(adapter).toHaveBeenCalledTimes(1);
      expect(onAuthChange).not.toHaveBeenCalled();
    });
  });

  describe("what counts as the server refusing the session", () => {
    it.each([
      ["a 403 with no code (a proxy page)", axiosErrorWithStatus(403, "<html>Forbidden</html>")],
      ["a 403 with a non-auth code", axiosErrorWithStatus(403, { code: "database/tables-not-available" })],
      ["a 401 with no code", axiosErrorWithStatus(401)],
    ])("keeps the session on %s", async (_label, error) => {
      const { client, onAuthChange } = makeClient(jwt(-60));
      okAdapter(client);
      jest.spyOn(axios, "post").mockRejectedValue(error);

      await expect(client.projectInstance.get("/entities")).rejects.toBe(error);

      expect(client.getRefreshToken()).toBe("refresh-a");
      expect(onAuthChange).not.toHaveBeenCalled();
    });
  });

  describe("askContent (fetch, outside axios)", () => {
    it("renews an expired token before opening the stream", async () => {
      const fresh = jwt(1800, "fresh");
      const { client } = makeClient(jwt(-60));
      jest
        .spyOn(axios, "post")
        .mockResolvedValue({ data: { accessToken: fresh, refreshToken: "refresh-b" } });
      const fetchMock = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        body: null,
        json: async () => ({ error: "x" }),
      });
      const originalFetch = globalThis.fetch;
      globalThis.fetch = fetchMock as never;
      try {
        for await (const _event of askContent(client, { query: "q" } as never)) {
          // drain
        }
      } finally {
        globalThis.fetch = originalFetch;
      }

      expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${fresh}`);
    });

    it("rejects when the session was refused", async () => {
      const { client } = makeClient(jwt(-60));
      const refusal = axiosErrorWithStatus(401, { code: "auth/token-reuse-detected" });
      jest.spyOn(axios, "post").mockRejectedValue(refusal);

      await expect(client.getAuthHeader()).rejects.toBe(refusal);
    });
  });
});

describe("SublayHttpClient — getToken returning an expired token", () => {
  it("sends it, with one console warning per token", async () => {
    const expired = jwt(-60);
    const client = new SublayHttpClient({ projectId: "proj1", getToken: () => expired });
    const { sent } = okAdapter(client);
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});

    await client.projectInstance.get("/a");
    await client.projectInstance.get("/b");

    expect(sent).toEqual([`Bearer ${expired}`, `Bearer ${expired}`]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/getToken returned an expired access token/);
  });

  it("doesn't warn about a valid token", async () => {
    const client = new SublayHttpClient({ projectId: "proj1", getToken: () => jwt(600) });
    okAdapter(client);
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});

    await client.projectInstance.get("/a");

    expect(warn).not.toHaveBeenCalled();
  });
});
