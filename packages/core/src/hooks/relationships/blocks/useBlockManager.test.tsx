import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeAuthUser, makeUser } from "../../../test-utils";
import useBlockManager from "./useBlockManager";

afterEach(() => {
  resetAxiosMocks();
});

describe("useBlockManager", () => {
  it("loads the block status on mount and toggles to unblock", async () => {
    const user = makeAuthUser({ id: "user-1" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useBlockManager({ userId: "user-2" }),
      {
        user,
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", {
            isBlocking: true,
            block: { id: "block-1", user: makeUser({ id: "user-2" }), createdAt: "2024-01-01T00:00:00.000Z" },
          }),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isBlocking).toBe(true);

    axiosPrivate.mockResponse("delete", undefined, 204);

    await act(async () => {
      await result.current.toggleBlock();
    });

    expect(result.current.isBlocking).toBe(false);
    const [call] = axiosPrivate.calls("delete");
    expect(call.url).toBe("/test-project/users/user-2/block");
  });

  it("toggles to block when not currently blocking", async () => {
    const user = makeAuthUser({ id: "user-1" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useBlockManager({ userId: "user-2" }),
      {
        user,
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { isBlocking: false }),
      },
    );

    await waitFor(() => expect(result.current.isBlocking).toBe(false));

    axiosPrivate.mockResponse(
      "post",
      { id: "block-1", user: makeUser({ id: "user-2" }), createdAt: "2024-01-01T00:00:00.000Z" },
      201,
    );

    await act(async () => {
      await result.current.toggleBlock();
    });

    expect(result.current.isBlocking).toBe(true);
    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/users/user-2/block");
  });

  it("does not fetch and stays idle when checking your own userId", () => {
    const user = makeAuthUser({ id: "user-1" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useBlockManager({ userId: "user-1" }),
      { user },
    );

    expect(result.current.isBlocking).toBeNull();
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });

  it("falls back to isBlocking=false without throwing when the status fetch fails", async () => {
    const user = makeAuthUser({ id: "user-1" });

    const { result } = renderHookWithAxios(
      () => useBlockManager({ userId: "user-2" }),
      {
        user,
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockError("get", 500, { message: "Internal error" }),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isBlocking).toBe(false);
  });
  const ok = (data: unknown, status = 200) =>
    ({ data, status, statusText: "OK", headers: {}, config: {} }) as any;
  const deferred = <T = unknown,>() => {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((res) => {
      resolve = res;
    });
    return { promise, resolve };
  };
  const loaded = (value: boolean) =>
    renderHookWithAxios(() => useBlockManager({ userId: "user-2" }), {
      user: makeAuthUser({ id: "user-1" }),
      beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { isBlocking: value }),
    });

  it("toggleBlock resolves with the new state", async () => {
    const { result, axiosPrivate } = loaded(false);
    await waitFor(() => expect(result.current.isBlocking).toBe(false));

    axiosPrivate.mockResponse("post", { id: "row-1" }, 201);
    let returned: unknown;
    await act(async () => {
      returned = await result.current.toggleBlock();
    });
    expect(returned).toBe(true);

    axiosPrivate.mockResponse("delete", undefined, 204);
    await act(async () => {
      returned = await result.current.toggleBlock();
    });
    expect(returned).toBe(false);
    expect(result.current.isBlocking).toBe(false);
  });

  it("toggleBlock rejects the server's error, keeps the state and doesn't log", async () => {
    const { result, axiosPrivate } = loaded(true);
    await waitFor(() => expect(result.current.isBlocking).toBe(true));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    axiosPrivate.mockError("delete", 403, { error: "No.", code: "user/forbidden" });
    let caught: unknown;
    await act(async () => {
      caught = await result.current.toggleBlock().catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", code: "user/forbidden", status: 403 });
    expect(result.current.isBlocking).toBe(true);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("toggleBlock guards: signed out, own id, not loaded", async () => {
    const signedOut = renderHookWithAxios(() => useBlockManager({ userId: "user-2" }));
    await expect(signedOut.result.current.toggleBlock()).rejects.toMatchObject({
      code: "sdk/not-signed-in",
    });
    resetAxiosMocks();

    const self = renderHookWithAxios(() => useBlockManager({ userId: "user-1" }), {
      user: makeAuthUser({ id: "user-1" }),
    });
    await expect(self.result.current.toggleBlock()).rejects.toMatchObject({
      code: "sdk/invalid-state",
    });
    resetAxiosMocks();

    const pending = deferred();
    const loading = renderHookWithAxios(() => useBlockManager({ userId: "user-2" }), {
      user: makeAuthUser({ id: "user-1" }),
      beforeRender: ({ axiosPrivate }) =>
        (axiosPrivate.instance.get as any).mockImplementationOnce(() => pending.promise),
    });
    await expect(loading.result.current.toggleBlock()).rejects.toMatchObject({
      code: "sdk/not-loaded",
    });
    expect(loading.axiosPrivate.calls("post")).toHaveLength(0);
    await act(async () => {
      pending.resolve(ok({ isBlocking: false }));
    });
  });

  it("toggleBlock: a double click sends one request; the second rejects sdk/in-progress", async () => {
    const { result, axiosPrivate } = loaded(false);
    await waitFor(() => expect(result.current.isBlocking).toBe(false));

    const pending = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pending.promise);
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.toggleBlock();
      second = result.current.toggleBlock();
    });
    await expect(second).rejects.toMatchObject({ code: "sdk/in-progress" });
    expect(axiosPrivate.calls("post")).toHaveLength(1);

    await act(async () => {
      pending.resolve(ok({ id: "row-1" }, 201));
      await first;
    });
    expect(result.current.isBlocking).toBe(true);

    // Free again once it settled.
    axiosPrivate.mockResponse("delete", undefined, 204);
    await act(async () => {
      await result.current.toggleBlock();
    });
    expect(result.current.isBlocking).toBe(false);
  });

  it("toggleBlock: a userId change mid-request resolves with the new state but writes nothing", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { userId: string }) => useBlockManager(props),
      {
        user: makeAuthUser({ id: "user-1" }),
        initialProps: { userId: "user-2" },
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { isBlocking: false }),
      },
    );
    await waitFor(() => expect(result.current.isBlocking).toBe(false));

    const pending = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pending.promise);
    let toggling!: Promise<unknown>;
    act(() => {
      toggling = result.current.toggleBlock();
    });

    axiosPrivate.mockResponse("get", { isBlocking: false });
    rerender({ userId: "user-3" });
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let returned: unknown;
    await act(async () => {
      pending.resolve(ok({ id: "row-1" }, 201));
      returned = await toggling;
    });
    expect(returned).toBe(true);
    expect(result.current.isBlocking).toBe(false);
  });
});
