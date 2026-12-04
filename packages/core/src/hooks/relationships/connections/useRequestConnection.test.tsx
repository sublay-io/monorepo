import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeUser } from "../../../test-utils";
import useRequestConnection from "./useRequestConnection";

afterEach(() => {
  resetAxiosMocks();
});

describe("useRequestConnection", () => {
  it("sends a connection request with an optional message", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRequestConnection());

    const response = {
      id: "connection-1",
      user: makeUser({ id: "user-2" }),
      type: "sent",
      message: "Let's connect",
      status: "pending",
      createdAt: "2024-01-01T00:00:00.000Z",
      respondedAt: null,
    };
    axiosPrivate.mockResponse("post", response);

    let returned;
    await act(async () => {
      returned = await result.current({ userId: "user-2", message: "Let's connect" });
    });

    expect(returned).toEqual(response);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/users/user-2/connection");
    expect(call.body).toEqual({ message: "Let's connect" });
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRequestConnection());

    axiosPrivate.mockError("post", 500, { message: "Internal error" });

    await expect(
      result.current({ userId: "user-2" }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("throws before making a request when no user ID is passed", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRequestConnection());

    await expect(result.current({ userId: "" })).rejects.toThrow(
      "No user ID was provided",
    );
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRequestConnection(), {
      projectId: "",
    });

    await expect(result.current({ userId: "user-2" })).rejects.toThrow(
      "No project specified",
    );
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });
});

describe("useRequestConnection `null` fields", () => {
  it("leaves a `null` message out, and sends a blank one as given", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRequestConnection());
    axiosPrivate.mockResponse("post", { id: "connection-1" });
    axiosPrivate.mockResponse("post", { id: "connection-1" });

    await act(async () => {
      await result.current({ userId: "user-2", message: null } as any);
    });
    await act(async () => {
      await result.current({ userId: "user-2", message: "" });
    });

    const [none, blank] = axiosPrivate.calls("post");
    expect(none.body).not.toHaveProperty("message");
    expect(blank.body).toEqual({ message: "" });
  });
});
