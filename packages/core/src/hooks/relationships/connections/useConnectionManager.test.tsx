import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeAuthUser,
  makeUser,
  axiosErrorWithStatus,
} from "../../../test-utils";
import { toSublayError } from "../../../errors/SublayError";
import type { ConnectionRow } from "../../../interfaces/models/Connection";
import useConnectionManager from "./useConnectionManager";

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

function makeRow(overrides: Partial<ConnectionRow> = {}): ConnectionRow {
  return {
    id: "connection-1",
    user: makeUser({ id: "user-2" }),
    type: "sent",
    message: null,
    status: "pending",
    createdAt: "2024-01-01T00:00:00.000Z",
    respondedAt: null,
    ...overrides,
  };
}

function renderWithStatus(status: unknown) {
  return renderHookWithAxios(
    () => useConnectionManager({ userId: "user-2" }),
    {
      user: makeAuthUser({ id: "user-1" }),
      beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", status),
    },
  );
}

describe("useConnectionManager", () => {
  it("loads 'none' when no connection exists and sends a connection request", async () => {
    const { result, axiosPrivate } = renderWithStatus({ isConnected: false });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.connectionStatus).toBe("none");
    expect(result.current.connection).toBeNull();

    const sent = makeRow({ message: "Hi there" });
    axiosPrivate.mockResponse("post", sent, 201);

    await act(async () => {
      await result.current.sendConnectionRequest({ message: "Hi there" });
    });

    expect(result.current.connectionStatus).toBe("pending-sent");
    expect(result.current.connectionId).toBe("connection-1");
    expect(result.current.connection).toEqual(sent);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/users/user-2/connection");
    expect(call.body).toEqual({ message: "Hi there" });
  });

  it("a repeat request (200 with the existing row) keeps that row", async () => {
    const { result, axiosPrivate } = renderWithStatus({ isConnected: false });
    await waitFor(() => expect(result.current.loading).toBe(false));

    // The two were connected meanwhile: the server answers 200 with that row.
    const accepted = makeRow({ status: "accepted", respondedAt: "2024-01-02T00:00:00.000Z" });
    axiosPrivate.mockResponse("post", accepted, 200);

    await act(async () => {
      await result.current.sendConnectionRequest();
    });

    expect(result.current.connectionStatus).toBe("accepted");
    expect(result.current.connection).toEqual(accepted);
  });

  it("a request the other user already sent shows their row and still fails", async () => {
    const { result, axiosPrivate } = renderWithStatus({ isConnected: false });
    await waitFor(() => expect(result.current.loading).toBe(false));

    const received = makeRow({ type: "received" });
    axiosPrivate.mockError("post", 409, {
      error: "This user has already sent you a connection request.",
      code: "connection/request-received",
      connection: received,
    });

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.sendConnectionRequest();
      } catch (err) {
        caught = err;
      }
    });

    expect(caught).toBeDefined();
    expect(result.current.connectionStatus).toBe("pending-received");
    expect(result.current.connection).toEqual(received);
  });

  it("reads an accepted connection as 'accepted'", async () => {
    const accepted = makeRow({ status: "accepted", respondedAt: "2024-01-02T00:00:00.000Z" });
    const { result } = renderWithStatus({ isConnected: true, connection: accepted });

    await waitFor(() => expect(result.current.connectionStatus).toBe("accepted"));
    expect(result.current.connection).toEqual(accepted);
  });

  it("reads a request the signed-in user declined as 'declined-received'", async () => {
    const { result } = renderWithStatus({
      isConnected: false,
      connection: makeRow({ type: "received", status: "declined", respondedAt: "2024-01-02T00:00:00.000Z" }),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("declined-received"));
  });

  it("accepts a request the signed-in user declined", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: false,
      connection: makeRow({ type: "received", status: "declined", respondedAt: "2024-01-02T00:00:00.000Z" }),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("declined-received"));

    axiosPrivate.mockResponse(
      "post",
      makeRow({ type: "received", status: "accepted", respondedAt: "2024-01-03T00:00:00.000Z" }),
    );

    await act(async () => {
      await result.current.acceptConnectionRequest();
    });

    expect(result.current.connectionStatus).toBe("accepted");
    expect(axiosPrivate.calls("post")[0].url).toBe("/test-project/connections/connection-1/accept");
  });

  it("sends no request while a declined request exists", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: false,
      connection: makeRow({ type: "received", status: "declined", respondedAt: "2024-01-02T00:00:00.000Z" }),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("declined-received"));

    await expect(result.current.sendConnectionRequest()).rejects.toMatchObject({
      code: "sdk/invalid-state",
    });

    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });

  it("accepts a received pending request and keeps the returned row", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: false,
      connection: makeRow({ type: "received" }),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("pending-received"));

    const accepted = makeRow({
      type: "received",
      status: "accepted",
      respondedAt: "2024-01-02T00:00:00.000Z",
    });
    axiosPrivate.mockResponse("post", accepted);

    await act(async () => {
      await result.current.acceptConnectionRequest();
    });

    expect(result.current.connectionStatus).toBe("accepted");
    expect(result.current.connection).toEqual(accepted);

    const postCall = axiosPrivate.calls("post")[0];
    expect(postCall.url).toBe("/test-project/connections/connection-1/accept");
  });

  it("declines a received pending request", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: false,
      connection: makeRow({ type: "received" }),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("pending-received"));

    axiosPrivate.mockResponse(
      "post",
      makeRow({ type: "received", status: "declined", respondedAt: "2024-01-02T00:00:00.000Z" }),
    );

    await act(async () => {
      await result.current.declineConnectionRequest();
    });

    expect(result.current.connectionStatus).toBe("declined-received");
    expect(result.current.connection?.respondedAt).toBe("2024-01-02T00:00:00.000Z");
  });

  it("withdraws a sent pending request", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: false,
      connection: makeRow(),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("pending-sent"));

    axiosPrivate.mockResponse("delete", "", 204);

    await act(async () => {
      await result.current.withdrawConnectionRequest();
    });

    expect(result.current.connectionStatus).toBe("none");
    expect(result.current.connectionId).toBeNull();
  });

  it("disconnects an accepted connection", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: true,
      connection: makeRow({ status: "accepted", respondedAt: "2024-01-02T00:00:00.000Z" }),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("accepted"));

    axiosPrivate.mockResponse("delete", "", 204);

    await act(async () => {
      await result.current.disconnectUser();
    });

    expect(result.current.connectionStatus).toBe("none");
    expect(axiosPrivate.calls("delete")[0].url).toBe("/test-project/connections/connection-1");
  });

  it("removeConnectionSmart refuses (sdk/invalid-state) a request the signed-in user received", async () => {
    for (const status of ["pending", "declined"] as const) {
      const { result, axiosPrivate } = renderWithStatus({
        isConnected: false,
        connection: makeRow({
          type: "received",
          status,
          respondedAt: status === "declined" ? "2024-01-02T00:00:00.000Z" : null,
        }),
      });

      await waitFor(() => expect(result.current.connectionStatus).toBe(`${status}-received`));

      await expect(result.current.removeConnectionSmart()).rejects.toMatchObject({
        code: "sdk/invalid-state",
      });

      expect(axiosPrivate.calls("delete")).toHaveLength(0);
      expect(result.current.connectionStatus).toBe(`${status}-received`);
      resetAxiosMocks();
    }
  });

  it("removeConnectionSmart clears the state after withdrawing a sent request", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: false,
      connection: makeRow(),
    });

    await waitFor(() => expect(result.current.connectionStatus).toBe("pending-sent"));

    axiosPrivate.mockResponse("delete", "", 204);

    await act(async () => {
      await result.current.removeConnectionSmart();
    });

    expect(result.current.connectionStatus).toBe("none");
    expect(axiosPrivate.calls("get")).toHaveLength(1);
  });

  it("treats checking your own userId as 'none' without making a request", async () => {
    const user = makeAuthUser({ id: "user-1" });

    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useConnectionManager({ userId: "user-1" }),
      { user },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.connectionStatus).toBe("none");
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });

  it("a failed first status load resolves, stays 'none' and sets error", async () => {
    const user = makeAuthUser({ id: "user-1" });

    const { result } = renderHookWithAxios(
      () => useConnectionManager({ userId: "user-2" }),
      {
        user,
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockError("get", 500, { error: "Internal error" }),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.connectionStatus).toBe("none");
    expect(result.current.error).toMatchObject({ name: "SublayError", status: 500 });
  });

  it("refreshConnectionStatus: a failure keeps the previous status and sets error; a success clears it", async () => {
    const accepted = makeRow({ status: "accepted", respondedAt: "2024-01-02T00:00:00.000Z" });
    const { result, axiosPrivate } = renderWithStatus({ isConnected: true, connection: accepted });
    await waitFor(() => expect(result.current.connectionStatus).toBe("accepted"));
    expect(result.current.error).toBeNull();

    axiosPrivate.mockError("get", 503, { error: "Unavailable" });
    let returned: unknown = "pending";
    await act(async () => {
      returned = await result.current.refreshConnectionStatus();
    });
    expect(returned).toBeUndefined();
    expect(result.current.connectionStatus).toBe("accepted");
    expect(result.current.connection).toEqual(accepted);
    expect(result.current.error).toMatchObject({ status: 503 });

    axiosPrivate.mockResponse("get", { isConnected: false });
    await act(async () => {
      await result.current.refreshConnectionStatus();
    });
    expect(result.current.connectionStatus).toBe("none");
    expect(result.current.error).toBeNull();
  });

  it("actions resolve with the row the server returned", async () => {
    const { result, axiosPrivate } = renderWithStatus({
      isConnected: false,
      connection: makeRow({ type: "received" }),
    });
    await waitFor(() => expect(result.current.connectionStatus).toBe("pending-received"));

    const declined = makeRow({ type: "received", status: "declined", respondedAt: "2024-01-02T00:00:00.000Z" });
    axiosPrivate.mockResponse("post", declined);
    let returned: unknown;
    await act(async () => {
      returned = await result.current.declineConnectionRequest();
    });
    expect(returned).toEqual(declined);

    const accepted = makeRow({ type: "received", status: "accepted", respondedAt: "2024-01-03T00:00:00.000Z" });
    axiosPrivate.mockResponse("post", accepted);
    await act(async () => {
      returned = await result.current.acceptConnectionRequest();
    });
    expect(returned).toEqual(accepted);

    axiosPrivate.mockResponse("delete", "", 204);
    returned = "pending";
    await act(async () => {
      returned = await result.current.disconnectUser();
    });
    expect(returned).toBeUndefined();
    expect(result.current.connectionStatus).toBe("none");

    const sent = makeRow();
    axiosPrivate.mockResponse("post", sent, 201);
    await act(async () => {
      returned = await result.current.sendConnectionRequest();
    });
    expect(returned).toEqual(sent);
  });

  it("actions reject the server's error without logging", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, axiosPrivate } = renderWithStatus({ isConnected: true, connection: makeRow({ status: "accepted" }) });
    await waitFor(() => expect(result.current.connectionStatus).toBe("accepted"));

    axiosPrivate.mockError("delete", 403, { error: "No.", code: "connection/forbidden" });
    let caught: unknown;
    await act(async () => {
      caught = await result.current.disconnectUser().catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", code: "connection/forbidden" });
    expect(result.current.connectionStatus).toBe("accepted");
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("guards: signed out → sdk/not-signed-in, own id → sdk/invalid-state, loading → sdk/not-loaded", async () => {
    const signedOut = renderHookWithAxios(() => useConnectionManager({ userId: "user-2" }));
    await waitFor(() => expect(signedOut.result.current.loading).toBe(false));
    expect(signedOut.axiosPrivate.calls("get")).toHaveLength(0);
    for (const run of [
      () => signedOut.result.current.sendConnectionRequest(),
      () => signedOut.result.current.acceptConnectionRequest(),
      () => signedOut.result.current.declineConnectionRequest(),
      () => signedOut.result.current.withdrawConnectionRequest(),
      () => signedOut.result.current.disconnectUser(),
      () => signedOut.result.current.removeConnectionSmart(),
    ]) {
      await expect(run()).rejects.toMatchObject({ code: "sdk/not-signed-in" });
    }
    resetAxiosMocks();

    const self = renderHookWithAxios(() => useConnectionManager({ userId: "user-1" }), {
      user: makeAuthUser({ id: "user-1" }),
    });
    await waitFor(() => expect(self.result.current.loading).toBe(false));
    await expect(self.result.current.sendConnectionRequest()).rejects.toMatchObject({
      code: "sdk/invalid-state",
    });
    await expect(self.result.current.removeConnectionSmart()).rejects.toMatchObject({
      code: "sdk/invalid-state",
    });
    resetAxiosMocks();

    const pending = deferred();
    const loadingOne = renderHookWithAxios(() => useConnectionManager({ userId: "user-2" }), {
      user: makeAuthUser({ id: "user-1" }),
      beforeRender: ({ axiosPrivate }) =>
        (axiosPrivate.instance.get as any).mockImplementationOnce(() => pending.promise),
    });
    expect(loadingOne.result.current.loading).toBe(true);
    await expect(loadingOne.result.current.sendConnectionRequest()).rejects.toMatchObject({
      code: "sdk/not-loaded",
    });
    expect(loadingOne.axiosPrivate.calls("post")).toHaveLength(0);
    await act(async () => {
      pending.resolve(ok({ isConnected: false }));
    });
  });

  it("a userId switch during an action: resolves, writes nothing to the new user's status", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { userId: string }) => useConnectionManager(props),
      {
        user: makeAuthUser({ id: "user-1" }),
        initialProps: { userId: "user-2" },
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { isConnected: false }),
      },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    const pendingPost = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pendingPost.promise);
    let sending!: Promise<unknown>;
    act(() => {
      sending = result.current.sendConnectionRequest();
    });

    axiosPrivate.mockResponse("get", { isConnected: false });
    rerender({ userId: "user-3" });
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const sent = makeRow();
    let returned: unknown;
    await act(async () => {
      pendingPost.resolve(ok(sent, 201));
      returned = await sending;
    });
    expect(returned).toEqual(sent);
    expect(result.current.connectionStatus).toBe("none");
  });

  it("a status load for another userId doesn't keep the previous user's connection on failure", async () => {
    const accepted = makeRow({ status: "accepted", respondedAt: "2024-01-02T00:00:00.000Z" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { userId: string }) => useConnectionManager(props),
      {
        user: makeAuthUser({ id: "user-1" }),
        initialProps: { userId: "user-2" },
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { isConnected: true, connection: accepted }),
      },
    );
    await waitFor(() => expect(result.current.connectionStatus).toBe("accepted"));

    axiosPrivate.mockError("get", 500, { error: "Boom" });
    rerender({ userId: "user-3" });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.connection).toBeNull();
  });

  for (const older of ["resolves", "rejects"] as const) {
    it(`an older status load that ${older} after a newer one doesn't overwrite it`, async () => {
      const first = deferred();
      const second = deferred();
      const { result, axiosPrivate } = renderHookWithAxios(
        () => useConnectionManager({ userId: "user-2" }),
        {
          user: makeAuthUser({ id: "user-1" }),
          beforeRender: ({ axiosPrivate }) =>
            (axiosPrivate.instance.get as any).mockImplementationOnce(() => first.promise),
        },
      );
      (axiosPrivate.instance.get as any).mockImplementationOnce(() => second.promise);

      let refreshing!: Promise<void>;
      act(() => {
        refreshing = result.current.refreshConnectionStatus();
      });

      const accepted = makeRow({ status: "accepted", respondedAt: "2024-01-02T00:00:00.000Z" });
      await act(async () => {
        second.resolve(ok({ isConnected: true, connection: accepted }));
        await refreshing;
      });
      expect(result.current.connectionStatus).toBe("accepted");
      expect(result.current.loading).toBe(false);

      await act(async () => {
        if (older === "resolves") first.resolve(ok({ isConnected: false }));
        else first.reject(toSublayError(axiosErrorWithStatus(500, { error: "Boom" })));
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(result.current.connectionStatus).toBe("accepted");
      expect(result.current.error).toBeNull();
      expect(result.current.loading).toBe(false);
    });
  }
});
