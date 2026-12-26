import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, waitFor } from "@testing-library/react";

import {
  renderHookWithStore,
  stubFetchMock,
  unstubFetchMock,
  jsonResponse,
  mockAxiosPrivate,
  resetAxiosMocks,
  makeAuthUser,
  type FetchMockHandle,
  type AxiosMockHandle,
} from "../../test-utils";
import { setUser } from "../../store/slices/authSlice";
import useCollections from "./useCollections";
import { useCollectionsActions } from "./useCollectionsActions";
import { setEntityListEntities } from "../../store/slices/entityListsSlice";
import type { Collection } from "../../interfaces/models/Collection";
import type { Entity } from "../../interfaces/models/Entity";

let fetchHandle: FetchMockHandle;
let axiosPrivate: AxiosMockHandle;

const ROOT: Collection = {
  id: "root",
  userId: "user-1",
  parentCollectionId: null,
  name: "Root",
  isRoot: true,
  entityCount: 0,
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
};

/** Sub-collections by parent id, for the default GET responder below. */
const SUBCOLLECTIONS: Record<string, Collection[]> = {
  root: [{ ...ROOT, id: "child", parentCollectionId: "root", isRoot: false }],
  child: [],
};

function requestUrlAndMethod(args: unknown[]): { url: string; method: string } {
  const req = args[0] as Request | string;
  const url = typeof req === "string" ? req : req.url;
  const method =
    (typeof req === "string"
      ? (args[1] as RequestInit | undefined)?.method
      : (req as Request).method) ?? "GET";
  return { url, method };
}

/**
 * Routes every collections-related GET to a canned response keyed off the URL, so
 * RTK Query's tag-invalidation-triggered background refetches (e.g. after
 * createCollection invalidates the parent's sub-collections list) don't outrun a
 * fixed queue of `mockResolvedValueOnce` calls.
 */
function defaultCollectionsResponder(...args: unknown[]) {
  const { url, method } = requestUrlAndMethod(args);
  if (method === "GET" && url.endsWith("/collections/root")) {
    return jsonResponse(ROOT);
  }
  const subsMatch = url.match(/\/collections\/([^/]+)\/sub-collections$/);
  if (method === "GET" && subsMatch) {
    return jsonResponse({ data: SUBCOLLECTIONS[subsMatch[1]] ?? [] });
  }
  return jsonResponse({}, 404);
}

beforeEach(() => {
  fetchHandle = stubFetchMock(async (...args: unknown[]) => defaultCollectionsResponder(...args));
  axiosPrivate = mockAxiosPrivate();
});

afterEach(() => {
  cleanup();
  unstubFetchMock();
  resetAxiosMocks();
});

describe("useCollections", () => {
  it("auto-fetches the root collection then its sub-collections once a user is present", async () => {
    const { result, store } = renderHookWithStore(() => useCollections());
    store.dispatch(setUser(makeAuthUser()));

    await waitFor(() => expect(result.current.currentCollection?.id).toBe("root"));
    await waitFor(() => expect(result.current.subCollections).toHaveLength(1));
    expect(result.current.subCollections[0].id).toBe("child");
  });

  it("does not fetch the root collection while there is no user", async () => {
    renderHookWithStore(() => useCollections());

    await new Promise((r) => setTimeout(r, 10));
    expect(fetchHandle.calls()).toHaveLength(0);
  });

  describe("CRUD guard clauses", () => {
    it("actions needing the current collection reject with sdk/not-loaded before one loads", async () => {
      const { result } = renderHookWithStore(() => useCollections());

      for (const run of [
        () => result.current.createCollection({ name: "My List" }),
        () => result.current.addToCollection({ entity: { id: "entity-1" } as never }),
        // Not loaded wins over a missing argument.
        () => result.current.addToCollection({ entity: {} as never }),
        () => result.current.removeFromCollection({ entityId: "entity-1" }),
      ]) {
        await expect(run()).rejects.toMatchObject({
          name: "SublayError",
          code: "sdk/not-loaded",
        });
      }
      expect(fetchHandle.calls().some((c) => c.method !== "GET")).toBe(false);
    });

    it("missing arguments reject with sdk/invalid-input before sending", async () => {
      const { result, store } = renderHookWithStore(() => useCollections());
      store.dispatch(setUser(makeAuthUser()));
      await waitFor(() => expect(result.current.currentCollection?.id).toBe("root"));

      for (const run of [
        () => result.current.createCollection({ name: "" }),
        // @ts-expect-error -- intentionally omitting the entity to exercise the guard clause
        () => result.current.addToCollection({ entity: {} }),
        () => result.current.removeFromCollection({ entityId: "" }),
        () => result.current.updateCollection({ collectionId: "", name: "x" }),
        () => result.current.deleteCollection({ collection: undefined as never }),
      ]) {
        await expect(run()).rejects.toMatchObject({
          name: "SublayError",
          code: "sdk/invalid-input",
        });
      }
      expect(fetchHandle.calls().some((c) => c.method !== "GET")).toBe(false);
    });

    it("every action rejects without a code when there is no project", async () => {
      const { result } = renderHookWithStore(() => useCollections(), { projectId: "" });

      for (const run of [
        () => result.current.createCollection({ name: "My List" }),
        () => result.current.updateCollection({ collectionId: "root", name: "x" }),
        // The no-project refusal comes before the `update`-wrapper check.
        () => result.current.updateCollection({ collectionId: "root", update: { name: "x" } } as never),
        () => result.current.deleteCollection({ collection: ROOT }),
        () => result.current.addToCollection({ entity: { id: "entity-1" } as never }),
        () => result.current.removeFromCollection({ entityId: "entity-1" }),
      ]) {
        const caught = await run().catch((e: unknown) => e);
        expect(caught).toMatchObject({ name: "SublayError", message: "No projectId available." });
        expect((caught as { code?: string }).code).toBeUndefined();
      }
    });
  });

  describe("results and failures", () => {
    async function loaded() {
      const rendered = renderHookWithStore(() => useCollections());
      rendered.store.dispatch(setUser(makeAuthUser()));
      await waitFor(() => expect(rendered.result.current.currentCollection?.id).toBe("root"));
      await waitFor(() => expect(rendered.result.current.subCollections).toHaveLength(1));
      return rendered;
    }

    it("createCollection and updateCollection resolve with the collection; deleteCollection with the deleted ids", async () => {
      const child = { ...ROOT, id: "new", parentCollectionId: "root", isRoot: false, name: "My List" };
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "POST" && url.endsWith("/collections/root/sub-collections")) {
          return jsonResponse(child, 201);
        }
        if (method === "PATCH" && url.endsWith("/collections/new")) {
          return jsonResponse({ ...child, name: "Renamed" });
        }
        if (method === "DELETE" && url.endsWith("/collections/new")) {
          return jsonResponse({ deletedCollectionIds: ["new"] });
        }
        return defaultCollectionsResponder(...args);
      });
      const { result } = await loaded();

      let created: unknown;
      await act(async () => {
        created = await result.current.createCollection({ name: "My List" });
      });
      expect(created).toEqual(child);

      let updated: unknown;
      await act(async () => {
        updated = await result.current.updateCollection({ collectionId: "new", name: "Renamed" });
      });
      expect(updated).toMatchObject({ id: "new", name: "Renamed" });

      let deleted: unknown;
      await act(async () => {
        deleted = await result.current.deleteCollection({ collection: { ...child, name: "Renamed" } });
      });
      expect(deleted).toEqual({ deletedCollectionIds: ["new"] });
    });

    it("a failed createCollection rejects with the server's error and logs nothing", async () => {
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "POST" && url.endsWith("/collections/root/sub-collections")) {
          return jsonResponse({ error: "Name taken.", code: "collection/name-taken" }, 409);
        }
        return defaultCollectionsResponder(...args);
      });
      const { result } = await loaded();
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      let caught: unknown;
      await act(async () => {
        caught = await result.current.createCollection({ name: "My List" }).catch((e: unknown) => e);
      });
      expect(caught).toMatchObject({ name: "SublayError", status: 409, code: "collection/name-taken" });
      expect(result.current.currentCollection?.id).toBe("root");
      expect(result.current.error).toBeNull();
      expect(errorSpy).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it("a failed addToCollection rejects and takes the entity out again, logging nothing", async () => {
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "POST" && url.endsWith("/collections/root/entities")) {
          return jsonResponse({ error: "Internal error" }, 500);
        }
        return defaultCollectionsResponder(...args);
      });
      const { result, store } = await loaded();
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      let caught: unknown;
      await act(async () => {
        caught = await result.current
          .addToCollection({ entity: { id: "entity-1" } as never })
          .catch((e: unknown) => e);
      });
      expect(caught).toMatchObject({ name: "SublayError", status: 500 });
      expect(store.getState().sublay.collections.entitiesByCollectionId.root ?? []).toEqual([]);
      expect(errorSpy).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it("a failed root load sets error without rejecting, and a later load clears it", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      let failRoot = true;
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "GET" && url.endsWith("/collections/root") && failRoot) {
          return jsonResponse({ error: "Internal error" }, 500);
        }
        return defaultCollectionsResponder(...args);
      });
      const { result, store } = renderHookWithStore(() => useCollections());
      store.dispatch(setUser(makeAuthUser()));

      await waitFor(() => expect(result.current.error?.message).toBe("Internal error"));
      expect(result.current.error?.status).toBe(500);
      expect(result.current.currentCollection).toBeNull();
      expect(result.current.loading).toBe(false);

      failRoot = false;
      // A load called directly never rejects either.
      const { result: direct } = renderHookWithStore(() => useCollectionsActions(), { store });
      await act(async () => {
        await expect(direct.current.fetchRootCollection()).resolves.toBeUndefined();
      });
      await waitFor(() => expect(result.current.currentCollection?.id).toBe("root"));
      expect(result.current.error).toBeNull();
      errorSpy.mockRestore();
    });

    it("a failed sub-collections load keeps what was loaded and sets error", async () => {
      const { result, store } = await loaded();
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "GET" && url.match(/\/collections\/root\/sub-collections/)) {
          return jsonResponse({ error: "Internal error" }, 500);
        }
        return defaultCollectionsResponder(...args);
      });
      const { result: direct } = renderHookWithStore(() => useCollectionsActions(), { store });

      await act(async () => {
        await expect(
          direct.current.fetchSubCollections({ collectionId: "root" }),
        ).resolves.toBeUndefined();
      });
      expect(result.current.error?.message).toBe("Internal error");
      expect(result.current.subCollections.map((c) => c.id)).toEqual(["child"]);
      errorSpy.mockRestore();
    });
  });

  describe("CRUD success paths (delegated to useCollectionsActions, scoped to currentCollection)", () => {
    it("createCollection creates under the current collection and navigates into it", async () => {
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "POST" && url.endsWith("/collections/root/sub-collections")) {
          return jsonResponse({ ...ROOT, id: "child", parentCollectionId: "root", isRoot: false }, 201);
        }
        return defaultCollectionsResponder(...args);
      });

      const { result, store } = renderHookWithStore(() => useCollections());
      store.dispatch(setUser(makeAuthUser()));
      await waitFor(() => expect(result.current.currentCollection?.id).toBe("root"));

      await act(async () => {
        await result.current.createCollection({ name: "My List" });
      });

      expect(result.current.currentCollection?.id).toBe("child");
    });

    it("addToCollection adds the entity under the current collection", async () => {
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "POST" && url.endsWith("/collections/root/entities")) {
          return jsonResponse({ id: "root", entityCount: 1 });
        }
        return defaultCollectionsResponder(...args);
      });

      const { result, store } = renderHookWithStore(() => useCollections());
      store.dispatch(setUser(makeAuthUser()));
      await waitFor(() => expect(result.current.currentCollection?.id).toBe("root"));

      await act(async () => {
        await result.current.addToCollection({ entity: { id: "entity-1" } as never });
      });

      const postCall = fetchHandle.calls().find((c) => c.method === "POST");
      expect(postCall?.url).toContain("/test-project/collections/root/entities");
    });

    it("deleteCollection returns the deleted ids and removes them from loaded entity lists", async () => {
      fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
        const { url, method } = requestUrlAndMethod(args);
        if (method === "DELETE" && url.endsWith("/collections/child")) {
          return jsonResponse({ deletedCollectionIds: ["child", "grandchild"] });
        }
        return defaultCollectionsResponder(...args);
      });

      const { result, store } = renderHookWithStore(() => useCollections());
      store.dispatch(setUser(makeAuthUser()));
      await waitFor(() => expect(result.current.subCollections).toHaveLength(1));
      act(() => {
        store.dispatch(
          setEntityListEntities({
            listId: "feed",
            entities: [
              {
                id: "entity-1",
                saved: {
                  isSaved: true,
                  collections: [
                    { id: "child", name: "Child" },
                    { id: "grandchild", name: "Grandchild" },
                  ],
                },
              } as Entity,
            ],
          }),
        );
      });

      let returned: unknown;
      await act(async () => {
        returned = await result.current.deleteCollection({
          collection: result.current.subCollections[0],
        });
      });

      expect(returned).toEqual({ deletedCollectionIds: ["child", "grandchild"] });
      expect(result.current.subCollections).toHaveLength(0);
      expect(store.getState().sublay.entityLists.lists.feed.entities[0].saved).toEqual({
        isSaved: false,
        collections: [],
      });
    });
  });
});

describe("useCollections updateCollection input shape", () => {
  it("throws on an `update` wrapper, before any request", async () => {
    const { result } = renderHookWithStore(() => useCollections());

    await expect(
      result.current.updateCollection({ collectionId: "root", update: { name: "X" } } as any),
    ).rejects.toThrow(
      "[Sublay] useCollections().updateCollection: pass the changes next to collectionId, not inside an `update` object.",
    );
  });
});
