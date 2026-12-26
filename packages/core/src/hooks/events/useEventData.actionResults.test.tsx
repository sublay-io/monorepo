import { describe, it, expect, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeEvent,
  axiosErrorWithStatus,
} from "../../test-utils";
import { toSublayError } from "../../errors/SublayError";
import useEventData, { type UseEventDataProps } from "./useEventData";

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

describe("useEventData actions: results and failures", () => {
  it("each action resolves with the server's result", async () => {
    const event = makeEvent({ id: "event-1", title: "Old" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    const updated = { ...event, title: "New" };
    axiosPrivate.mockResponse("patch", updated);
    let returned: unknown;
    await act(async () => {
      returned = await result.current.updateEvent({ title: "New" });
    });
    expect(returned).toEqual(updated);

    const going = { ...updated, userRsvp: "going" };
    axiosPrivate.mockResponse("post", going);
    await act(async () => {
      returned = await result.current.setRsvp("going");
    });
    expect(returned).toEqual(going);
    expect(result.current.event?.userRsvp).toBe("going");

    const withdrawn = { ...updated, userRsvp: null };
    axiosPrivate.mockResponse("delete", withdrawn);
    await act(async () => {
      returned = await result.current.withdrawRsvp();
    });
    expect(returned).toEqual(withdrawn);

    const cancelled = { ...updated, status: "cancelled" };
    axiosPrivate.mockResponse("post", cancelled);
    await act(async () => {
      returned = await result.current.cancelEvent();
    });
    expect(returned).toEqual(cancelled);
    expect(result.current.event?.status).toBe("cancelled");

    axiosPrivate.mockResponse("delete", "", 204);
    returned = "pending";
    await act(async () => {
      returned = await result.current.deleteEvent();
    });
    expect(returned).toBeUndefined();
    expect(result.current.event).toBeNull();
  });

  it("each action rejects with the server's error and leaves the event as it was", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    const cases: Array<[() => Promise<unknown>, "post" | "delete"]> = [
      [() => result.current.deleteEvent(), "delete"],
      [() => result.current.cancelEvent(), "post"],
      [() => result.current.setRsvp("going"), "post"],
      [() => result.current.withdrawRsvp(), "delete"],
    ];
    for (const [run, method] of cases) {
      axiosPrivate.mockError(method, 403, { error: "Not allowed.", code: "event/forbidden" });
      let caught: unknown;
      await act(async () => {
        caught = await run().catch((e: unknown) => e);
      });
      expect(caught).toMatchObject({
        name: "SublayError",
        code: "event/forbidden",
        status: 403,
        message: "Not allowed.",
      });
      expect(result.current.event).toEqual(event);
    }
  });

  it("an eventId switch during an update: resolves with the result, writes nothing to the new event", async () => {
    const shown: string[] = [];
    const eventA = makeEvent({ id: "event-a", title: "A" });
    const eventB = makeEvent({ id: "event-b", title: "B" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => {
        const values = useEventData(props);
        shown.push(values.event === undefined ? "undefined" : (values.event?.id ?? "null"));
        return values;
      },
      {
        initialProps: { eventId: "event-a" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", eventA),
      },
    );
    await waitFor(() => expect(result.current.event?.id).toBe("event-a"));

    const pendingPatch = deferred();
    (axiosPrivate.instance.patch as any).mockImplementationOnce(() => pendingPatch.promise);
    let updating!: Promise<unknown>;
    act(() => {
      updating = result.current.updateEvent({ title: "A2" });
    });

    axiosPrivate.mockResponse("get", eventB);
    rerender({ eventId: "event-b" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event?.id).toBe("event-b"));
    // Every render from here on shows the new record, never the old one
    // (nor nothing): a write onto it would show even if the fetch effect
    // later restored it from the cache.
    const afterSwitch = shown.length;

    let returned: unknown;
    await act(async () => {
      pendingPatch.resolve(ok({ ...eventA, title: "A2" }));
      returned = await updating;
    });
    expect(returned).toEqual({ ...eventA, title: "A2" });
    expect(result.current.event).toEqual(eventB);
    expect(shown.slice(afterSwitch).filter((id) => id !== "event-b")).toEqual([]);
    expect(shown.slice(afterSwitch)).not.toContain("event-a");

    // Switching back shows the update from the cache.
    rerender({ eventId: "event-a" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event?.id).toBe("event-a"));
    expect(result.current.event?.title).toBe("A2");
  });

  it("an eventId switch during a delete leaves the new event shown", async () => {
    const shown: string[] = [];
    const eventA = makeEvent({ id: "event-a" });
    const eventB = makeEvent({ id: "event-b" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => {
        const values = useEventData(props);
        shown.push(values.event === undefined ? "undefined" : (values.event?.id ?? "null"));
        return values;
      },
      {
        initialProps: { eventId: "event-a" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", eventA),
      },
    );
    await waitFor(() => expect(result.current.event?.id).toBe("event-a"));

    const pendingDelete = deferred();
    (axiosPrivate.instance.delete as any).mockImplementationOnce(() => pendingDelete.promise);
    let deleting!: Promise<unknown>;
    act(() => {
      deleting = result.current.deleteEvent();
    });

    axiosPrivate.mockResponse("get", eventB);
    rerender({ eventId: "event-b" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event?.id).toBe("event-b"));
    // Every render from here on shows the new record, never the old one
    // (nor nothing): a write onto it would show even if the fetch effect
    // later restored it from the cache.
    const afterSwitch = shown.length;

    await act(async () => {
      pendingDelete.resolve(ok("", 204));
      await deleting;
    });
    expect(result.current.event).toEqual(eventB);
    expect(shown.slice(afterSwitch).filter((id) => id !== "event-b")).toEqual([]);
    expect(shown.slice(afterSwitch)).not.toContain("event-a");
  });

  it("an RSVP landing while an update is in flight survives the update", async () => {
    const event = makeEvent({ id: "event-1", title: "Old", userRsvp: null });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    const pendingPatch = deferred();
    (axiosPrivate.instance.patch as any).mockImplementationOnce(() => pendingPatch.promise);
    let updating!: Promise<unknown>;
    act(() => {
      updating = result.current.updateEvent({ title: "New" });
    });

    // The RSVP response carries the new `userRsvp`; the update's response
    // (sent before) doesn't carry it.
    axiosPrivate.mockResponse("post", { ...event, userRsvp: "going", rsvpCounts: { going: 1 } });
    await act(async () => {
      await result.current.setRsvp("going");
    });
    expect(result.current.event?.userRsvp).toBe("going");

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { userRsvp: _r, rsvpCounts: _c, ...updateBody } = { ...event, title: "New" } as any;
    await act(async () => {
      pendingPatch.resolve(ok(updateBody));
      await updating;
    });
    expect(result.current.event?.title).toBe("New");
    expect(result.current.event?.userRsvp).toBe("going");
  });

  it("a failed update during an eventId switch rejects and leaves the new event alone", async () => {
    const eventA = makeEvent({ id: "event-a" });
    const eventB = makeEvent({ id: "event-b" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-a" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", eventA),
      },
    );
    await waitFor(() => expect(result.current.event?.id).toBe("event-a"));

    const pendingPatch = deferred();
    (axiosPrivate.instance.patch as any).mockImplementationOnce(() => pendingPatch.promise);
    let updating!: Promise<unknown>;
    act(() => {
      updating = result.current.updateEvent({ title: "A2" });
    });
    axiosPrivate.mockResponse("get", eventB);
    rerender({ eventId: "event-b" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event?.id).toBe("event-b"));

    let caught: unknown;
    await act(async () => {
      pendingPatch.reject(toSublayError(axiosErrorWithStatus(500, { error: "Internal error" })));
      caught = await updating.catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", status: 500 });
    expect(result.current.event).toEqual(eventB);
  });
});
