import { describe, it, expect, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeEntity,
  makeAuthUser,
} from "../../test-utils";
import useFetchDeletedEntitiesWrapper from "./useFetchDeletedEntitiesWrapper";
import type { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import type { Entity } from "../../interfaces/models/Entity";

afterEach(() => {
  resetAxiosMocks();
});

function makePage(entities: Entity[], hasMore: boolean): PaginatedResponse<Entity> {
  return {
    data: entities,
    pagination: {
      page: 1,
      pageSize: 10,
      totalPages: hasMore ? 2 : 1,
      totalItems: entities.length,
      hasMore,
    },
  };
}

const deletedAt = "2026-01-01T00:00:00.000Z";

describe("useFetchDeletedEntitiesWrapper", () => {
  it("fetches the first page on mount and loads more on demand", async () => {
    const first = makeEntity({ id: "entity-1", deletedAt });
    const second = makeEntity({ id: "entity-2", deletedAt });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchDeletedEntitiesWrapper({ limit: 1, include: ["user", "space"] }),
      {
        user: makeAuthUser(),
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", makePage([first], true)),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entities).toEqual([first]);
    expect(result.current.hasMore).toBe(true);

    axiosPrivate.mockResponse("get", makePage([second], false));

    act(() => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.hasMore).toBe(false));
    expect(result.current.entities).toEqual([first, second]);

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe("/test-project/entities/deleted");
    expect(calls[0].config?.params).toEqual({ page: 1, limit: 1, include: "user,space" });
    expect(calls[1].config?.params).toEqual({ page: 2, limit: 1, include: "user,space" });
  });

  it("stays idle while nobody is signed in", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useFetchDeletedEntitiesWrapper(),
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(axiosPrivate.calls("get")).toHaveLength(0);
    expect(result.current.entities).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it("restoreEntity restores and takes the entity out of the list", async () => {
    const first = makeEntity({ id: "entity-1", deletedAt });
    const second = makeEntity({ id: "entity-2", deletedAt });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchDeletedEntitiesWrapper(),
      {
        user: makeAuthUser(),
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", makePage([first, second], false)),
      },
    );

    await waitFor(() => expect(result.current.entities).toHaveLength(2));

    const restored = makeEntity({ id: "entity-1", deletedAt: null });
    axiosPrivate.mockResponse("post", restored);

    let returned: Entity | undefined;
    await act(async () => {
      returned = await result.current.restoreEntity({ entityId: "entity-1" });
    });

    expect(returned).toEqual(restored);
    expect(result.current.entities).toEqual([second]);
    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/entities/entity-1/restore");
  });

  it("restoring with more pages left reloads, so loadMore skips no entity", async () => {
    const e1 = makeEntity({ id: "entity-1", deletedAt });
    const e2 = makeEntity({ id: "entity-2", deletedAt });
    const e3 = makeEntity({ id: "entity-3", deletedAt });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchDeletedEntitiesWrapper({ limit: 2 }),
      {
        user: makeAuthUser(),
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", makePage([e1, e2], true)),
      },
    );

    await waitFor(() => expect(result.current.entities).toHaveLength(2));
    expect(result.current.hasMore).toBe(true);

    // Server after the restore: e2, e3 remain (page 1 now holds both).
    axiosPrivate.mockResponse("post", makeEntity({ id: "entity-1", deletedAt: null }));
    axiosPrivate.mockResponse("get", makePage([e2, e3], false));

    await act(async () => {
      await result.current.restoreEntity({ entityId: "entity-1" });
    });

    await waitFor(() => expect(result.current.entities).toEqual([e2, e3]));
    expect(result.current.hasMore).toBe(false);

    act(() => {
      result.current.loadMore();
    });

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(calls[1].config?.params).toMatchObject({ page: 1 });
    expect(result.current.entities.map((e) => e.id)).toEqual(["entity-2", "entity-3"]);
  });

  it("a failed restore rejects and leaves the list as it was", async () => {
    const first = makeEntity({ id: "entity-1", deletedAt });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchDeletedEntitiesWrapper(),
      {
        user: makeAuthUser(),
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", makePage([first], false)),
      },
    );

    await waitFor(() => expect(result.current.entities).toHaveLength(1));

    axiosPrivate.mockError("post", 404, { code: "entity/not-found" });

    await act(async () => {
      await expect(
        result.current.restoreEntity({ entityId: "entity-1" }),
      ).rejects.toMatchObject({ status: 404 });
    });

    expect(result.current.entities).toEqual([first]);
  });

  it("surfaces a failed first page as error", async () => {
    const { result } = renderHookWithAxios(
      () => useFetchDeletedEntitiesWrapper(),
      {
        user: makeAuthUser(),
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockError("get", 500, { message: "boom" }),
      },
    );

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.entities).toEqual([]);
    expect(result.current.hasMore).toBe(true);
  });
});
