import { sublayAuth, SublayAuthError } from "../src/middleware/sublayAuth";

const user = { id: "u1" } as any;

function setup(answer: unknown | Error) {
  const verifyAccessToken = jest.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer as any;
  });
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const next = jest.fn();
  return { verifyAccessToken, json, status, next, mw: sublayAuth({ auth: { verifyAccessToken } }) };
}

describe("sublayAuth middleware", () => {
  it("an active token sets req.sublayUser and calls next()", async () => {
    const t = setup({ active: true, user, sessionId: "s1", expiresAt: "2026-12-31T12:00:00.000Z" });
    const req: any = { headers: { authorization: "Bearer at1" } };
    await t.mw(req, { status: t.status }, t.next);
    expect(t.verifyAccessToken).toHaveBeenCalledWith({ accessToken: "at1" });
    expect(req.sublayUser).toBe(user);
    expect(t.next).toHaveBeenCalledWith();
    expect(t.status).not.toHaveBeenCalled();
  });

  it("no Authorization header → 401 reason missing, without asking Sublay", async () => {
    const t = setup({ active: true, user });
    await t.mw({ headers: {} }, { status: t.status }, t.next);
    expect(t.status).toHaveBeenCalledWith(401);
    expect(t.json).toHaveBeenCalledWith({ error: "Sign in required.", reason: "missing" });
    expect(t.verifyAccessToken).not.toHaveBeenCalled();
    expect(t.next).not.toHaveBeenCalled();
  });

  it("a header that isn't Bearer <token> → 401 reason missing", async () => {
    for (const authorization of ["Basic abc", "Bearer", "Bearer a b"]) {
      const t = setup({ active: true, user });
      await t.mw({ headers: { authorization } }, { status: t.status }, t.next);
      expect(t.json).toHaveBeenCalledWith({ error: "Sign in required.", reason: "missing" });
    }
  });

  it("an inactive token → 401 with Sublay's reason", async () => {
    const t = setup({ active: false, reason: "signed-out" });
    const req: any = { headers: { authorization: "bearer at1" } };
    await t.mw(req, { status: t.status }, t.next);
    expect(t.status).toHaveBeenCalledWith(401);
    expect(t.json).toHaveBeenCalledWith({ error: "Sign in required.", reason: "signed-out" });
    expect(req.sublayUser).toBeUndefined();
    expect(t.next).not.toHaveBeenCalled();
  });

  it("no response from Sublay → next(SublayAuthError) with no status", async () => {
    const t = setup(new Error("network"));
    await t.mw({ headers: { authorization: "Bearer at1" } }, { status: t.status }, t.next);
    const forwarded = t.next.mock.calls[0][0];
    expect(forwarded).toBeInstanceOf(SublayAuthError);
    expect(forwarded).toMatchObject({ sublayStatus: null, sublayCode: null });
    expect(t.status).not.toHaveBeenCalled();
  });

  it("a refused check → next(SublayAuthError) carrying only status and code, never the request", async () => {
    const axiosLike = Object.assign(new Error("Request failed with status code 429"), {
      status: 429,
      config: { headers: { Authorization: "Bearer svc_secret" }, data: '{"accessToken":"at1"}' },
      response: { status: 429, data: { error: "Too many", code: "request/rate-limited" } },
    });
    const t = setup(axiosLike);
    await t.mw({ headers: { authorization: "Bearer at1" } }, { status: t.status }, t.next);
    const forwarded = t.next.mock.calls[0][0];
    expect(forwarded).toBeInstanceOf(SublayAuthError);
    expect(forwarded).toMatchObject({ sublayStatus: 429, sublayCode: "request/rate-limited" });
    expect(forwarded.status).toBeUndefined();
    const dump = JSON.stringify(forwarded) + String(forwarded.stack) + forwarded.message;
    expect(dump).not.toContain("svc_secret");
    expect(dump).not.toContain("at1");
  });
});
