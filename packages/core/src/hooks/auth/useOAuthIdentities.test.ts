import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks } from "../../test-utils";
import useOAuthIdentities, { type OAuthIdentity } from "./useOAuthIdentities";

afterEach(() => {
  resetAxiosMocks();
});

function makeIdentity(overrides: Partial<OAuthIdentity> = {}): OAuthIdentity {
  return {
    id: "identity-1",
    provider: "google",
    providerAccountId: "google-123",
    email: "alice@example.com",
    name: "Alice",
    avatar: null,
    isVerified: true,
    createdAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("useOAuthIdentities", () => {
  it("fetches linked OAuth identities", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useOAuthIdentities());

    const identities = [makeIdentity()];
    axiosPrivate.mockResponse("get", { data: identities, hasPassword: true });

    expect(result.current.hasPassword).toBe(false);

    await act(async () => {
      await result.current.fetchIdentities();
    });

    expect(result.current.identities).toEqual(identities);
    expect(result.current.hasPassword).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();

    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/oauth/identities");
  });

  it("sets an error when fetching fails", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useOAuthIdentities());

    axiosPrivate.mockError("get", 500, { error: "Internal error" });

    await act(async () => {
      await result.current.fetchIdentities();
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.error?.message).toBe("Internal error");
  });

  it("unlinks an identity and removes it from local state", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useOAuthIdentities());

    axiosPrivate.mockResponse("get", { data: [makeIdentity({ id: "identity-1" }), makeIdentity({ id: "identity-2", provider: "github" })] });
    await act(async () => {
      await result.current.fetchIdentities();
    });
    expect(result.current.identities).toHaveLength(2);

    axiosPrivate.mockResponse("delete", {});
    await act(async () => {
      await result.current.unlinkIdentity({ identityId: "identity-1" });
    });

    expect(result.current.identities.map((i) => i.id)).toEqual(["identity-2"]);

    const [call] = axiosPrivate.calls("delete");
    expect(call.url).toBe("/test-project/oauth/identities/identity-1");
  });

  it("rejects and sets error when unlinking fails, leaving local state unchanged", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useOAuthIdentities());

    axiosPrivate.mockResponse("get", { data: [makeIdentity()] });
    await act(async () => {
      await result.current.fetchIdentities();
    });

    axiosPrivate.mockError("delete", 403, { error: "Forbidden" });
    let caught: unknown;
    await act(async () => {
      caught = await result.current
        .unlinkIdentity({ identityId: "identity-1" })
        .catch((e: unknown) => e);
    });

    expect(caught).toMatchObject({ name: "SublayError", status: 403, message: "Forbidden" });
    expect(result.current.error?.message).toBe("Forbidden");
    expect(result.current.loading).toBe(false);
    expect(result.current.identities).toHaveLength(1);
  });

  it("unlinkIdentity: no project rejects without a code; a missing id rejects sdk/invalid-input", async () => {
    const noProject = renderHookWithAxios(() => useOAuthIdentities(), { projectId: "" });
    const caught = await noProject.result.current
      .unlinkIdentity({ identityId: "identity-1" })
      .catch((e: unknown) => e);
    expect(caught).toMatchObject({ name: "SublayError" });
    expect((caught as { code?: string }).code).toBeUndefined();
    expect(noProject.axiosPrivate.calls("delete")).toHaveLength(0);
    resetAxiosMocks();

    const noId = renderHookWithAxios(() => useOAuthIdentities());
    await expect(noId.result.current.unlinkIdentity({ identityId: "" })).rejects.toMatchObject({
      code: "sdk/invalid-input",
    });
  });

  it("a successful unlink clears an earlier error", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useOAuthIdentities());
    axiosPrivate.mockError("delete", 500, { error: "Boom" });
    await act(async () => {
      await result.current.unlinkIdentity({ identityId: "identity-1" }).catch(() => undefined);
    });
    expect(result.current.error).not.toBeNull();

    axiosPrivate.mockResponse("delete", "", 204);
    await act(async () => {
      await result.current.unlinkIdentity({ identityId: "identity-1" });
    });
    expect(result.current.error).toBeNull();
  });

  it("fetchIdentities does nothing when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useOAuthIdentities(), {
      projectId: "",
    });

    await act(async () => {
      await result.current.fetchIdentities();
    });

    expect(axiosPrivate.calls("get")).toHaveLength(0);
    expect(result.current.loading).toBe(false);
  });
});
