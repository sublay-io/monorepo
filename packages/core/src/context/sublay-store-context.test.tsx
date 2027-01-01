import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import axiosPublic from "../config/axios";
import {
  hasSignedTokenSource,
  markSignedTokenExchanged,
  requestSignedToken,
  resetSignedTokenSource,
} from "../config/signedTokenSource";

import { SublayStoreProvider } from "./sublay-store-context";
import { sublayStore } from "../store";
import { useSublaySelector } from "../store/hooks";
import { selectInitialized, setInitialized, resetAuth } from "../store/slices/authSlice";
import {
  registerAccountManager,
  setAccountsReady,
  clearAllAccounts,
} from "../store/slices/accountsSlice";

// SublayStoreProvider mounts the real `sublayStore` singleton (not a
// per-test store), so leftover state from one test is visible to the next —
// reset every slice this component touches.
afterEach(() => {
  act(() => {
    sublayStore.dispatch(resetAuth());
    sublayStore.dispatch(setInitialized(false));
    sublayStore.dispatch(clearAllAccounts());
    sublayStore.dispatch(setAccountsReady(false));
  });
});

describe("SublayStoreProvider", () => {
  it("initializes auth immediately when no AccountManager registers", async () => {
    const { result } = renderHook(() => useSublaySelector(selectInitialized), {
      wrapper: ({ children }) => (
        <SublayStoreProvider projectId="test-project">{children}</SublayStoreProvider>
      ),
    });

    await waitFor(() => expect(result.current).toBe(true));
  });

  it("waits for the AccountManager to report ready before initializing auth", async () => {
    act(() => {
      sublayStore.dispatch(registerAccountManager());
    });

    const { result } = renderHook(() => useSublaySelector(selectInitialized), {
      wrapper: ({ children }) => (
        <SublayStoreProvider projectId="test-project">{children}</SublayStoreProvider>
      ),
    });

    // Flush the provider's one-microtask wait for AccountManager
    // registration. Auth must still be blocked: a manager registered, but it
    // hasn't signaled `accountsReady` yet.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current).toBe(false);

    act(() => {
      sublayStore.dispatch(setAccountsReady(true));
    });

    await waitFor(() => expect(result.current).toBe(true));
  });
});

describe("SublayStoreProvider getSignedToken", () => {
  // An earlier test registered an AccountManager on the shared store, and
  // nothing unregisters one: mark it ready so start-up isn't held.
  beforeEach(() => {
    act(() => {
      sublayStore.dispatch(setAccountsReady(true));
    });
  });

  afterEach(() => {
    resetSignedTokenSource();
    vi.restoreAllMocks();
  });

  it("registers the latest getSignedToken while mounted, and clears it on unmount", async () => {
    const first = vi.fn(async () => "jwt-1");
    const second = vi.fn(async () => "jwt-2");
    const { rerender, unmount } = render(
      <SublayStoreProvider projectId="test-project" getSignedToken={first}>
        <span />
      </SublayStoreProvider>,
    );
    expect(hasSignedTokenSource()).toBe(true);

    rerender(
      <SublayStoreProvider projectId="test-project" getSignedToken={second}>
        <span />
      </SublayStoreProvider>,
    );
    await expect(requestSignedToken()).resolves.toBe("jwt-2");
    expect(first).not.toHaveBeenCalled();

    // Let this provider's own start-up finish, so it doesn't land in the next test.
    await waitFor(() => expect(sublayStore.getState().sublay.auth.initialized).toBe(true));
    unmount();
    expect(hasSignedTokenSource()).toBe(false);
  });

  it("doesn't exchange a signedToken the SDK already exchanged into the current session", async () => {
    markSignedTokenExchanged("jwt-1");
    act(() => {
      sublayStore.dispatch(setInitialized(true));
    });
    const post = vi.spyOn(axiosPublic, "post");

    const { result } = renderHook(() => useSublaySelector(selectInitialized), {
      wrapper: ({ children }) => (
        <SublayStoreProvider projectId="test-project" signedToken="jwt-1">
          {children}
        </SublayStoreProvider>
      ),
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(post).not.toHaveBeenCalled();
    expect(result.current).toBe(true);
  });

  it("still starts up with that token when nothing is initialized", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    markSignedTokenExchanged("jwt-1");
    const post = vi
      .spyOn(axiosPublic, "post")
      .mockRejectedValue(Object.assign(new Error("offline"), { isAxiosError: true }));

    renderHook(() => useSublaySelector(selectInitialized), {
      wrapper: ({ children }) => (
        <SublayStoreProvider projectId="test-project" signedToken="jwt-1">
          {children}
        </SublayStoreProvider>
      ),
    });

    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][0]).toMatch(/verify-external-user$/);
    await waitFor(() => expect(sublayStore.getState().sublay.auth.initialized).toBe(true));
  });
});
