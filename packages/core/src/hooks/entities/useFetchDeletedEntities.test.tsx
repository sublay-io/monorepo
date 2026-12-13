import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeEntity } from "../../test-utils";
import useFetchDeletedEntities from "./useFetchDeletedEntities";
import type { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import type { Entity } from "../../interfaces/models/Entity";

afterEach(() => {
  resetAxiosMocks();
});

function makePage(entities: Entity[]): PaginatedResponse<Entity> {
  return {
    data: entities,
    pagination: { page: 1, pageSize: 10, totalPages: 1, totalItems: entities.length, hasMore: false },
  };
}

describe("useFetchDeletedEntities", () => {
  it("fetches deleted entities with no params", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchDeletedEntities());

    const page = makePage([makeEntity({ deletedAt: "2026-01-01T00:00:00.000Z" })]);
    axiosPrivate.mockResponse("get", page);

    let returned: PaginatedResponse<Entity> | undefined;
    await act(async () => {
      returned = await result.current();
    });

    expect(returned).toEqual(page);

    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/entities/deleted");
    expect(call.config?.params).toEqual({});
  });

  it("passes pagination and include through as params", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchDeletedEntities());

    axiosPrivate.mockResponse("get", makePage([]));

    await act(async () => {
      await result.current({ page: 2, limit: 5, include: ["user", "space"] });
    });

    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params).toEqual({ page: 2, limit: 5, include: "user,space" });
  });

  it("leaves null params out of the request", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchDeletedEntities());

    axiosPrivate.mockResponse("get", makePage([]));

    await act(async () => {
      await result.current({ page: null, limit: null, include: null });
    });

    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params).toEqual({});
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchDeletedEntities());

    axiosPrivate.mockError("get", 500, { message: "Internal error" });

    await expect(result.current()).rejects.toMatchObject({ status: 500 });
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchDeletedEntities(), {
      projectId: "",
    });

    await expect(result.current()).rejects.toThrow("No projectId available.");
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });
});
