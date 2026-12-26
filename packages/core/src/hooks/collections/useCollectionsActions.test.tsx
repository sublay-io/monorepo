import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, cleanup } from "@testing-library/react";

import {
  renderHookWithStore,
  stubFetchMock,
  unstubFetchMock,
  jsonResponse,
  type FetchMockHandle,
} from "../../test-utils";
import { useCollectionsActions } from "./useCollectionsActions";
import {
  selectCurrentCollection,
  selectCollectionsLoading,
  selectCollectionEntities,
  setCollectionEntities,
} from "../../store/slices/collectionsSlice";
import { setEntityListEntities } from "../../store/slices/entityListsSlice";
import type { Collection } from "../../interfaces/models/Collection";
import type { Entity } from "../../interfaces/models/Entity";

let fetchHandle: FetchMockHandle;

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

const makeEntity = (overrides: Partial<Entity> = {}): Entity =>
  ({ id: "entity-1", ...overrides } as Entity);

beforeEach(() => {
  fetchHandle = stubFetchMock(async () => jsonResponse({}, 404));
});

afterEach(() => {
  cleanup();
  unstubFetchMock();
});

describe("useCollectionsActions", () => {
  it("openCollection/goBack/goToRoot dispatch the matching slice actions", async () => {
    const { result, store } = renderHookWithStore(() => useCollectionsActions());

    act(() => result.current.openCollection(ROOT));
    expect(selectCurrentCollection(store.getState())).toEqual(ROOT);

    act(() =>
      result.current.openCollection({ ...ROOT, id: "child", parentCollectionId: "root", isRoot: false }),
    );
    act(() => result.current.goBack());
    expect(selectCurrentCollection(store.getState())?.id).toBe("root");

    act(() =>
      result.current.openCollection({ ...ROOT, id: "child", parentCollectionId: "root", isRoot: false }),
    );
    act(() => result.current.goToRoot());
    expect(selectCurrentCollection(store.getState())?.id).toBe("root");
  });

  it("fetchRootCollection sets the current collection and toggles loading", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse(ROOT));
    const { result, store } = renderHookWithStore(() => useCollectionsActions());

    await act(async () => {
      await result.current.fetchRootCollection();
    });

    expect(selectCurrentCollection(store.getState())).toEqual(ROOT);
    expect(selectCollectionsLoading(store.getState())).toBe(false);
  });

  it("fetchRootCollection leaves state untouched and stops loading on failure", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    const { result, store } = renderHookWithStore(() => useCollectionsActions());

    await act(async () => {
      await result.current.fetchRootCollection();
    });

    expect(selectCurrentCollection(store.getState())).toBeNull();
    expect(selectCollectionsLoading(store.getState())).toBe(false);
  });

  it("fetchSubCollections maps the result under the parent collection", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(
      jsonResponse({ data: [{ ...ROOT, id: "child", parentCollectionId: "root", isRoot: false }] }),
    );
    const { result, store } = renderHookWithStore(() => useCollectionsActions());

    await act(async () => {
      await result.current.fetchSubCollections({ collectionId: "root" });
    });

    expect(store.getState().sublay.collections.subcollectionsMap.root).toEqual(["child"]);
  });

  it("createCollection adds and navigates into the new collection", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...ROOT, id: "child", parentCollectionId: "root", isRoot: false }, 201),
    );
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    act(() => result.current.openCollection(ROOT));

    await act(async () => {
      await result.current.createCollection({
        parentCollectionId: "root",
        name: "My List",
      });
    });

    expect(selectCurrentCollection(store.getState())?.id).toBe("child");
  });

  it("updateCollection checks for a project before the `update` wrapper (no code)", async () => {
    const { result } = renderHookWithStore(() => useCollectionsActions(), { projectId: "" });

    const caught = await result.current
      .updateCollection({ collectionId: "root", update: { name: "x" } } as never)
      .catch((e: unknown) => e);

    expect(caught).toMatchObject({ name: "SublayError", message: "No projectId available." });
    expect((caught as { code?: string }).code).toBeUndefined();
    expect(fetchHandle.calls()).toHaveLength(0);
  });

  it("createCollection rejects without a code, before sending, when there is no project", async () => {
    const { result } = renderHookWithStore(() => useCollectionsActions(), { projectId: "" });

    const caught = await result.current
      .createCollection({ parentCollectionId: "root", name: "My List" })
      .catch((e: unknown) => e);

    expect(caught).toMatchObject({ name: "SublayError", message: "No projectId available." });
    expect((caught as { code?: string }).code).toBeUndefined();
    expect(fetchHandle.calls()).toHaveLength(0);
  });

  it("missing arguments reject with sdk/invalid-input before sending", async () => {
    const { result } = renderHookWithStore(() => useCollectionsActions());

    for (const run of [
      () => result.current.createCollection({ parentCollectionId: "", name: "My List" }),
      () => result.current.createCollection({ parentCollectionId: "root", name: "" }),
      () => result.current.updateCollection({ collectionId: "", name: "x" }),
      () => result.current.deleteCollection({ collection: undefined as never }),
      () => result.current.addToCollection({ collectionId: "", entity: makeEntity() }),
      () => result.current.addToCollection({ collectionId: "root", entity: {} as Entity }),
      () => result.current.removeFromCollection({ collectionId: "", entityId: "entity-1" }),
      () => result.current.removeFromCollection({ collectionId: "root", entityId: "" }),
    ]) {
      await expect(run()).rejects.toMatchObject({
        name: "SublayError",
        code: "sdk/invalid-input",
      });
    }
    expect(fetchHandle.calls()).toHaveLength(0);
  });

  it("fetchRootCollection sets error on failure and a later success clears it", async () => {
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ error: "boom" }, 500));
    await act(async () => {
      await result.current.fetchRootCollection();
    });
    expect(store.getState().sublay.collections.error).toMatchObject({ message: "boom", status: 500 });

    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse(ROOT));
    await act(async () => {
      await result.current.fetchRootCollection();
    });
    expect(store.getState().sublay.collections.error).toBeNull();
    expect(selectCurrentCollection(store.getState())?.id).toBe("root");
  });

  it("updateCollection patches the collection in the store", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ ...ROOT, name: "Renamed" }));
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    act(() => result.current.openCollection(ROOT));

    await act(async () => {
      await result.current.updateCollection({
        collectionId: "root",
        name: "Renamed",
      });
    });

    expect(selectCurrentCollection(store.getState())?.name).toBe("Renamed");
  });

  it("deleteCollection removes the collection from the store", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse(undefined));
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    act(() => result.current.openCollection(ROOT));

    await act(async () => {
      await result.current.deleteCollection({ collection: ROOT });
    });

    expect(selectCurrentCollection(store.getState())).toBeNull();
  });

  it("addToCollection optimistically prepends, then keeps the entity on success", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(
      jsonResponse({ id: "root", entityCount: 1 }),
    );
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    const entity = makeEntity();

    await act(async () => {
      await result.current.addToCollection({
        collectionId: "root",
        entity,
      });
    });

    expect(selectCollectionEntities("root")(store.getState())).toEqual([entity]);
  });

  it("addToCollection reverts the optimistic prepend on failure", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    const entity = makeEntity();

    await act(async () => {
      await expect(
        result.current.addToCollection({
          collectionId: "root",
          entity,
        }),
      ).rejects.toBeTruthy();
    });

    expect(selectCollectionEntities("root")(store.getState())).toEqual([]);
  });

  it("a repeat save of an entity already listed adds no second copy", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(
      jsonResponse({ id: "root", name: "Root", entityCount: 1 }),
    );
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    const entity = makeEntity();
    act(() =>
      store.dispatch(setCollectionEntities({ collectionId: "root", entities: [entity] })),
    );

    await act(async () => {
      await result.current.addToCollection({
        collectionId: "root",
        entity,
      });
    });

    expect(selectCollectionEntities("root")(store.getState())).toEqual([entity]);
  });

  it("a failed repeat save keeps the entity that is really saved", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    const entity = makeEntity();
    act(() =>
      store.dispatch(setCollectionEntities({ collectionId: "root", entities: [entity] })),
    );

    await act(async () => {
      await expect(
        result.current.addToCollection({
          collectionId: "root",
          entity,
        }),
      ).rejects.toBeTruthy();
    });

    expect(selectCollectionEntities("root")(store.getState())).toEqual([entity]);
  });

  it("removeFromCollection optimistically removes, then keeps it removed on success", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(
      jsonResponse({ id: "root", entityCount: 0 }),
    );
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    const entity = makeEntity();
    act(() =>
      store.dispatch(setCollectionEntities({ collectionId: "root", entities: [entity] })),
    );

    await act(async () => {
      await result.current.removeFromCollection({
        collectionId: "root",
        entityId: entity.id,
      });
    });

    expect(selectCollectionEntities("root")(store.getState())).toEqual([]);
  });

  it("removeFromCollection restores the entity at its original index on failure", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    const entityA = makeEntity({ id: "a" });
    const entityB = makeEntity({ id: "b" });
    act(() =>
      store.dispatch(
        setCollectionEntities({ collectionId: "root", entities: [entityA, entityB] }),
      ),
    );

    await act(async () => {
      await expect(
        result.current.removeFromCollection({
          collectionId: "root",
          entityId: "a",
        }),
      ).rejects.toBeTruthy();
    });

    expect(
      selectCollectionEntities("root")(store.getState()).map((e) => e.id),
    ).toEqual(["a", "b"]);
  });

  describe("loaded entity lists", () => {
    const LATER: Collection = { ...ROOT, id: "later", parentCollectionId: "root", isRoot: false, name: "Later" };
    const savedIn = (...collections: Array<{ id: string; name: string }>) =>
      makeEntity({
        title: "Kept",
        saved: { isSaved: collections.length > 0, collections },
      });
    const seedLists = (store: ReturnType<typeof renderHookWithStore>["store"], entity: Entity) =>
      act(() => {
        store.dispatch(setEntityListEntities({ listId: "withSaved", entities: [entity] }));
        store.dispatch(
          setEntityListEntities({ listId: "noSaved", entities: [makeEntity({ title: "Kept" })] }),
        );
      });
    const lists = (store: ReturnType<typeof renderHookWithStore>["store"]) =>
      store.getState().sublay.entityLists.lists;

    it("updateCollection renames the collection in copies that list it in `saved`", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ ...LATER, name: "Someday" }));
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      act(() => result.current.openCollection(LATER));
      seedLists(store, savedIn({ id: "root", name: "Root" }, { id: "later", name: "Later" }));

      await act(async () => {
        await result.current.updateCollection({
          collectionId: "later",
          name: "Someday",
        });
      });

      expect(lists(store).withSaved.entities[0]).toEqual(
        savedIn({ id: "root", name: "Root" }, { id: "later", name: "Someday" }),
      );
      expect(lists(store).noSaved.entities[0]).toEqual(makeEntity({ title: "Kept" }));
    });

    it("a failed rename leaves the lists as they are", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ error: "x" }, 500));
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      const entity = savedIn({ id: "later", name: "Later" });
      seedLists(store, entity);
      const before = lists(store).withSaved.entities[0];

      let caught: unknown;
      await act(async () => {
        caught = await result.current
          .updateCollection({ collectionId: "later", name: "Someday" })
          .catch((e: unknown) => e);
      });

      expect(caught).toMatchObject({ name: "SublayError", status: 500, message: "x" });
      expect(lists(store).withSaved.entities[0]).toBe(before);
    });

    it("addToCollection appends the collection, named from the response, to copies that have `saved`", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(
        jsonResponse({ id: "later", name: "Later", entityCount: 1 }),
      );
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      seedLists(store, savedIn({ id: "root", name: "Root" }));

      await act(async () => {
        await result.current.addToCollection({
          collectionId: "later",
          entity: makeEntity(),
        });
      });

      expect(lists(store).withSaved.entities[0]).toEqual(
        savedIn({ id: "root", name: "Root" }, { id: "later", name: "Later" }),
      );
      expect(lists(store).noSaved.entities[0]).toEqual(makeEntity({ title: "Kept" }));
    });

    it("addToCollection takes the name from the loaded collection when the response has none", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(
        jsonResponse({ id: "later", entityCount: 1 }),
      );
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      act(() => result.current.openCollection(LATER));
      seedLists(store, savedIn());

      await act(async () => {
        await result.current.addToCollection({
          collectionId: "later",
          entity: makeEntity(),
        });
      });

      expect(lists(store).withSaved.entities[0]).toEqual(savedIn({ id: "later", name: "Later" }));
    });

    it("addToCollection leaves the lists as they are when no name is known", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(
        jsonResponse({ id: "unknown", entityCount: 1 }),
      );
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      seedLists(store, savedIn());
      const before = store.getState().sublay.entityLists;

      await act(async () => {
        await result.current.addToCollection({
          collectionId: "unknown",
          entity: makeEntity(),
        });
      });

      expect(store.getState().sublay.entityLists).toBe(before);
    });

    it("addToCollection leaves the lists as they are on failure", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      act(() => result.current.openCollection(LATER));
      seedLists(store, savedIn());
      const before = store.getState().sublay.entityLists;

      await act(async () => {
        await expect(
          result.current.addToCollection({
            collectionId: "later",
            entity: makeEntity(),
          }),
        ).rejects.toBeTruthy();
      });

      expect(store.getState().sublay.entityLists).toBe(before);
    });

    it("removeFromCollection drops the collection and updates `isSaved`", async () => {
      fetchHandle.fetchMock.mockResolvedValue(
        jsonResponse({ id: "root", name: "Root", entityCount: 0 }),
      );
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      seedLists(store, savedIn({ id: "root", name: "Root" }, { id: "later", name: "Later" }));

      await act(async () => {
        await result.current.removeFromCollection({
          collectionId: "root",
          entityId: "entity-1",
        });
      });
      expect(lists(store).withSaved.entities[0]).toEqual(savedIn({ id: "later", name: "Later" }));

      fetchHandle.fetchMock.mockResolvedValue(
        jsonResponse({ id: "later", entityCount: 0 }),
      );
      await act(async () => {
        await result.current.removeFromCollection({
          collectionId: "later",
          entityId: "entity-1",
        });
      });
      expect(lists(store).withSaved.entities[0]).toEqual(savedIn());
      expect(lists(store).noSaved.entities[0]).toEqual(makeEntity({ title: "Kept" }));
    });

    it("deleteCollection drops every deleted collection from `saved` and returns the ids", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(
        jsonResponse({ deletedCollectionIds: ["later", "later-child"] }),
      );
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      seedLists(
        store,
        savedIn(
          { id: "root", name: "Root" },
          { id: "later", name: "Later" },
          { id: "later-child", name: "Child" },
        ),
      );
      act(() => {
        store.dispatch(
          setEntityListEntities({
            listId: "onlyDeleted",
            entities: [savedIn({ id: "later-child", name: "Child" })],
          }),
        );
      });
      const untouched = lists(store).noSaved.entities[0];

      let returned: unknown;
      await act(async () => {
        returned = await result.current.deleteCollection({
          collection: LATER,
        });
      });

      expect(returned).toEqual({ deletedCollectionIds: ["later", "later-child"] });
      expect(lists(store).withSaved.entities[0]).toEqual(savedIn({ id: "root", name: "Root" }));
      expect(lists(store).onlyDeleted.entities[0]).toEqual(savedIn());
      expect(lists(store).noSaved.entities[0]).toBe(untouched);
    });

    it("deleteCollection doesn't touch the lists when the response names no ids", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({}));
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      seedLists(store, savedIn({ id: "later", name: "Later" }));
      const before = lists(store).withSaved.entities[0];

      let returned: unknown;
      await act(async () => {
        returned = await result.current.deleteCollection({
          collection: LATER,
        });
      });

      expect(returned).toEqual({ deletedCollectionIds: [] });
      expect(lists(store).withSaved.entities[0]).toBe(before);
    });

    it("a save that finishes after its collection was deleted doesn't put it back in `saved`", async () => {
      let finishSave!: (r: Response) => void;
      fetchHandle.fetchMock.mockImplementationOnce(
        () => new Promise<Response>((resolve) => { finishSave = resolve; }),
      );
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      seedLists(store, savedIn({ id: "root", name: "Root" }));

      let savePromise!: Promise<void>;
      act(() => {
        savePromise = result.current.addToCollection({
          collectionId: "later-child",
          entity: makeEntity(),
        });
      });

      // The delete of an ancestor ("later") answers first and names the target.
      fetchHandle.fetchMock.mockResolvedValueOnce(
        jsonResponse({ deletedCollectionIds: ["later", "later-child"] }),
      );
      await act(async () => {
        await result.current.deleteCollection({ collection: LATER });
      });

      await act(async () => {
        finishSave(
          jsonResponse({ id: "later-child", name: "Child", entityCount: 1 }),
        );
        await savePromise;
      });

      expect(lists(store).withSaved.entities[0]).toEqual(savedIn({ id: "root", name: "Root" }));
      expect(store.getState().sublay.collections.entitiesByCollectionId["later-child"]).toBeUndefined();
    });

    it("a failed deleteCollection leaves the lists and collections as they are", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      act(() => result.current.openCollection(LATER));
      seedLists(store, savedIn({ id: "later", name: "Later" }));
      const beforeLists = store.getState().sublay.entityLists;
      const beforeCollections = store.getState().sublay.collections;

      let caught: unknown;
      await act(async () => {
        caught = await result.current
          .deleteCollection({ collection: LATER })
          .catch((e: unknown) => e);
      });

      expect(caught).toMatchObject({ name: "SublayError", status: 500 });
      expect(store.getState().sublay.entityLists).toBe(beforeLists);
      expect(store.getState().sublay.collections).toBe(beforeCollections);
    });

    it("removeFromCollection leaves the lists as they are on failure", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(() => useCollectionsActions());
      seedLists(store, savedIn({ id: "root", name: "Root" }));
      const before = store.getState().sublay.entityLists;

      await act(async () => {
        await expect(
          result.current.removeFromCollection({
            collectionId: "root",
            entityId: "entity-1",
          }),
        ).rejects.toBeTruthy();
      });

      expect(store.getState().sublay.entityLists).toBe(before);
    });
  });

  it("resetCollections clears the slice back to its initial state", async () => {
    const { result, store } = renderHookWithStore(() => useCollectionsActions());
    act(() => result.current.openCollection(ROOT));
    act(() => result.current.resetCollections());
    expect(selectCurrentCollection(store.getState())).toBeNull();
  });
});

describe("useCollectionsActions updateCollection input shape", () => {
  it("throws on an `update` wrapper, before any request", async () => {
    const { result } = renderHookWithStore(() => useCollectionsActions());

    await expect(
      result.current.updateCollection({ collectionId: "root", update: { name: "X" } } as any),
    ).rejects.toThrow(
      "[Sublay] useCollectionsActions().updateCollection: pass the changes next to collectionId, not inside an `update` object.",
    );
    expect(fetchHandle.calls()).toHaveLength(0);
  });

  it("sends the changes alone, with the provider's project and the id in the path", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ ...ROOT, name: "Renamed" }));
    const { result } = renderHookWithStore(() => useCollectionsActions());

    await act(async () => {
      await result.current.updateCollection({ collectionId: "root", name: "Renamed" });
    });

    const [call] = fetchHandle.calls();
    expect(call.method).toBe("PATCH");
    expect(call.url).toContain("/test-project/collections/root");
    expect(JSON.parse(call.body as string)).toEqual({ name: "Renamed" });
  });
});
