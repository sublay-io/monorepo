import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeEntity } from "../../test-utils";
import useRestoreEntity from "./useRestoreEntity";

afterEach(() => {
  resetAxiosMocks();
});

describe("useRestoreEntity", () => {
  it("restores a soft-deleted entity", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRestoreEntity());

    const restored = makeEntity({ deletedAt: null });
    axiosPrivate.mockResponse("post", restored);

    let returned: typeof restored | undefined;
    await act(async () => {
      returned = await result.current({ entityId: "entity-1" });
    });

    expect(returned).toEqual(restored);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/entities/entity-1/restore");
    expect(call.body).toEqual({});
  });

  it("sends include in the body when given", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRestoreEntity());

    axiosPrivate.mockResponse("post", makeEntity());

    await act(async () => {
      await result.current({ entityId: "entity-1", include: "files" });
    });

    const [call] = axiosPrivate.calls("post");
    expect(call.body).toEqual({ include: "files" });
  });

  it("rejects with the server's 404 for an entity that can't be restored", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRestoreEntity());

    axiosPrivate.mockError("post", 404, { error: "Entity not found.", code: "entity/not-found" });

    await expect(
      result.current({ entityId: "entity-1" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRestoreEntity());

    axiosPrivate.mockError("post", 500, { message: "Internal error" });

    await expect(
      result.current({ entityId: "entity-1" }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("throws before making a request when no entity ID is passed", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRestoreEntity());

    await expect(result.current({ entityId: "" })).rejects.toThrow(
      "No entityId provided.",
    );
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRestoreEntity(), {
      projectId: "",
    });

    await expect(result.current({ entityId: "entity-1" })).rejects.toThrow(
      "No projectId available.",
    );
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });
});
