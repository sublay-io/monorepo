import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { SublayError } from "@sublay/core";

const useProject = vi.fn();
const useSublayDispatch = vi.fn();
const useSublaySelector = vi.fn();
const requestOAuthAuthorizationUrl = vi.fn();
const parseOAuthRedirectUrl = vi.fn();
const handleOAuthRedirect = vi.fn();
const openAuthSessionAsync = vi.fn();
const linkingParse = vi.fn();
const dispatch = vi.fn();

vi.mock("@sublay/core", async (importOriginal) => {
  // The real error class and helper: the hook builds its errors with them.
  const { SublayError, SDK_ERROR_CODES, toSublayError } =
    await importOriginal<typeof import("@sublay/core")>();
  return {
    SublayError,
    SDK_ERROR_CODES,
    toSublayError,
    useProject: () => useProject(),
    useSublayDispatch: () => useSublayDispatch(),
    useSublaySelector: (selector: unknown) => useSublaySelector(selector),
    selectAccessToken: "selectAccessToken-placeholder",
    requestOAuthAuthorizationUrl: (...args: unknown[]) => requestOAuthAuthorizationUrl(...args),
    parseOAuthRedirectUrl: (...args: unknown[]) => parseOAuthRedirectUrl(...args),
    handleOAuthRedirect: (...args: unknown[]) => handleOAuthRedirect(...args),
  };
});

vi.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (...args: unknown[]) => openAuthSessionAsync(...args),
}));

vi.mock("expo-linking", () => ({
  parse: (...args: unknown[]) => linkingParse(...args),
}));

import useOAuthSignIn from "./useOAuthSignIn";

describe("useOAuthSignIn (expo)", () => {
  beforeEach(() => {
    useProject.mockReturnValue({ projectId: "project-1" });
    useSublayDispatch.mockReturnValue(dispatch);
    useSublaySelector.mockReturnValue(null);
    parseOAuthRedirectUrl.mockReturnValue({
      accessToken: null,
      refreshToken: null,
      error: null,
      errorDescription: null,
    });
    linkingParse.mockReturnValue({ queryParams: {} });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("initiateOAuth", () => {
    it("requires redirectAfterAuth since there is no window.location default on mobile", async () => {
      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.initiateOAuth({ provider: "google" }).catch((e: unknown) => e);
      });

      expect(caught).toMatchObject({ name: "SublayError", code: "sdk/invalid-input" });
      expect(requestOAuthAuthorizationUrl).not.toHaveBeenCalled();
      expect(result.current.error?.message).toBe("redirectAfterAuth is required on mobile.");
    });

    it("sets an error and skips the request when projectId is unavailable", async () => {
      useProject.mockReturnValue({ projectId: null });
      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.initiateOAuth({
          provider: "google",
          redirectAfterAuth: "myapp://auth/callback",
        }).catch((e: unknown) => e);
      });

      expect(caught).toBeInstanceOf(SublayError);
      expect((caught as SublayError).code).toBeUndefined();
      expect(requestOAuthAuthorizationUrl).not.toHaveBeenCalled();
      expect(result.current.error?.message).toBe("No projectId available.");
    });

    it("opens the system browser and dispatches tokens on a successful redirect", async () => {
      requestOAuthAuthorizationUrl.mockResolvedValue("https://provider/auth");
      openAuthSessionAsync.mockResolvedValue({
        type: "success",
        url: "myapp://auth/callback#accessToken=a1&refreshToken=r1",
      });
      parseOAuthRedirectUrl.mockReturnValue({
        accessToken: "a1",
        refreshToken: "r1",
        error: null,
        errorDescription: null,
      });
      handleOAuthRedirect.mockReturnValue({ success: true, error: null });

      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.initiateOAuth({
          provider: "google",
          redirectAfterAuth: "myapp://auth/callback",
        }).catch((e: unknown) => e);
      });

      expect(requestOAuthAuthorizationUrl).toHaveBeenCalledWith({
        projectId: "project-1",
        endpoint: "authorize",
        provider: "google",
        redirectAfterAuth: "myapp://auth/callback",
        accessToken: null,
      });
      expect(openAuthSessionAsync).toHaveBeenCalledWith(
        "https://provider/auth",
        "myapp://auth/callback",
      );
      expect(handleOAuthRedirect).toHaveBeenCalledWith({
        dispatch,
        projectId: "project-1",
        params: { accessToken: "a1", refreshToken: "r1", error: null, errorDescription: null },
      });
      expect(caught).toBeUndefined();
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
    });

    for (const type of ["cancel", "dismiss", "opened"]) {
      it(`rejects sdk/canceled with error left null when the browser result is "${type}"`, async () => {
        requestOAuthAuthorizationUrl.mockResolvedValue("https://provider/auth");
        openAuthSessionAsync.mockResolvedValue({ type });

        const { result } = renderHook(() => useOAuthSignIn());

        let caught: unknown;
        await act(async () => {
          caught = await result.current
            .initiateOAuth({ provider: "google", redirectAfterAuth: "myapp://auth/callback" })
            .catch((e: unknown) => e);
        });

        expect(caught).toMatchObject({ name: "SublayError", code: "sdk/canceled" });
        expect(handleOAuthRedirect).not.toHaveBeenCalled();
        expect(result.current.loading).toBe(false);
        expect(result.current.error).toBeNull();
      });
    }

    it("rejects sdk/in-progress with error left null when another auth session is open (locked)", async () => {
      requestOAuthAuthorizationUrl.mockResolvedValue("https://provider/auth");
      openAuthSessionAsync.mockResolvedValue({ type: "locked" });

      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current
          .initiateOAuth({ provider: "google", redirectAfterAuth: "myapp://auth/callback" })
          .catch((e: unknown) => e);
      });

      expect(caught).toMatchObject({ name: "SublayError", code: "sdk/in-progress" });
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it("a cancel after a failure leaves error null (cleared when the attempt starts)", async () => {
      requestOAuthAuthorizationUrl.mockRejectedValueOnce(new Error("network down"));
      const { result } = renderHook(() => useOAuthSignIn());
      await act(async () => {
        await result.current
          .initiateOAuth({ provider: "google", redirectAfterAuth: "myapp://auth/callback" })
          .catch(() => undefined);
      });
      expect(result.current.error?.message).toBe("network down");

      requestOAuthAuthorizationUrl.mockResolvedValueOnce("https://provider/auth");
      openAuthSessionAsync.mockResolvedValueOnce({ type: "cancel" });
      await act(async () => {
        await result.current
          .initiateOAuth({ provider: "google", redirectAfterAuth: "myapp://auth/callback" })
          .catch(() => undefined);
      });
      expect(result.current.error).toBeNull();
    });

    it("surfaces a redirect error returned by handleOAuthRedirect", async () => {
      requestOAuthAuthorizationUrl.mockResolvedValue("https://provider/auth");
      openAuthSessionAsync.mockResolvedValue({
        type: "success",
        url: "myapp://auth/callback?error=access_denied",
      });
      handleOAuthRedirect.mockReturnValue({
        success: false,
        error: new SublayError("access_denied", { code: "access_denied" }),
      });

      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.initiateOAuth({
          provider: "google",
          redirectAfterAuth: "myapp://auth/callback",
        }).catch((e: unknown) => e);
      });

      expect(caught).toMatchObject({ name: "SublayError", code: "access_denied" });
      expect(result.current.error?.message).toBe("access_denied");
      expect(result.current.error?.code).toBe("access_denied");
    });

    it("reports a generic failure when no tokens come back and there is no explicit error", async () => {
      requestOAuthAuthorizationUrl.mockResolvedValue("https://provider/auth");
      openAuthSessionAsync.mockResolvedValue({
        type: "success",
        url: "myapp://auth/callback",
      });
      handleOAuthRedirect.mockReturnValue({ success: false, error: null });

      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.initiateOAuth({
          provider: "google",
          redirectAfterAuth: "myapp://auth/callback",
        }).catch((e: unknown) => e);
      });

      expect(caught).toBeInstanceOf(SublayError);
      expect(result.current.error?.message).toBe("OAuth sign-in failed: no tokens were returned.");
    });

    it("merges expo-linking's query error fields with the core fragment parse", async () => {
      requestOAuthAuthorizationUrl.mockResolvedValue("https://provider/auth");
      openAuthSessionAsync.mockResolvedValue({
        type: "success",
        url: "myapp://auth/callback?error=access_denied&error_description=User+cancelled",
      });
      parseOAuthRedirectUrl.mockReturnValue({
        accessToken: null,
        refreshToken: null,
        error: null,
        errorDescription: null,
      });
      linkingParse.mockReturnValue({
        queryParams: { error: "access_denied", error_description: "User cancelled" },
      });
      handleOAuthRedirect.mockReturnValue({
        success: false,
        error: new SublayError("User cancelled", { code: "access_denied" }),
      });

      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.initiateOAuth({
          provider: "google",
          redirectAfterAuth: "myapp://auth/callback",
        }).catch((e: unknown) => e);
      });

      expect(handleOAuthRedirect).toHaveBeenCalledWith({
        dispatch,
        projectId: "project-1",
        params: {
          accessToken: null,
          refreshToken: null,
          error: "access_denied",
          errorDescription: "User cancelled",
        },
      });
      expect(caught).toMatchObject({ code: "access_denied" });
      expect(result.current.error?.message).toBe("User cancelled");
    });

    it("surfaces the rejection message and clears loading when the authorize request throws", async () => {
      requestOAuthAuthorizationUrl.mockRejectedValue(new Error("network down"));
      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.initiateOAuth({
          provider: "google",
          redirectAfterAuth: "myapp://auth/callback",
        }).catch((e: unknown) => e);
      });

      expect((caught as SublayError).message).toBe("network down");
      expect(result.current.error?.message).toBe("network down");
      expect(result.current.loading).toBe(false);
    });
  });

  describe("linkOAuthProvider", () => {
    it("delegates the signed-in check to the gated core call rather than short-circuiting", async () => {
      // The `!accessToken` guard used to live here and reject outright. That
      // failed a cold start, where the token is still null while the bootstrap
      // is in flight — the sharpest case on mobile, since the app can be resumed
      // straight onto a settings screen. `requestOAuthAuthorizationUrl` now waits
      // for the auth gate and throws the same message only once the bootstrap
      // says nobody is signed in.
      useSublaySelector.mockReturnValue(null);
      requestOAuthAuthorizationUrl.mockRejectedValue(
        new Error("Must be authenticated to link an OAuth provider."),
      );
      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.linkOAuthProvider({
          provider: "github",
          redirectAfterAuth: "myapp://settings",
        }).catch((e: unknown) => e);
      });

      expect(requestOAuthAuthorizationUrl).toHaveBeenCalledWith(
        expect.objectContaining({ endpoint: "link", accessToken: null }),
      );
      expect(caught).toBeInstanceOf(SublayError);
      expect(result.current.error?.message).toBe("Must be authenticated to link an OAuth provider.");
      expect(result.current.loading).toBe(false);
    });

    it("attaches the current access token when linking a provider", async () => {
      useSublaySelector.mockReturnValue("access-token-1");
      requestOAuthAuthorizationUrl.mockResolvedValue("https://provider/link");
      openAuthSessionAsync.mockResolvedValue({ type: "dismiss" });

      const { result } = renderHook(() => useOAuthSignIn());

      let caught: unknown;
      await act(async () => {
        caught = await result.current.linkOAuthProvider({
          provider: "github",
          redirectAfterAuth: "myapp://settings",
        }).catch((e: unknown) => e);
      });

      expect(requestOAuthAuthorizationUrl).toHaveBeenCalledWith(
        expect.objectContaining({ endpoint: "link", accessToken: "access-token-1" }),
      );
      expect(caught).toMatchObject({ code: "sdk/canceled" });
    });
  });

  describe("handleOAuthCallback", () => {
    it("is a no-op compatibility shim that always returns false", () => {
      const { result } = renderHook(() => useOAuthSignIn());
      expect(result.current.handleOAuthCallback()).toBe(false);
      expect(handleOAuthRedirect).not.toHaveBeenCalled();
    });
  });
});
