import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks } from "../../test-utils";
import useBanMember from "./useBanMember";

afterEach(() => {
  resetAxiosMocks();
});

describe("useBanMember", () => {
  it("bans a member from the space", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useBanMember());

    const response = {
      id: "membership-1",
      spaceId: "space-1",
      userId: "user-2",
      role: "member" as const,
      status: "banned" as const,
      joinedAt: "2024-01-01T00:00:00.000Z",
      createdAt: "2024-01-01T00:00:00.000Z",
    };
    axiosPrivate.mockResponse("post", response);

    let returned;
    await act(async () => {
      returned = await result.current({
        spaceId: "space-1",
        userId: "user-2",
        banReason: "spam",
      });
    });

    expect(returned).toEqual(response);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/spaces/space-1/members/user-2/ban");
    expect(call.body).toEqual({ banReason: "spam" });
    expect(call.body).not.toHaveProperty("reason");
  });

  it("sends banReason: null as given (no reason)", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useBanMember());
    axiosPrivate.mockResponse("post", { id: "membership-1", status: "banned" });

    await act(async () => {
      await result.current({ spaceId: "space-1", userId: "user-2", banReason: null });
    });

    const [call] = axiosPrivate.calls("post");
    expect(call.body).toEqual({ banReason: null });
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useBanMember());

    axiosPrivate.mockError("post", 403, { message: "Forbidden" });

    await expect(
      result.current({ spaceId: "space-1", userId: "user-2" }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("throws before making a request when required fields are missing", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useBanMember());

    await expect(
      result.current({ spaceId: "space-1", userId: "" }),
    ).rejects.toThrow("spaceId and userId are required");
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });
});
