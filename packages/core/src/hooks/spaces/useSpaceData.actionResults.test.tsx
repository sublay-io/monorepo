import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios as renderHookWithAxiosBase,
  makeAuthUser,
  resetAxiosMocks,
  makeSpaceDetailed,
  makeMemberPermissions,
  makeSpaceSummary,
  axiosErrorWithStatus,
} from "../../test-utils";
import { toSublayError } from "../../errors/SublayError";
import useSpaceData, { type UseSpaceDataProps } from "./useSpaceData";

// The space actions need a signed-in user: every hook here renders with one
// unless a test passes its own `user`.
const renderHookWithAxios: typeof renderHookWithAxiosBase = (callback, options = {}) =>
  renderHookWithAxiosBase(callback, { user: makeAuthUser(), ...options });

afterEach(() => {
  resetAxiosMocks();
});

const ok = (data: unknown, status = 200) =>
  ({ data, status, statusText: "OK", headers: {}, config: {} }) as any;
const deferred = <T = unknown,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const serverError = (status: number, body: unknown) =>
  toSublayError(axiosErrorWithStatus(status, body));

function mockBreadcrumb(axiosPrivate: { mockResponse: (m: "get", d: unknown) => void }) {
  axiosPrivate.mockResponse("get", { data: [] });
}

function membershipRecord(status: "active" | "pending") {
  return {
    id: "membership-1",
    spaceId: "space-1",
    userId: "user-1",
    role: "member",
    status,
    joinedAt: "2024-01-01T00:00:00.000Z",
    createdAt: "2024-01-01T00:00:00.000Z",
  };
}

// The update response: no hierarchy, no standing.
function updateResponse(space: ReturnType<typeof makeSpaceDetailed>, changes: object) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { parentSpace, childSpaces, isMember, userStatus, ...base } = space;
  return { ...base, ...changes };
}

function renderWithSpace(space = makeSpaceDetailed({ id: "space-1" })) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const rendered = renderHookWithAxios(() => useSpaceData({ space }), {
    beforeRender: ({ axiosPrivate }) => mockBreadcrumb(axiosPrivate),
  });
  return { ...rendered, space };
}

describe("useSpaceData actions: results and failures", () => {
  it("every action rejects with sdk/not-loaded, before sending, when no space is held", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useSpaceData({} as UseSpaceDataProps),
    );

    for (const run of [
      () => result.current.updateSpace({ name: "New" }),
      // Not loaded wins over a wrapped `update` object.
      () => result.current.updateSpace({ update: { name: "New" } } as any),
      () => result.current.deleteSpace(),
      () => result.current.joinSpace(),
      () => result.current.leaveSpace(),
    ]) {
      await expect(run()).rejects.toMatchObject({
        name: "SublayError",
        code: "sdk/not-loaded",
      });
    }
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
    expect(axiosPrivate.calls("delete")).toHaveLength(0);
    expect(axiosPrivate.calls("post")).toHaveLength(0);
    // A refusal before sending isn't the hook's error.
    expect(result.current.error).toBeNull();
  });

  it("every action rejects with sdk/not-signed-in first, before sending, when nobody is signed in", async () => {
    const space = makeSpaceDetailed({ id: "space-1" });
    for (const props of [{ space }, {} as UseSpaceDataProps]) {
      const { result, axiosPrivate } = renderHookWithAxios(() => useSpaceData(props), {
        user: null,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { data: [] }),
      });

      for (const run of [
        () => result.current.updateSpace({ name: "New" }),
        // Not signed in wins over a wrapped `update` object and over no space.
        () => result.current.updateSpace({ update: { name: "New" } } as any),
        () => result.current.deleteSpace(),
        () => result.current.joinSpace(),
        () => result.current.leaveSpace(),
      ]) {
        await expect(run()).rejects.toMatchObject({
          name: "SublayError",
          code: "sdk/not-signed-in",
        });
      }
      expect(axiosPrivate.calls("patch")).toHaveLength(0);
      expect(axiosPrivate.calls("delete")).toHaveLength(0);
      expect(axiosPrivate.calls("post")).toHaveLength(0);
      expect(result.current.error).toBeNull();
    }
  });

  it("the wrapped-update refusal carries sdk/invalid-input", async () => {
    const { result, axiosPrivate } = renderWithSpace();
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    await expect(
      result.current.updateSpace({ update: { name: "New" } } as any),
    ).rejects.toMatchObject({ name: "SublayError", code: "sdk/invalid-input" });
  });

  it("updateSpace rejects with the server's error, sets error, and a later success clears it", async () => {
    const { result, axiosPrivate, space } = renderWithSpace(
      makeSpaceDetailed({ id: "space-1", name: "Old" }),
    );
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    axiosPrivate.mockError("patch", 403, { error: "Not allowed.", code: "space/forbidden" });
    let caught: unknown;
    await act(async () => {
      caught = await result.current.updateSpace({ name: "New" }).catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({
      name: "SublayError",
      code: "space/forbidden",
      status: 403,
      message: "Not allowed.",
    });
    expect(result.current.error).toBe(caught);
    expect(result.current.space).toEqual(space);

    const updated = updateResponse(space, { name: "New" });
    axiosPrivate.mockResponse("patch", updated);
    let returned: unknown;
    await act(async () => {
      returned = await result.current.updateSpace({ name: "New" });
    });
    expect(returned).toEqual(updated);
    expect(result.current.space?.name).toBe("New");
    expect(result.current.error).toBeNull();
  });

  it("deleteSpace rejects with the server's error and keeps the space; a later success clears error", async () => {
    const { result, axiosPrivate, space } = renderWithSpace();
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    axiosPrivate.mockError("delete", 500, { error: "Internal error" });
    let caught: unknown;
    await act(async () => {
      caught = await result.current.deleteSpace().catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", status: 500, message: "Internal error" });
    expect(result.current.error).toBe(caught);
    expect(result.current.space).toEqual(space);

    axiosPrivate.mockResponse("delete", "", 204);
    let settled: unknown = "pending";
    await act(async () => {
      settled = await result.current.deleteSpace();
    });
    expect(settled).toBeUndefined();
    expect(result.current.space).toBeUndefined();
    expect(result.current.error).toBeNull();
  });

  it("a space deleted by id isn't shown again from the cache or loaded again", async () => {
    const space = makeSpaceDetailed({ id: "space-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useSpaceData({ spaceId: "space-1" }),
      {
        beforeRender: ({ axiosPrivate }) => {
          axiosPrivate.mockResponse("get", space);
          mockBreadcrumb(axiosPrivate);
        },
      },
    );
    await waitFor(() => expect(result.current.space).toEqual(space));
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));

    axiosPrivate.mockResponse("delete", "", 204);
    await act(async () => {
      await result.current.deleteSpace();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(result.current.space).toBeUndefined();
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("joinSpace resolves with the membership the server sent", async () => {
    const { result, axiosPrivate, space } = renderWithSpace();
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    axiosPrivate.mockResponse("post", membershipRecord("pending"), 201);
    axiosPrivate.mockResponse("get", { ...space, userStatus: "pending" });
    let returned: unknown;
    await act(async () => {
      returned = await result.current.joinSpace();
    });
    expect(returned).toEqual(membershipRecord("pending"));
    expect(result.current.isPending).toBe(true);
  });

  it("a join whose reload fails resolves with the membership and sets error", async () => {
    const { result, axiosPrivate, space } = renderWithSpace();
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    axiosPrivate.mockResponse("post", membershipRecord("active"), 201);
    axiosPrivate.mockError("get", 500, { error: "Internal error" });
    let settled: unknown = "pending";
    await act(async () => {
      settled = await result.current.joinSpace().catch((e: unknown) => ({ rejected: e }));
    });
    expect(settled).toEqual(membershipRecord("active"));
    expect(result.current.error?.message).toBe("Internal error");
    expect(result.current.space).toEqual(space);
  });

  it("a leave whose reload fails resolves and sets error", async () => {
    const { result, axiosPrivate } = renderWithSpace(
      makeSpaceDetailed({ id: "space-1", isMember: true, userStatus: "active" }),
    );
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    axiosPrivate.mockResponse("delete", "", 204);
    axiosPrivate.mockError("get", 500, { error: "Internal error" });
    let settled: unknown = "pending";
    await act(async () => {
      settled = await result.current.leaveSpace().catch((e: unknown) => ({ rejected: e }));
    });
    expect(settled).toBeUndefined();
    expect(result.current.error?.message).toBe("Internal error");
  });

  it("a failed join clears nothing: a later successful join clears the error", async () => {
    const { result, axiosPrivate, space } = renderWithSpace();
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    axiosPrivate.mockError("post", 500, { error: "Internal error" });
    await act(async () => {
      await result.current.joinSpace().catch(() => {});
    });
    expect(result.current.error?.message).toBe("Internal error");

    axiosPrivate.mockResponse("post", membershipRecord("active"), 201);
    axiosPrivate.mockResponse("get", { ...space, isMember: true, userStatus: "active" });
    await act(async () => {
      await result.current.joinSpace();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isMember).toBe(true);
  });

  it("a spaceId switch during an update: resolves with the result, writes nothing to the new space", async () => {
    const shown: string[] = [];
    const spaceA = makeSpaceDetailed({ id: "space-a", name: "A" });
    const spaceB = makeSpaceDetailed({ id: "space-b", name: "B" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { spaceId: string }) => {
        const values = useSpaceData(props);
        shown.push(values.space === undefined ? "undefined" : (values.space?.id ?? "null"));
        return values;
      },
      {
        initialProps: { spaceId: "space-a" },
        beforeRender: ({ axiosPrivate }) => {
          axiosPrivate.mockResponse("get", spaceA);
          mockBreadcrumb(axiosPrivate);
        },
      },
    );
    await waitFor(() => expect(result.current.space?.id).toBe("space-a"));
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));

    const pendingPatch = deferred();
    (axiosPrivate.instance.patch as any).mockImplementationOnce(() => pendingPatch.promise);
    let updating!: Promise<unknown>;
    act(() => {
      updating = result.current.updateSpace({ name: "A2" });
    });

    axiosPrivate.mockResponse("get", spaceB);
    mockBreadcrumb(axiosPrivate);
    rerender({ spaceId: "space-b" });
    await waitFor(() => expect(result.current.space?.id).toBe("space-b"));
    // Every render from here on shows the new record, never the old one
    // (nor nothing): a write onto it would show even if the fetch effect
    // later restored it from the cache.
    const afterSwitch = shown.length;

    const updated = updateResponse(spaceA, { name: "A2" });
    let returned: unknown;
    await act(async () => {
      pendingPatch.resolve(ok(updated));
      returned = await updating;
    });
    expect(returned).toEqual(updated);
    expect(result.current.space).toEqual(spaceB);
    expect(result.current.error).toBeNull();
    expect(shown.slice(afterSwitch).filter((id) => id !== "space-b")).toEqual([]);
    expect(shown.slice(afterSwitch)).not.toContain("space-a");
  });

  it("a spaceId switch during a failing update rejects without setting error on the new space", async () => {
    const spaceA = makeSpaceDetailed({ id: "space-a" });
    const spaceB = makeSpaceDetailed({ id: "space-b" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { spaceId: string }) => useSpaceData(props),
      {
        initialProps: { spaceId: "space-a" },
        beforeRender: ({ axiosPrivate }) => {
          axiosPrivate.mockResponse("get", spaceA);
          mockBreadcrumb(axiosPrivate);
        },
      },
    );
    await waitFor(() => expect(result.current.space?.id).toBe("space-a"));
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));

    const pendingPatch = deferred();
    (axiosPrivate.instance.patch as any).mockImplementationOnce(() => pendingPatch.promise);
    let updating!: Promise<unknown>;
    act(() => {
      updating = result.current.updateSpace({ name: "A2" });
    });

    axiosPrivate.mockResponse("get", spaceB);
    mockBreadcrumb(axiosPrivate);
    rerender({ spaceId: "space-b" });
    await waitFor(() => expect(result.current.space?.id).toBe("space-b"));

    let caught: unknown;
    await act(async () => {
      pendingPatch.reject(serverError(500, { error: "Internal error" }));
      caught = await updating.catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", status: 500 });
    expect(result.current.space).toEqual(spaceB);
    expect(result.current.error).toBeNull();
  });

  it("an update landing after a join's reload keeps the reloaded standing and hierarchy", async () => {
    const space = makeSpaceDetailed({
      id: "space-1",
      name: "Old",
      membersCount: 5,
      isMember: false,
      userStatus: null,
    });
    const { result, axiosPrivate } = renderWithSpace(space);
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    const pendingPatch = deferred();
    (axiosPrivate.instance.patch as any).mockImplementationOnce(() => pendingPatch.promise);
    let updating!: Promise<unknown>;
    act(() => {
      updating = result.current.updateSpace({ name: "New" });
    });

    const child = makeSpaceSummary({ id: "child-1", shortId: "c1", name: "Child", slug: null });
    axiosPrivate.mockResponse("post", membershipRecord("active"), 201);
    axiosPrivate.mockResponse("get", {
      ...space,
      membersCount: 6,
      isMember: true,
      userStatus: "active",
      memberPermissions: makeMemberPermissions({ canPost: true, canRead: true }),
      childSpaces: [child],
    });
    await act(async () => {
      await result.current.joinSpace();
    });
    expect(result.current.isMember).toBe(true);

    await act(async () => {
      pendingPatch.resolve(ok(updateResponse(space, { name: "New" })));
      await updating;
    });
    expect(result.current.space?.name).toBe("New");
    expect(result.current.isMember).toBe(true);
    expect(result.current.membershipStatus).toBe("active");
    expect(result.current.childSpaces).toEqual([child]);
  });

  it("a delete landing after a switch to another space leaves the new space shown", async () => {
    const shown: string[] = [];
    const spaceA = makeSpaceDetailed({ id: "space-a" });
    const spaceB = makeSpaceDetailed({ id: "space-b" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { spaceId: string }) => {
        const values = useSpaceData(props);
        shown.push(values.space === undefined ? "undefined" : (values.space?.id ?? "null"));
        return values;
      },
      {
        initialProps: { spaceId: "space-a" },
        beforeRender: ({ axiosPrivate }) => {
          axiosPrivate.mockResponse("get", spaceA);
          mockBreadcrumb(axiosPrivate);
        },
      },
    );
    await waitFor(() => expect(result.current.space?.id).toBe("space-a"));
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));

    const pendingDelete = deferred();
    (axiosPrivate.instance.delete as any).mockImplementationOnce(() => pendingDelete.promise);
    let deleting!: Promise<unknown>;
    act(() => {
      deleting = result.current.deleteSpace();
    });

    axiosPrivate.mockResponse("get", spaceB);
    mockBreadcrumb(axiosPrivate);
    rerender({ spaceId: "space-b" });
    await waitFor(() => expect(result.current.space?.id).toBe("space-b"));
    // Every render from here on shows the new record, never the old one
    // (nor nothing): a write onto it would show even if the fetch effect
    // later restored it from the cache.
    const afterSwitch = shown.length;

    await act(async () => {
      pendingDelete.resolve(ok("", 204));
      await deleting;
    });
    expect(result.current.space).toEqual(spaceB);
    expect(shown.slice(afterSwitch).filter((id) => id !== "space-b")).toEqual([]);
    expect(shown.slice(afterSwitch)).not.toContain("space-a");
  });
});
