import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, cleanup, waitFor } from "@testing-library/react";

import {
  renderHookWithStore,
  stubFetchMock,
  unstubFetchMock,
  jsonResponse,
  makeAuthUser,
  type FetchMockHandle,
} from "../../test-utils";
import { setUser } from "../../store/slices/authSlice";
import useFetchCollectionEntitiesWrapper from "./useFetchCollectionEntitiesWrapper";
import type { Entity } from "../../interfaces/models/Entity";

let fetchHandle: FetchMockHandle;

const makeEntity = (id: string): Entity => ({ id } as Entity);

function paginated(data: Entity[], hasMore: boolean) {
  return jsonResponse({
    data,
    pagination: { page: 1, pageSize: 20, totalPages: hasMore ? 2 : 1, totalItems: data.length, hasMore },
  });
}

beforeEach(() => {
  fetchHandle = stubFetchMock(async () => jsonResponse({}, 404));
});

afterEach(() => {
  cleanup();
  unstubFetchMock();
});

describe("useFetchCollectionEntitiesWrapper", () => {
  it("fetches page 1 for the given collectionId on mount", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e1"), makeEntity("e2")], true));

    const { result } = renderHookWithStore(() =>
      useFetchCollectionEntitiesWrapper({ collectionId: "col-1" }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entities.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(result.current.hasMore).toBe(true);

    const call = fetchHandle.calls()[0];
    const url = new URL(call.url);
    expect(url.pathname).toContain("/test-project/collections/col-1/entities");
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("sortBy")).toBe("addedAt");
    expect(url.searchParams.get("sortDir")).toBe("desc");
  });

  it("falls back to the current collection from useCollections when collectionId is omitted", async () => {
    fetchHandle.fetchMock.mockImplementation(async (...args: unknown[]) => {
      const req = args[0] as Request | string;
      const url = typeof req === "string" ? req : req.url;
      if (url.includes("/collections/root/entities")) {
        return paginated([makeEntity("e1")], false);
      }
      if (url.endsWith("/collections/root")) {
        return jsonResponse({
          id: "root",
          projectId: "test-project",
          userId: "user-1",
          parentCollectionId: null,
          name: "Root",
          entityCount: 0,
          createdAt: "2024-01-01T00:00:00.000Z",
          updatedAt: "2024-01-01T00:00:00.000Z",
        });
      }
      if (url.includes("/sub-collections")) {
        return jsonResponse({ data: [] });
      }
      return jsonResponse({}, 404);
    });

    const { result, store } = renderHookWithStore(() => useFetchCollectionEntitiesWrapper({}));
    store.dispatch(setUser(makeAuthUser()));

    await waitFor(() => expect(result.current.entities.map((e) => e.id)).toEqual(["e1"]));
  });

  it("loadMore appends the next page and stops once hasMore is false", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e1")], true));
    const { result } = renderHookWithStore(() =>
      useFetchCollectionEntitiesWrapper({ collectionId: "col-1", limit: 1 }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e2")], false));
    await act(async () => { await result.current.loadMore(); });
    await waitFor(() => expect(result.current.entities.map((e) => e.id)).toEqual(["e1", "e2"]));
    expect(result.current.hasMore).toBe(false);

    const pageCall = fetchHandle.calls().find((c) => new URL(c.url).searchParams.get("page") === "2");
    expect(pageCall).toBeTruthy();

    // A further loadMore is a no-op since hasMore is now false.
    await act(async () => { await result.current.loadMore(); });
    expect(fetchHandle.calls()).toHaveLength(2);
  });

  it("setSortBy/setSortDir reset to page 1 and refetch", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e1")], false));
    const { result } = renderHookWithStore(() =>
      useFetchCollectionEntitiesWrapper({ collectionId: "col-1" }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("top-1")], false));
    act(() => result.current.setSortBy("top"));
    await waitFor(() => expect(result.current.entities.map((e) => e.id)).toEqual(["top-1"]));

    const calls = fetchHandle.calls();
    const call = calls[calls.length - 1];
    expect(new URL(call!.url).searchParams.get("sortBy")).toBe("top");
  });

  it("sends sortByReaction (default upvote) only while sortBy is top", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e1")], false));
    const { result } = renderHookWithStore(() =>
      useFetchCollectionEntitiesWrapper({ collectionId: "col-1" }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.sortByReaction).toBe("upvote");
    expect(new URL(fetchHandle.calls()[0].url).searchParams.has("sortByReaction")).toBe(false);

    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("top-1")], false));
    act(() => result.current.setSortBy("top"));
    await waitFor(() => expect(result.current.entities.map((e) => e.id)).toEqual(["top-1"]));
    let calls = fetchHandle.calls();
    expect(new URL(calls[calls.length - 1]!.url).searchParams.get("sortByReaction")).toBe("upvote");

    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("love-1")], false));
    act(() => result.current.setSortByReaction("love"));
    await waitFor(() => expect(result.current.entities.map((e) => e.id)).toEqual(["love-1"]));
    calls = fetchHandle.calls();
    expect(new URL(calls[calls.length - 1]!.url).searchParams.get("sortByReaction")).toBe("love");
  });

  it("sends sortType only with a metadata sort, and no sortDir with controversial", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e1")], false));
    const { result } = renderHookWithStore(() =>
      useFetchCollectionEntitiesWrapper({ collectionId: "col-1", defaultSortType: "numeric" }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.sortType).toBe("numeric");
    expect(new URL(fetchHandle.calls()[0].url).searchParams.has("sortType")).toBe(false);

    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("price-1")], false));
    act(() => result.current.setSortBy("metadata.price"));
    await waitFor(() => expect(result.current.entities.map((e) => e.id)).toEqual(["price-1"]));
    let calls = fetchHandle.calls();
    let params = new URL(calls[calls.length - 1]!.url).searchParams;
    expect(params.get("sortBy")).toBe("metadata.price");
    expect(params.get("sortType")).toBe("numeric");
    expect(params.get("sortDir")).toBe("desc");

    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("c-1")], false));
    act(() => result.current.setSortBy("controversial"));
    await waitFor(() => expect(result.current.entities.map((e) => e.id)).toEqual(["c-1"]));
    calls = fetchHandle.calls();
    params = new URL(calls[calls.length - 1]!.url).searchParams;
    expect(params.get("sortBy")).toBe("controversial");
    expect(params.has("sortDir")).toBe(false);
    expect(params.has("sortType")).toBe(false);

    // Settings the current sort doesn't send don't reload the list.
    const before = fetchHandle.calls().length;
    act(() => {
      result.current.setSortDir("asc");
      result.current.setSortType("text");
      result.current.setSortByReaction("love");
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchHandle.calls().length).toBe(before);
    expect(result.current.entities.map((e) => e.id)).toEqual(["c-1"]);
  });

  it("surfaces a failed fetch by leaving entities empty and loading false", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    const { result } = renderHookWithStore(() =>
      useFetchCollectionEntitiesWrapper({ collectionId: "col-1" }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entities).toEqual([]);
    expect(result.current.error).toBeInstanceOf(Error);
  });

  it("refetch re-runs the page-1 query", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e1")], false));
    const { result } = renderHookWithStore(() =>
      useFetchCollectionEntitiesWrapper({ collectionId: "col-1" }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchHandle.fetchMock.mockResolvedValueOnce(paginated([makeEntity("e1-refreshed")], false));
    await act(async () => {
      result.current.refetch();
    });

    await waitFor(() =>
      expect(result.current.entities.map((e) => e.id)).toEqual(["e1-refreshed"]),
    );
  });
});
