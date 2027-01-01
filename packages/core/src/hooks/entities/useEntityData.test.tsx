import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import React, { useState } from "react";
import { render, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeEntity,
  makeAuthUser,
  makeUser,
  makeSpace,
  makeSublayStore,
  mockAxiosPrivate,
  makeSpaceSummary,
} from "../../test-utils";
import { SublayContext, type SublayContextValues } from "../../context/sublay-context";
import { EntityProvider } from "../../context/entity-context";
import useEntity from "./useEntity";
import useUpdateEntity from "./useUpdateEntity";
import { setUser } from "../../store/slices/authSlice";
import useEntityData, { type UseEntityDataProps } from "./useEntityData";

afterEach(() => {
  resetAxiosMocks();
});

describe("useEntityData", () => {
  it("resolves an entity by entityId and caches it for the same ID on a later render", async () => {
    const entityOne = makeEntity({ id: "entity-1" });
    const entityTwo = makeEntity({ id: "entity-2" });

    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entityOne),
      },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entityOne));

    axiosPrivate.mockResponse("get", entityTwo);
    rerender({ entityId: "entity-2" } as UseEntityDataProps);
    await waitFor(() => expect(result.current.entity).toEqual(entityTwo));

    rerender({ entityId: "entity-1" } as UseEntityDataProps);
    await waitFor(() => expect(result.current.entity).toEqual(entityOne));

    // Only 2 GET calls total: the cached entity-1 lookup on the 3rd render
    // didn't trigger a 3rd request.
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("resolves an entity by foreignId, passing createIfNotFound through", async () => {
    const entity = makeEntity({ foreignId: "ext-1" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useEntityData({ foreignId: "ext-1", createIfNotFound: true }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity),
      },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entity));

    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/entities/by-foreign-id");
    expect(call.config?.params).toMatchObject({
      foreignId: "ext-1",
      createIfNotFound: true,
    });
  });

  it("resolves an entity by shortId", async () => {
    const entity = makeEntity({ shortId: "short-1" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useEntityData({ shortId: "short-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity),
      },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entity));

    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/entities/by-short-id");
  });

  it("uses a directly-provided entity prop without fetching", async () => {
    const entity = makeEntity({ id: "entity-1" });

    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useEntityData({ entity }),
    );

    expect(result.current.entity).toEqual(entity);
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });

  it("is loading from the first render, and not once loaded", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );
    expect(result.current.loading).toBe(true);
    expect(result.current.entity).toBeUndefined();

    await waitFor(() => expect(result.current.entity).toEqual(entity));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("isn't loading with an entity prop", () => {
    const { result } = renderHookWithAxios(() =>
      useEntityData({ entity: makeEntity({ id: "entity-1" }) }),
    );
    expect(result.current.loading).toBe(false);
  });

  it("an entity that isn't found: null, with the not-found error", async () => {
    const { result } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockError("get", 404, {
            error: "Entity not found",
            code: "entity/not-found",
          }),
      },
    );

    await waitFor(() => expect(result.current.entity).toBeNull());
    expect(result.current.loading).toBe(false);
    expect(result.current.error?.code).toBe("entity/not-found");
  });

  it("a failed request (network): null, with the error", async () => {
    const { result } = renderHookWithAxios(
      () => useEntityData({ shortId: "short-1" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockNetworkError("get") },
    );

    await waitFor(() => expect(result.current.entity).toBeNull());
    expect(result.current.loading).toBe(false);
    expect(result.current.error).not.toBeNull();
  });

  it("switching to an entity that fails to load never leaves the previous one", async () => {
    const entityOne = makeEntity({ id: "entity-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entityOne),
      },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entityOne));

    axiosPrivate.mockError("get", 404, { code: "entity/not-found" });
    rerender({ entityId: "entity-2" } as UseEntityDataProps);
    await waitFor(() => expect(result.current.entity).toBeNull());
    expect(result.current.error?.code).toBe("entity/not-found");
    expect(result.current.loading).toBe(false);

    // Back to the first: from the cache, the error cleared.
    rerender({ entityId: "entity-1" } as UseEntityDataProps);
    await waitFor(() => expect(result.current.entity).toEqual(entityOne));
    expect(result.current.error).toBeNull();
  });

  it("a failed reload with new options keeps the entity held, with the error", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity),
      },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entity));

    axiosPrivate.mockNetworkError("get");
    rerender({ entityId: "entity-1", include: "space" } as UseEntityDataProps);
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.entity).toEqual(entity);
    expect(result.current.loading).toBe(false);
  });

  it("a failed load after the user changes clears the previous account's entity", async () => {
    const entity = makeEntity({ id: "entity-1", userReaction: "upvote" });
    const { result, axiosPrivate, store } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1" }),
      {
        user: makeAuthUser({ id: "user-a" }),
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity),
      },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entity));

    axiosPrivate.mockError("get", 404, { code: "entity/not-found" });
    act(() => {
      store.dispatch(setUser(makeAuthUser({ id: "user-b" })));
    });
    await waitFor(() => expect(result.current.entity).toBeNull());
    expect(result.current.error?.code).toBe("entity/not-found");
  });

  it("clearing the entity during a reload stops loading", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity),
      },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entity));

    let release!: (data: unknown) => void;
    vi.mocked(axiosPrivate.instance.get as () => Promise<unknown>).mockImplementationOnce(
      (() => new Promise((resolve) => { release = (data) => resolve({ data, status: 200 }); })) as never,
    );
    rerender({ entityId: "entity-1", include: "space" } as UseEntityDataProps);
    await waitFor(() => expect(result.current.loading).toBe(true));

    act(() => {
      result.current.setEntity(null);
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      release(entity);
    });
    expect(result.current.entity).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("a failed update rejects without setting error", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entity));

    axiosPrivate.mockError("patch", 403, { code: "entity/forbidden" });
    await act(async () => {
      await result.current.updateEntity({ title: "x" }).catch(() => undefined);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.entity).toEqual(entity);
  });

  it("updates the entity via updateEntity", async () => {
    const entity = makeEntity({ id: "entity-1", title: "Old" });

    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useEntityData({ entity }),
    );

    const updated = { ...entity, title: "New" };
    axiosPrivate.mockResponse("patch", updated);

    let returned;
    await act(async () => {
      returned = await result.current.updateEntity({ title: "New" });
    });

    expect(returned).toEqual(updated);
    expect(result.current.entity).toEqual(updated);

    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/entities/entity-1");
    expect(call.body).toMatchObject({ title: "New" });
  });

  it("updateEntity and deleteEntity reject with sdk/not-loaded when there is no entity yet", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useEntityData({} as UseEntityDataProps),
    );

    await expect(result.current.updateEntity({ title: "New" })).rejects.toMatchObject({
      name: "SublayError",
      code: "sdk/not-loaded",
    });
    await expect(result.current.deleteEntity()).rejects.toMatchObject({
      name: "SublayError",
      code: "sdk/not-loaded",
    });
    // Not loaded wins over a wrapped `update` object.
    await expect(
      result.current.updateEntity({ update: { title: "New" } } as any),
    ).rejects.toMatchObject({ name: "SublayError", code: "sdk/not-loaded" });
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
    expect(axiosPrivate.calls("delete")).toHaveLength(0);
  });

  it("updateEntity rejects with the server's error and leaves the entity as it was", async () => {
    const entity = makeEntity({ id: "entity-1", title: "Old" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEntityData({ entity }));

    axiosPrivate.mockError("patch", 403, { error: "Not yours.", code: "entity/forbidden" });

    let caught: unknown;
    await act(async () => {
      caught = await result.current.updateEntity({ title: "New" }).catch((e: unknown) => e);
    });

    expect(caught).toMatchObject({
      name: "SublayError",
      code: "entity/forbidden",
      status: 403,
      message: "Not yours.",
    });
    expect(result.current.entity).toEqual(entity);
  });

  it("deletes the entity via deleteEntity and holds null once it's gone (404)", async () => {
    const entity = makeEntity({ id: "entity-1" });

    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useEntityData({ entity }),
    );

    axiosPrivate.mockResponse("delete", undefined, 204);
    axiosPrivate.mockError("get", 404, { error: "Entity not found.", code: "entity/not-found" });

    await act(async () => {
      await result.current.deleteEntity();
    });

    expect(result.current.entity).toBeNull();

    const [call] = axiosPrivate.calls("delete");
    expect(call.url).toBe("/test-project/entities/entity-1");
    const [refetch] = axiosPrivate.calls("get");
    expect(refetch.url).toBe("/test-project/entities/entity-1");
  });

  it("holds the ghost when the entity is still served after the delete (ghost mode)", async () => {
    const entity = makeEntity({ id: "entity-1", foreignId: "f-1" });
    const ghost = makeEntity({
      id: "entity-1",
      foreignId: "f-1",
      title: null,
      content: null,
      userId: null,
      user: null,
      userDeletedAt: "2026-01-01T00:00:00.000Z",
    });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useEntityData({ foreignId: "f-1", include: "user" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entity));

    axiosPrivate.mockResponse("delete", undefined, 204);
    axiosPrivate.mockResponse("get", ghost);

    await act(async () => {
      await result.current.deleteEntity();
    });

    expect(result.current.entity).toEqual(ghost);
    const gets = axiosPrivate.calls("get");
    expect(gets).toHaveLength(2);
    // Read again by id, with the provider's own fetch options.
    expect(gets[1].url).toBe("/test-project/entities/entity-1");
    expect(gets[1].config?.params).toMatchObject({ include: "user" });
  });

  it("a failed read after the delete still resolves, and leaves null, not loading", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEntityData({ entity }));
    vi.spyOn(console, "error").mockImplementation(() => {});

    axiosPrivate.mockResponse("delete", undefined, 204);
    axiosPrivate.mockError("get", 500, { message: "Internal error" });

    let settled: unknown = "pending";
    await act(async () => {
      settled = await result.current.deleteEntity().catch((e: unknown) => e);
    });

    expect(settled).toBeUndefined();
    expect(result.current.entity).toBeNull();
  });

  it("rejects when deleteEntity's request fails, with the entity left as it was", async () => {
    const entity = makeEntity({ id: "entity-1" });

    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useEntityData({ entity }),
    );

    axiosPrivate.mockError("delete", 500, { error: "Internal error" });

    let caught: unknown;
    await act(async () => {
      caught = await result.current.deleteEntity().catch((e: unknown) => e);
    });

    expect(caught).toMatchObject({ name: "SublayError", status: 500, message: "Internal error" });
    expect(result.current.entity).toEqual(entity);
    // Nothing is read again after a delete that didn't happen.
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });
});

describe("useEntityData — signed-in user changes", () => {
  it("fetches the entity again, past its cache, when the user signs out or switches accounts", async () => {
    const asUserA = makeEntity({ id: "entity-1", userReaction: "upvote" });
    const signedOut = makeEntity({ id: "entity-1", userReaction: null });
    const asUserB = makeEntity({ id: "entity-1", userReaction: "downvote" });

    const { result, axiosPrivate, store } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1" }),
      {
        user: makeAuthUser({ id: "user-a" }),
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", asUserA),
      },
    );

    await waitFor(() => expect(result.current.entity?.userReaction).toBe("upvote"));

    axiosPrivate.mockResponse("get", signedOut);
    act(() => {
      store.dispatch(setUser(null));
    });
    await waitFor(() => expect(result.current.entity?.userReaction).toBeNull());

    axiosPrivate.mockResponse("get", asUserB);
    act(() => {
      store.dispatch(setUser(makeAuthUser({ id: "user-b" })));
    });
    await waitFor(() => expect(result.current.entity?.userReaction).toBe("downvote"));

    expect(axiosPrivate.calls("get")).toHaveLength(3);
  });

  it("leaves an entity passed in as a prop as it is", async () => {
    const entity = makeEntity({ id: "entity-1", userReaction: "upvote" });

    const { result, axiosPrivate, store } = renderHookWithAxios(
      () => useEntityData({ entity }),
      { user: makeAuthUser({ id: "user-a" }) },
    );

    act(() => {
      store.dispatch(setUser(null));
    });

    expect(result.current.entity).toEqual(entity);
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });
});

describe("useEntityData — entity prop", () => {
  // REGRESSION (#233): an inline `entity` object is a fresh reference every
  // render. Held raw in the sync effect's deps, any re-render set state, which
  // re-rendered, which set state again: an endless loop. (Mount alone didn't
  // loop: the first sync sets the same object the state started with.)
  it("does not loop when re-rendered with an inline entity prop", async () => {
    const base = makeEntity({ id: "entity-1" });
    let renders = 0;
    const { result, rerender } = renderHookWithAxios(() => {
      renders += 1;
      // The old code looped synchronously; fail instead of hanging.
      if (renders > 50) throw new Error("render loop");
      return useEntityData({ entity: { ...base } } as UseEntityDataProps);
    });

    for (let i = 0; i < 3; i += 1) rerender();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(renders).toBeLessThan(10);
    expect(result.current.entity).toEqual(base);
  });

  it("still takes an entity prop whose content really changes", async () => {
    const base = makeEntity({ id: "entity-1" });
    let renders = 0;
    const { result, rerender } = renderHookWithAxios(
      (props: { value: string }) => {
        renders += 1;
        if (renders > 50) throw new Error("render loop");
        return useEntityData({ entity: { ...base, title: props.value } } as UseEntityDataProps);
      },
      { initialProps: { value: "first" } },
    );

    rerender({ value: "second" });
    await waitFor(() => expect(result.current.entity?.title).toBe("second"));
  });
  it("follows a list's copy passed in as the prop when its nested fields change", async () => {
    const base = makeEntity({
      id: "entity-1",
      saved: { isSaved: false, collections: [] },
    });
    const { result, rerender } = renderHookWithAxios(
      (props: { entity: typeof base }) =>
        useEntityData({ entity: props.entity } as UseEntityDataProps),
      { initialProps: { entity: base } },
    );

    const updated = {
      ...base,
      userReaction: "upvote" as const,
      reactionCounts: { ...base.reactionCounts, upvote: 1 },
      saved: { isSaved: true, collections: [{ id: "c1", name: "Reading" }] },
    };
    rerender({ entity: updated });
    await waitFor(() => expect(result.current.entity).toEqual(updated));
  });
  describe("after an edit", () => {
    const held = () =>
      makeEntity({
        id: "entity-1",
        title: "Old",
        userReaction: "upvote",
        user: makeUser({ id: "author", avatarFileId: "file-1" }),
        space: makeSpaceSummary({ id: "space-1" }),
        saved: { isSaved: true, collections: [{ id: "c1", name: "Reading" }] },
      });
    // As the server answers an edit: no `saved` / `space`, a null
    // `userReaction`, and the author without files.
    const response = () =>
      makeEntity({
        id: "entity-1",
        title: "New",
        updatedAt: "2024-02-01T00:00:00.000Z",
        userReaction: null,
        user: makeUser({ id: "author" }),
      });
    const expected = () => ({
      ...held(),
      title: "New",
      updatedAt: "2024-02-01T00:00:00.000Z",
    });

    it("updateEntity keeps what the response lacks or doesn't fill for the viewer", async () => {
      const { result, axiosPrivate } = renderHookWithAxios(() =>
        useEntityData({ entity: held() }),
      );
      axiosPrivate.mockResponse("patch", response());

      await act(async () => {
        await result.current.updateEntity({ title: "New" });
      });

      expect(result.current.entity).toEqual(expected());
    });

    it("useUpdateEntity inside an EntityProvider applies the edit the same way", async () => {
      const store = makeSublayStore();
      const axiosPrivate = mockAxiosPrivate();
      axiosPrivate.mockResponse("patch", response());
      const entity = held();
      function Wrapper({ children }: { children: React.ReactNode }) {
        return (
          <Provider store={store}>
            <SublayContext.Provider
              value={{ projectId: "test-project", project: null } as SublayContextValues}
            >
              <EntityProvider entity={entity}>{children}</EntityProvider>
            </SublayContext.Provider>
          </Provider>
        );
      }
      const { result } = renderHook(
        () => ({ provided: useEntity().entity, updateEntity: useUpdateEntity() }),
        { wrapper: Wrapper },
      );

      await act(async () => {
        await result.current.updateEntity({ entityId: "entity-1", title: "New" });
      });

      expect(result.current.provided).toEqual(expected());
    });
  });
});

describe("useUpdateEntity / updateEntity with more than one EntityProvider", () => {
  const A = makeEntity({ id: "A", title: "A" });
  const B = makeEntity({ id: "B", title: "B" });

  function renderTree(tree: (probe: React.ReactNode) => React.ReactNode, probe: React.ReactNode) {
    const store = makeSublayStore();
    const axiosPrivate = mockAxiosPrivate();
    axiosPrivate.mockResponse("patch", { ...B, title: "B2" });
    return render(
      <Provider store={store}>
        <SublayContext.Provider
          value={{ projectId: "test-project", project: null } as SublayContextValues}
        >
          {tree(probe)}
        </SublayContext.Provider>
      </Provider>,
    );
  }

  it("an edit of B inside A's provider leaves A's entity as it is", async () => {
    const seen: { outer?: string | null } = {};
    let updateEntity!: ReturnType<typeof useUpdateEntity>;
    function Probe() {
      updateEntity = useUpdateEntity();
      seen.outer = useEntity().entity?.title;
      return null;
    }
    renderTree((probe) => <EntityProvider entity={A}>{probe}</EntityProvider>, <Probe />);
    expect(seen.outer).toBe("A");

    await act(async () => {
      await updateEntity({ entityId: "B", title: "B2" });
    });
    expect(seen.outer).toBe("A");
  });

  it("an inner provider's own updateEntity updates the inner provider, not the outer one", async () => {
    const seen: { outer?: string | null; inner?: string | null } = {};
    let inner!: ReturnType<typeof useEntity>;
    function Outer() {
      seen.outer = useEntity().entity?.title;
      return null;
    }
    function Inner() {
      inner = useEntity();
      seen.inner = inner.entity?.title;
      return null;
    }
    renderTree(
      (probe) => (
        <EntityProvider entity={A}>
          <Outer />
          <EntityProvider entity={B}>{probe}</EntityProvider>
        </EntityProvider>
      ),
      <Inner />,
    );

    await act(async () => {
      await inner.updateEntity!({ title: "B2" });
    });
    expect(seen.inner).toBe("B2");
    expect(seen.outer).toBe("A");
  });
});

describe("useEntityData — include and top-comment options", () => {
  const waitABit = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

  it("sends include on the by-id fetch, joined with commas", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1", include: ["user", "space"] }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entity));
    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/entities/entity-1");
    expect(call.config?.params).toMatchObject({ include: "user,space" });
  });

  it("sends include and the top-comment options on the short-id fetch", async () => {
    const entity = makeEntity({ shortId: "short-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () =>
        useEntityData({
          shortId: "short-1",
          include: ["topComments"],
          topCommentsLimit: 3,
          topCommentsSortByReaction: "like",
        }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entity));
    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/entities/by-short-id");
    expect(call.config?.params).toMatchObject({
      shortId: "short-1",
      include: "topComments",
      topCommentsLimit: 3,
      topCommentsSortByReaction: "like",
    });
  });

  it("sends include on the foreign-id fetch", async () => {
    const entity = makeEntity({ foreignId: "ext-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useEntityData({ foreignId: "ext-1", include: "user" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entity));
    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/entities/by-foreign-id");
    expect(call.config?.params).toMatchObject({ foreignId: "ext-1", include: "user" });
    expect(call.config?.params).not.toHaveProperty("createIfNotFound");
  });

  it("sends include and the top-comment options on the fetch-or-create", async () => {
    const entity = makeEntity({ foreignId: "ext-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () =>
        useEntityData({
          foreignId: "ext-1",
          createIfNotFound: true,
          include: ["space", "topComments"],
          topCommentsLimit: 2,
        }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity, 201) },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entity));
    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params).toMatchObject({
      foreignId: "ext-1",
      createIfNotFound: true,
      include: "space,topComments",
      topCommentsLimit: 2,
    });
  });

  it("leaves the top-comment options out when include doesn't ask for topComments", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () =>
        useEntityData({
          entityId: "entity-1",
          include: "user",
          topCommentsLimit: 3,
          topCommentsSortByReaction: "like",
        }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );

    await waitFor(() => expect(result.current.entity).toEqual(entity));
    const params = axiosPrivate.calls("get")[0].config?.params;
    expect(params).not.toHaveProperty("topCommentsLimit");
    expect(params).not.toHaveProperty("topCommentsSortByReaction");
  });

  it("fetches again when include changes, and uses the cache when it changes back", async () => {
    const plain = makeEntity({ id: "entity-1", title: "plain" });
    const withUser = makeEntity({ id: "entity-1", title: "with user", user: makeUser() });

    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", plain),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("plain"));

    axiosPrivate.mockResponse("get", withUser);
    rerender({ entityId: "entity-1", include: ["user"] });
    await waitFor(() => expect(result.current.entity?.title).toBe("with user"));
    expect(axiosPrivate.calls("get")[1].config?.params).toMatchObject({ include: "user" });

    rerender({ entityId: "entity-1" });
    await waitFor(() => expect(result.current.entity?.title).toBe("plain"));

    // The same include as a single value is the same request, so the cache.
    rerender({ entityId: "entity-1", include: "user" });
    await waitFor(() => expect(result.current.entity?.title).toBe("with user"));

    await waitABit();
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("fetches again when a top-comment option changes with include=topComments", async () => {
    const first = makeEntity({ id: "entity-1", title: "limit 1" });
    const second = makeEntity({ id: "entity-1", title: "limit 3" });

    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { limit: number }) =>
        useEntityData({
          entityId: "entity-1",
          include: ["topComments"],
          topCommentsLimit: props.limit,
        }),
      {
        initialProps: { limit: 1 },
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", first),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("limit 1"));

    axiosPrivate.mockResponse("get", second);
    rerender({ limit: 3 });
    await waitFor(() => expect(result.current.entity?.title).toBe("limit 3"));
    expect(axiosPrivate.calls("get")[1].config?.params).toMatchObject({ topCommentsLimit: 3 });
  });

  it("doesn't fetch again when a top-comment option changes without include=topComments", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { limit: number }) =>
        useEntityData({ entityId: "entity-1", include: "user", topCommentsLimit: props.limit }),
      {
        initialProps: { limit: 1 },
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity),
      },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entity));

    rerender({ limit: 3 });
    await waitABit();
    expect(axiosPrivate.calls("get")).toHaveLength(1);
  });

  it("doesn't loop or fetch again when re-rendered with the same inline include array", async () => {
    const entity = makeEntity({ id: "entity-1" });
    let renders = 0;
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      () => {
        renders += 1;
        if (renders > 50) throw new Error("render loop");
        return useEntityData({ entityId: "entity-1", include: ["user", "space"] });
      },
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", entity) },
    );
    await waitFor(() => expect(result.current.entity).toEqual(entity));

    for (let i = 0; i < 3; i += 1) rerender();
    await waitABit();

    expect(renders).toBeLessThan(15);
    expect(axiosPrivate.calls("get")).toHaveLength(1);
  });

  it("drops a response to a request made for options that have since changed", async () => {
    let resolveSlow!: (value: unknown) => void;
    const plain = makeEntity({ id: "entity-1", title: "plain" });
    const withUser = makeEntity({ id: "entity-1", title: "with user" });
    const seen: (string | null | undefined)[] = [];

    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => {
        const data = useEntityData(props);
        seen.push(data.entity?.title);
        return data;
      },
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => {
          vi.spyOn(axiosPrivate.instance, "get").mockImplementationOnce(
            () => new Promise((resolve) => (resolveSlow = resolve)),
          );
        },
      },
    );

    axiosPrivate.mockResponse("get", withUser);
    rerender({ entityId: "entity-1", include: "user" });
    await waitFor(() => expect(result.current.entity?.title).toBe("with user"));

    await act(async () => {
      resolveSlow({ data: plain, status: 200 });
    });
    await waitABit();
    expect(result.current.entity?.title).toBe("with user");
    expect(seen).not.toContain("plain");
  });

  it("ignores the options for an entity passed in", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useEntityData({ entity, include: ["user"], topCommentsLimit: 2 }),
    );

    await waitABit();
    expect(result.current.entity).toEqual(entity);
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });

  it("takes the options next to either an entity or an id from one conditional object", () => {
    // Type-level: the options are allowed on every variant, so a caller can
    // pick the identifier at runtime and pass `include` once.
    const pick = (e: ReturnType<typeof makeEntity> | null): UseEntityDataProps => {
      const source = e ? { entity: e } : { entityId: "entity-1" };
      return { ...source, include: "user" };
    };
    expect(pick(null)).toMatchObject({ entityId: "entity-1", include: "user" });
  });

  it("fetches again with the same include when the user signs out", async () => {
    const signedIn = makeEntity({ id: "entity-1", userReaction: "upvote" });
    const signedOut = makeEntity({ id: "entity-1", userReaction: null });

    const { result, axiosPrivate, store } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1", include: ["user", "saved"] }),
      {
        user: makeAuthUser({ id: "user-a" }),
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", signedIn),
      },
    );
    await waitFor(() => expect(result.current.entity?.userReaction).toBe("upvote"));

    axiosPrivate.mockResponse("get", signedOut);
    act(() => {
      store.dispatch(setUser(null));
    });
    await waitFor(() => expect(result.current.entity?.userReaction).toBeNull());

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(calls[1].config?.params).toMatchObject({ include: "user,saved" });
  });
});

describe("useEntityData — requests superseded or undone", () => {
  const waitABit = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

  // Makes the next GET wait until the returned function is called.
  function holdNextGet(axiosPrivate: { instance: { get: unknown } }) {
    let release!: (data: unknown) => void;
    // The harness already spies on `get`; queue on that same spy so its
    // recorded calls still include this one.
    vi.mocked(axiosPrivate.instance.get as () => Promise<unknown>).mockImplementationOnce(
      (() =>
        new Promise((resolve) => {
          release = (data) => resolve({ data, status: 200 });
        })) as never,
    );
    return (data: unknown) =>
      act(async () => {
        release(data);
      });
  }

  it("options A → B → A before B lands: B's response is dropped", async () => {
    const plain = makeEntity({ id: "entity-1", title: "plain" });
    const seen: (string | null | undefined)[] = [];
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => {
        const data = useEntityData(props);
        seen.push(data.entity?.title);
        return data;
      },
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", plain),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("plain"));

    const releaseB = holdNextGet(axiosPrivate);
    rerender({ entityId: "entity-1", include: "user" });
    rerender({ entityId: "entity-1" });
    await releaseB(makeEntity({ id: "entity-1", title: "with user" }));
    await waitABit();

    expect(result.current.entity?.title).toBe("plain");
    expect(seen).not.toContain("with user");
  });

  it("ids X → Y → X before Y lands: Y's response is dropped", async () => {
    const x = makeEntity({ id: "X", title: "X" });
    const seen: (string | null | undefined)[] = [];
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => {
        const data = useEntityData(props);
        seen.push(data.entity?.title);
        return data;
      },
      {
        initialProps: { entityId: "X" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", x),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));

    const releaseY = holdNextGet(axiosPrivate);
    rerender({ entityId: "Y" });
    rerender({ entityId: "X" });
    await releaseY(makeEntity({ id: "Y", title: "Y" }));
    await waitABit();

    expect(result.current.entity?.title).toBe("X");
    expect(seen).not.toContain("Y");
  });

  it("switching to an entity prop while a fetch is in flight drops that fetch", async () => {
    const given = makeEntity({ id: "given", title: "given" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      { initialProps: { entityId: "Y" } as UseEntityDataProps },
    );
    const releaseY = holdNextGet(axiosPrivate);
    rerender({ entityId: "Z" });
    rerender({ entity: given });
    await releaseY(makeEntity({ id: "Z", title: "Z" }));
    await waitABit();

    expect(result.current.entity?.title).toBe("given");
  });

  it("an edit under options A survives A → B → A", async () => {
    const a = makeEntity({ id: "entity-1", title: "old" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", a),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("old"));

    axiosPrivate.mockResponse("patch", { ...a, title: "edited" });
    await act(async () => {
      await result.current.updateEntity({ title: "edited" });
    });

    axiosPrivate.mockResponse("get", { ...a, title: "edited", user: makeUser() });
    rerender({ entityId: "entity-1", include: "user" });
    await waitFor(() => expect(result.current.entity?.user).toBeTruthy());

    rerender({ entityId: "entity-1" });
    await waitABit();
    expect(result.current.entity?.title).toBe("edited");
  });

  it("an edit under options B isn't undone by A's older cached copy", async () => {
    const a = makeEntity({ id: "entity-1", title: "old" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", a),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("old"));

    axiosPrivate.mockResponse("get", { ...a, user: makeUser() });
    rerender({ entityId: "entity-1", include: "user" });
    await waitFor(() => expect(result.current.entity?.user).toBeTruthy());

    act(() => {
      result.current.setEntity((current) => current && { ...current, commentsCount: 9 });
    });

    axiosPrivate.mockResponse("get", { ...a, commentsCount: 9 });
    rerender({ entityId: "entity-1" });
    await waitABit();
    expect(result.current.entity?.commentsCount).toBe(9);
  });

  it("a deleted entity isn't brought back from the cache", async () => {
    const a = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useEntityData({ entityId: "entity-1" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", a) },
    );
    await waitFor(() => expect(result.current.entity).toEqual(a));

    axiosPrivate.mockResponse("delete", undefined, 204);
    axiosPrivate.mockError("get", 404, { code: "entity/not-found" });
    await act(async () => {
      await result.current.deleteEntity();
    });
    await waitABit();

    expect(result.current.entity).toBeNull();
    // The one read after the delete, not a cache hit.
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("a delete that resolves after switching to another id leaves the new entity", async () => {
    const x = makeEntity({ id: "X", title: "X" });
    const y = makeEntity({ id: "Y", title: "Y" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "X" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", x),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));

    let releaseDelete!: () => void;
    vi.mocked(axiosPrivate.instance.delete as () => Promise<unknown>).mockImplementationOnce(
      (() =>
        new Promise((resolve) => {
          releaseDelete = () => resolve({ data: undefined, status: 204 });
        })) as never,
    );
    let deleting!: Promise<void>;
    act(() => {
      deleting = result.current.deleteEntity();
    });

    axiosPrivate.mockResponse("get", y);
    rerender({ entityId: "Y" });
    await waitFor(() => expect(result.current.entity?.title).toBe("Y"));

    // The read of X after its delete: X is gone.
    axiosPrivate.mockError("get", 404, { code: "entity/not-found" });
    await act(async () => {
      releaseDelete();
      await deleting;
    });
    await waitABit();
    expect(result.current.entity?.title).toBe("Y");

    // Y's cache entry survived the delete: away to Z and back is no request.
    axiosPrivate.mockResponse("get", makeEntity({ id: "Z", title: "Z" }));
    rerender({ entityId: "Z" });
    await waitFor(() => expect(result.current.entity?.title).toBe("Z"));
    rerender({ entityId: "Y" });
    await waitFor(() => expect(result.current.entity?.title).toBe("Y"));
    expect(axiosPrivate.calls("get")).toHaveLength(4);
  });

  it.each([
    ["entityId", (id: string) => ({ entityId: id })],
    ["shortId", (id: string) => ({ shortId: `short-${id}` })],
  ] as const)(
    "switching away (%s) while a delete is out: the deleted entity's re-read doesn't land on the new one",
    async (_label, propsFor) => {
      const x = makeEntity({ id: "X", shortId: "short-X", title: "X" });
      const y = makeEntity({ id: "Y", shortId: "short-Y", title: "Y" });
      const { result, rerender, axiosPrivate } = renderHookWithAxios(
        (props: UseEntityDataProps) => useEntityData(props),
        {
          initialProps: propsFor("X") as UseEntityDataProps,
          beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", x),
        },
      );
      await waitFor(() => expect(result.current.entity?.title).toBe("X"));

      let releaseDelete!: () => void;
      vi.mocked(axiosPrivate.instance.delete as () => Promise<unknown>).mockImplementationOnce(
        (() =>
          new Promise((resolve) => {
            releaseDelete = () => resolve({ data: undefined, status: 204 });
          })) as never,
      );
      let deleting!: Promise<void>;
      act(() => {
        deleting = result.current.deleteEntity();
      });

      // Y's fetch is held; X's re-read (a ghost) answers first.
      const releaseY = holdNextGet(axiosPrivate);
      rerender(propsFor("Y") as UseEntityDataProps);
      const ghost = makeEntity({
        id: "X",
        shortId: "short-X",
        title: null,
        content: null,
        userId: null,
        userDeletedAt: "2026-01-01T00:00:00.000Z",
      });
      axiosPrivate.mockResponse("get", ghost);

      await act(async () => {
        releaseDelete();
        await deleting;
      });
      await waitABit();
      // Still loading Y: neither X's ghost nor null.
      expect(result.current.entity).toBeUndefined();
      const gets = axiosPrivate.calls("get");
      expect(gets[gets.length - 1].url).toBe("/test-project/entities/X");

      await releaseY(y);
      await waitABit();
      expect(result.current.entity?.title).toBe("Y");
    },
  );

  it("clearing the entity while another id's fetch is in flight doesn't cancel that fetch", async () => {
    const x = makeEntity({ id: "X", title: "X" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "X" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", x),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));

    const releaseY = holdNextGet(axiosPrivate);
    rerender({ entityId: "Y" });
    act(() => {
      result.current.setEntity(undefined);
    });
    await releaseY(makeEntity({ id: "Y", title: "Y" }));
    await waitABit();

    expect(result.current.entity?.title).toBe("Y");
  });

  it("a local change batched with a switch to a cached id stays with its own entity", async () => {
    const x = makeEntity({ id: "X", title: "X", commentsCount: 0 });
    const y = makeEntity({ id: "Y", title: "Y" });
    const { result, axiosPrivate } = renderHookWithAxios(
      () => {
        const [id, setId] = useState("X");
        return { ...useEntityData({ entityId: id }), setId };
      },
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", x) },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));
    axiosPrivate.mockResponse("get", y);
    act(() => result.current.setId("Y"));
    await waitFor(() => expect(result.current.entity?.title).toBe("Y"));
    act(() => result.current.setId("X"));
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));

    act(() => {
      result.current.setEntity((c) => c && { ...c, commentsCount: 42 });
      result.current.setId("Y");
    });
    await waitABit();
    expect(result.current.entity?.id).toBe("Y");

    act(() => result.current.setId("X"));
    await waitABit();
    expect(result.current.entity?.id).toBe("X");
    expect(result.current.entity?.commentsCount).toBe(42);

    act(() => result.current.setId("Y"));
    await waitABit();
    expect(result.current.entity?.id).toBe("Y");
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("a delete during an options-change fetch of the same entity stays deleted", async () => {
    const x = makeEntity({ id: "X", title: "X" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "X" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", x),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));

    const releaseWithUser = holdNextGet(axiosPrivate);
    rerender({ entityId: "X", include: "user" });
    axiosPrivate.mockResponse("delete", undefined, 204);
    const releaseAfterDelete = holdNextGet(axiosPrivate);
    let deleting!: Promise<void>;
    await act(async () => {
      deleting = result.current.deleteEntity();
    });

    // The options-change fetch lands after the delete: it's dropped.
    await releaseWithUser({ ...x, user: makeUser() });
    await waitABit();
    expect(result.current.entity).toBeUndefined();

    // The read after the delete: X is gone.
    await releaseAfterDelete(null as never);

    await act(async () => {
      await deleting;
    });
    await waitABit();
    expect(result.current.entity).toBeNull();
  });

  it("an entity with another id set locally isn't filed under the held identifier", async () => {
    const x = makeEntity({ id: "X", title: "X" });
    const y = makeEntity({ id: "Y", title: "Y" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "X" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", x),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));
    axiosPrivate.mockResponse("get", y);
    rerender({ entityId: "Y" });
    await waitFor(() => expect(result.current.entity?.title).toBe("Y"));
    rerender({ entityId: "X" });
    await waitFor(() => expect(result.current.entity?.title).toBe("X"));

    act(() => {
      result.current.setEntity(makeEntity({ id: "other", title: "other" }));
    });
    rerender({ entityId: "Y" });
    await waitFor(() => expect(result.current.entity?.title).toBe("Y"));
    rerender({ entityId: "X" });
    await waitABit();

    expect(result.current.entity?.id).toBe("X");
  });

  it("local changes during an options-change fetch don't start more requests", async () => {
    const a = makeEntity({ id: "entity-1", title: "plain" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEntityDataProps) => useEntityData(props),
      {
        initialProps: { entityId: "entity-1" } as UseEntityDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", a),
      },
    );
    await waitFor(() => expect(result.current.entity?.title).toBe("plain"));

    const releaseB = holdNextGet(axiosPrivate);
    rerender({ entityId: "entity-1", include: "user" });
    act(() => {
      result.current.setEntity((c) => c && { ...c, commentsCount: 1 });
    });
    act(() => {
      result.current.setEntity((c) => c && { ...c, commentsCount: 2 });
    });
    await releaseB({ ...a, title: "with user" });
    await waitABit();

    expect(axiosPrivate.calls("get")).toHaveLength(2);
    expect(result.current.entity?.title).toBe("with user");
  });
});

describe("EntityProvider — include", () => {
  it("passes include through to its fetch", async () => {
    const store = makeSublayStore();
    const axiosPrivate = mockAxiosPrivate();
    const entity = makeEntity({ id: "entity-1" });
    axiosPrivate.mockResponse("get", entity);
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <Provider store={store}>
          <SublayContext.Provider
            value={{ projectId: "test-project", project: null } as SublayContextValues}
          >
            <EntityProvider entityId="entity-1" include={["user", "space"]}>
              {children}
            </EntityProvider>
          </SublayContext.Provider>
        </Provider>
      );
    }
    const { result } = renderHook(() => useEntity().entity, { wrapper: Wrapper });

    await waitFor(() => expect(result.current).toEqual(entity));
    expect(axiosPrivate.calls("get")[0].config?.params).toMatchObject({
      include: "user,space",
    });
  });
});

describe("useEntityData updateEntity input shape", () => {
  it("throws on an `update` wrapper, before any request", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEntityData({ entity }));

    await expect(
      result.current.updateEntity({ update: { title: "New" } } as any),
    ).rejects.toThrow(
      "[Sublay] useEntity().updateEntity: pass the changes as the argument itself, not inside an `update` object.",
    );
    await expect(
      result.current.updateEntity({ update: { title: "New" } } as any),
    ).rejects.toMatchObject({ name: "SublayError", code: "sdk/invalid-input" });
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
  });

  it("sends the provider's entity id in the path, not the body", async () => {
    const entity = makeEntity({ id: "entity-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEntityData({ entity }));
    axiosPrivate.mockResponse("patch", { ...entity, title: "New" });

    await act(async () => {
      await result.current.updateEntity({ title: "New" });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/entities/entity-1");
    expect(call.body).not.toHaveProperty("entityId");
  });
});
