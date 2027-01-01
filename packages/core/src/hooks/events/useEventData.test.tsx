import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeEvent,
  makeUser,
  makeAuthUser,
} from "../../test-utils";
import { setUser } from "../../store/slices/authSlice";
import useEventData, { type UseEventDataProps } from "./useEventData";

afterEach(() => {
  resetAxiosMocks();
});

describe("useEventData", () => {
  it("resolves an event by eventId and caches it for the same ID on a later render", async () => {
    const eventOne = makeEvent({ id: "event-1" });
    const eventTwo = makeEvent({ id: "event-2" });

    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-1" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", eventOne),
      },
    );

    await waitFor(() => expect(result.current.event).toEqual(eventOne));

    axiosPrivate.mockResponse("get", eventTwo);
    rerender({ eventId: "event-2" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event).toEqual(eventTwo));

    rerender({ eventId: "event-1" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event).toEqual(eventOne));

    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("uses a directly-provided event prop without fetching", () => {
    const event = makeEvent({ id: "event-1" });

    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useEventData({ event }),
    );

    expect(result.current.event).toEqual(event);
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });

  it("is loading from the first render, and not once loaded", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result } = renderHookWithAxios(
      () => useEventData({ eventId: "event-1" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", event) },
    );
    expect(result.current.loading).toBe(true);

    await waitFor(() => expect(result.current.event).toEqual(event));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("an event that isn't found: null, with the not-found error", async () => {
    const { result } = renderHookWithAxios(
      () => useEventData({ eventId: "event-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockError("get", 404, { code: "event/not-found" }),
      },
    );

    await waitFor(() => expect(result.current.event).toBeNull());
    expect(result.current.loading).toBe(false);
    expect(result.current.error?.code).toBe("event/not-found");
  });

  it("switching to an event that fails to load never leaves the previous one", async () => {
    const eventOne = makeEvent({ id: "event-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-1" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", eventOne),
      },
    );
    await waitFor(() => expect(result.current.event).toEqual(eventOne));

    axiosPrivate.mockNetworkError("get");
    rerender({ eventId: "event-2" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event).toBeNull());
    expect(result.current.error).not.toBeNull();

    rerender({ eventId: "event-1" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event).toEqual(eventOne));
    expect(result.current.error).toBeNull();
  });

  it("fetches again when include changes; a failure keeps the event held, with the error", async () => {
    const event = makeEvent({ id: "event-1" });
    const withRsvp = makeEvent({ id: "event-1", userRsvp: "going" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-1" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", event),
      },
    );
    await waitFor(() => expect(result.current.event).toEqual(event));

    axiosPrivate.mockResponse("get", withRsvp);
    rerender({ eventId: "event-1", include: "userRsvp" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event?.userRsvp).toBe("going"));
    expect(axiosPrivate.calls("get")[1].config?.params).toMatchObject({ include: "userRsvp" });

    axiosPrivate.mockNetworkError("get");
    rerender({ eventId: "event-1", include: ["userRsvp", "space"] } as UseEventDataProps);
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.event).toEqual(withRsvp);

    // Back to an include loaded before: from the cache.
    rerender({ eventId: "event-1", include: "userRsvp" } as UseEventDataProps);
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.event).toEqual(withRsvp);
    expect(axiosPrivate.calls("get")).toHaveLength(3);
  });

  it("a delete while an include reload is out isn't undone by that reload", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-1" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", event),
      },
    );
    await waitFor(() => expect(result.current.event).toEqual(event));

    let release!: (data: unknown) => void;
    vi.mocked(axiosPrivate.instance.get as () => Promise<unknown>).mockImplementationOnce(
      (() => new Promise((resolve) => { release = (data) => resolve({ data, status: 200 }); })) as never,
    );
    rerender({ eventId: "event-1", include: "space" } as UseEventDataProps);
    await waitFor(() => expect(result.current.loading).toBe(true));

    axiosPrivate.mockResponse("delete", null, 204);
    await act(async () => {
      await result.current.deleteEvent();
    });
    await act(async () => {
      release(event);
    });

    expect(result.current.event).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("a delete that resolves after switching to another event leaves that event's load alone", async () => {
    const eventOne = makeEvent({ id: "event-1" });
    const eventTwo = makeEvent({ id: "event-2" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-1" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", eventOne),
      },
    );
    await waitFor(() => expect(result.current.event).toEqual(eventOne));

    let releaseDelete!: () => void;
    vi.mocked(axiosPrivate.instance.delete as () => Promise<unknown>).mockImplementationOnce(
      (() => new Promise((resolve) => { releaseDelete = () => resolve({ data: null, status: 204 }); })) as never,
    );
    let releaseGet!: (data: unknown) => void;
    vi.mocked(axiosPrivate.instance.get as () => Promise<unknown>).mockImplementationOnce(
      (() => new Promise((resolve) => { releaseGet = (data) => resolve({ data, status: 200 }); })) as never,
    );

    let deleting!: Promise<void>;
    act(() => {
      deleting = result.current.deleteEvent();
    });
    rerender({ eventId: "event-2" } as UseEventDataProps);
    await waitFor(() => expect(result.current.loading).toBe(true));
    await act(async () => {
      releaseDelete();
      await deleting;
    });
    await act(async () => {
      releaseGet(eventTwo);
    });

    expect(result.current.event).toEqual(eventTwo);
    expect(result.current.loading).toBe(false);
  });

  it("fetches again when the user changes; a failure clears the previous account's event", async () => {
    const asA = makeEvent({ id: "event-1", userRsvp: "going" });
    const asB = makeEvent({ id: "event-1", userRsvp: null });
    const { result, axiosPrivate, store } = renderHookWithAxios(
      () => useEventData({ eventId: "event-1", include: "userRsvp" }),
      {
        user: makeAuthUser({ id: "user-a" }),
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", asA),
      },
    );
    await waitFor(() => expect(result.current.event).toEqual(asA));

    axiosPrivate.mockResponse("get", asB);
    act(() => {
      store.dispatch(setUser(makeAuthUser({ id: "user-b" })));
    });
    await waitFor(() => expect(result.current.event).toEqual(asB));

    axiosPrivate.mockError("get", 404, { code: "event/not-found" });
    act(() => {
      store.dispatch(setUser(null));
    });
    await waitFor(() => expect(result.current.event).toBeNull());
    expect(result.current.error?.code).toBe("event/not-found");
  });

  it("updates the event via updateEvent", async () => {
    const event = makeEvent({ id: "event-1", title: "Old" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    const updated = { ...event, title: "New" };
    axiosPrivate.mockResponse("patch", updated);

    let returned;
    await act(async () => {
      returned = await result.current.updateEvent({ title: "New" });
    });

    expect(returned).toEqual(updated);
    expect(result.current.event).toEqual(updated);
  });

  it("keeps the event's files when the update's response carries none", async () => {
    const files = [{ id: "file-1" }] as any;
    const event = makeEvent({ id: "event-1", title: "Old", files });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    // Without `include: "files"` the response has no `files` key.
    const { files: _files, ...withoutFiles } = makeEvent({ id: "event-1", title: "New" }) as any;
    axiosPrivate.mockResponse("patch", withoutFiles);

    await act(async () => {
      await result.current.updateEvent({ title: "New" });
    });

    expect(result.current.event?.title).toBe("New");
    expect(result.current.event?.files).toBe(files);
  });

  it("every action rejects with sdk/not-loaded, before sending, when there is no event yet", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({} as any));

    for (const run of [
      () => result.current.updateEvent({ title: "New" }),
      // Not loaded wins over a wrapped `update` object.
      () => result.current.updateEvent({ update: { title: "New" } } as any),
      () => result.current.deleteEvent(),
      () => result.current.cancelEvent(),
      () => result.current.setRsvp("going"),
      () => result.current.withdrawRsvp(),
    ]) {
      await expect(run()).rejects.toMatchObject({
        name: "SublayError",
        code: "sdk/not-loaded",
      });
    }
    for (const method of ["patch", "delete", "post", "put"] as const) {
      expect(axiosPrivate.calls(method)).toHaveLength(0);
    }
  });

  it("deletes the event via deleteEvent and sets it to null", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    axiosPrivate.mockResponse("delete", undefined, 204);

    await act(async () => {
      await result.current.deleteEvent();
    });

    expect(result.current.event).toBeNull();
    const [call] = axiosPrivate.calls("delete");
    expect(call.url).toBe("/test-project/events/event-1");
  });

  it("cancels the event via cancelEvent", async () => {
    const event = makeEvent({ id: "event-1", status: "active" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    const cancelled = { ...event, status: "cancelled" as const };
    axiosPrivate.mockResponse("post", cancelled);

    let returned;
    await act(async () => {
      returned = await result.current.cancelEvent();
    });

    expect(returned).toEqual(cancelled);
    expect(result.current.event).toEqual(cancelled);
  });

  it("sets and withdraws an RSVP", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    const goingEvent = { ...event, userRsvp: "going" as const };
    axiosPrivate.mockResponse("post", goingEvent);

    await act(async () => {
      await result.current.setRsvp("going");
    });
    expect(result.current.event).toEqual(goingEvent);

    axiosPrivate.mockResponse("post", goingEvent);
    await act(async () => {
      await result.current.setRsvp("going", "Asia/Kolkata");
    });
    const posts = axiosPrivate.calls("post");
    expect(posts[0].body).toEqual({ status: "going" });
    expect(posts[1].body).toEqual({ status: "going", timezone: "Asia/Kolkata" });

    const withdrawnEvent = { ...event, userRsvp: null };
    axiosPrivate.mockResponse("delete", withdrawnEvent);

    await act(async () => {
      await result.current.withdrawRsvp();
    });
    expect(result.current.event).toEqual(withdrawnEvent);
  });

  it("merges a full mutation response onto the event, keeping fetched includes", async () => {
    const event = makeEvent({
      id: "event-1",
      status: "active",
      space: { id: "space-1" } as any,
      files: [{ id: "file-1" }] as any,
      user: makeUser({ id: "user-1", avatarFileId: "avatar-1", avatarFile: { id: "avatar-1" } as any }),
    });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    // Cancel's full body carries `user` (without its files) and no `space` / `files`.
    const { space: _space, files: _files, ...base } = event;
    const response = {
      ...base,
      status: "cancelled" as const,
      user: makeUser({ id: "user-1", name: "Renamed", avatarFileId: "avatar-1" }),
    };
    delete (response.user as any).avatarFile;
    axiosPrivate.mockResponse("post", response);

    await act(async () => {
      await result.current.cancelEvent();
    });

    expect(result.current.event?.status).toBe("cancelled");
    expect(result.current.event?.space).toEqual({ id: "space-1" });
    expect(result.current.event?.files).toEqual([{ id: "file-1" }]);
    expect(result.current.event?.user?.name).toBe("Renamed");
    expect(result.current.event?.user?.avatarFile).toEqual({ id: "avatar-1" });
  });

  it("drops the owner's held avatar when a mutation response names another avatar without sending it", async () => {
    const event = makeEvent({
      id: "event-1",
      status: "active",
      user: makeUser({ id: "user-1", avatarFileId: "avatar-1", avatarFile: { id: "avatar-1" } as any }),
    });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    const response = {
      ...event,
      status: "cancelled" as const,
      user: makeUser({ id: "user-1", avatarFileId: "avatar-2" }),
    };
    delete (response.user as any).avatarFile;
    axiosPrivate.mockResponse("post", response);

    await act(async () => {
      await result.current.cancelEvent();
    });

    expect(result.current.event?.user?.avatarFileId).toBe("avatar-2");
    expect(result.current.event?.user).not.toHaveProperty("avatarFile");
  });

  describe("an event that is gone for the caller (opened by eventId)", () => {
    async function openByEventId() {
      const event = makeEvent({ id: "event-1" });
      const harness = renderHookWithAxios(
        (props: UseEventDataProps) => useEventData(props),
        {
          initialProps: { eventId: "event-1" } as UseEventDataProps,
          beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", event),
        },
      );
      await waitFor(() => expect(harness.result.current.event).toEqual(event));
      return harness;
    }

    async function settle() {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }

    it("sets null after delete and doesn't refetch", async () => {
      const { result, axiosPrivate } = await openByEventId();

      axiosPrivate.mockResponse("delete", undefined, 204);
      await act(async () => {
        await result.current.deleteEvent();
      });
      await settle();

      expect(result.current.event).toBeNull();
      expect(axiosPrivate.calls("get")).toHaveLength(1);
    });

    it("sets null on a short cancel body and doesn't refetch", async () => {
      const { result, axiosPrivate } = await openByEventId();

      const short = { id: "event-1", status: "cancelled" as const };
      axiosPrivate.mockResponse("post", short);
      let returned;
      await act(async () => {
        returned = await result.current.cancelEvent();
      });
      await settle();

      expect(returned).toEqual(short);
      expect(result.current.event).toBeNull();
      expect(axiosPrivate.calls("get")).toHaveLength(1);
    });

    it("sets null on a short withdraw body and doesn't refetch", async () => {
      const { result, axiosPrivate } = await openByEventId();

      const short = { id: "event-1", userRsvp: null };
      axiosPrivate.mockResponse("delete", short);
      let returned;
      await act(async () => {
        returned = await result.current.withdrawRsvp();
      });
      await settle();

      expect(returned).toEqual(short);
      expect(result.current.event).toBeNull();
      expect(axiosPrivate.calls("get")).toHaveLength(1);
    });

    it("shows null for a deleted event after switching to another and back, without a fetch", async () => {
      const { result, rerender, axiosPrivate } = await openByEventId();

      axiosPrivate.mockResponse("delete", undefined, 204);
      await act(async () => {
        await result.current.deleteEvent();
      });

      const eventTwo = makeEvent({ id: "event-2" });
      axiosPrivate.mockResponse("get", eventTwo);
      rerender({ eventId: "event-2" } as UseEventDataProps);
      await waitFor(() => expect(result.current.event).toEqual(eventTwo));

      rerender({ eventId: "event-1" } as UseEventDataProps);
      await waitFor(() => expect(result.current.event).toBeNull());
      await settle();

      expect(result.current.event).toBeNull();
      const urls = axiosPrivate.calls("get").map((c) => c.url);
      expect(urls).toEqual([
        "/test-project/events/event-1",
        "/test-project/events/event-2",
      ]);
    });
  });

  it("shows the updated event after switching to another and back", async () => {
    const eventOne = makeEvent({ id: "event-1", title: "Old" });
    const eventTwo = makeEvent({ id: "event-2" });

    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-1" } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", eventOne),
      },
    );
    await waitFor(() => expect(result.current.event).toEqual(eventOne));

    axiosPrivate.mockResponse("patch", { ...eventOne, title: "New" });
    await act(async () => {
      await result.current.updateEvent({ title: "New" });
    });
    expect(result.current.event?.title).toBe("New");

    axiosPrivate.mockResponse("get", eventTwo);
    rerender({ eventId: "event-2" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event).toEqual(eventTwo));

    rerender({ eventId: "event-1" } as UseEventDataProps);
    await waitFor(() => expect(result.current.event?.id).toBe("event-1"));

    expect(result.current.event?.title).toBe("New");
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("rejects with the server's error when updateEvent's request fails, leaving the event as it was", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    axiosPrivate.mockError("patch", 500, { error: "Internal error" });

    let caught: unknown;
    await act(async () => {
      caught = await result.current.updateEvent({ title: "New" }).catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", status: 500, message: "Internal error" });
    expect(result.current.event).toEqual(event);
  });

  // REGRESSION: an inline `include` array is a fresh reference every render.
  // Held raw in the fetch effect's deps, every re-render while the fetch was in
  // flight started another one. The effect depends on a flattened key instead.
  it("fetches once when re-rendered with an equal inline include array mid-fetch", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      () => useEventData({ eventId: "event-1", include: ["user", "space"] }),
      {
        beforeRender: ({ axiosPrivate }) => {
          for (let i = 0; i < 10; i += 1) {
            axiosPrivate.mockResponse("get", event);
          }
        },
      },
    );

    // Re-render synchronously, before the first fetch resolves.
    for (let i = 0; i < 5; i += 1) rerender();
    await waitFor(() => expect(result.current.event).toEqual(event));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(1);
    expect(calls[0].config?.params).toMatchObject({ include: "user,space" });
  });

  it("fetches with the changed include when include changes before the event loads", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: UseEventDataProps) => useEventData(props),
      {
        initialProps: { eventId: "event-1", include: ["user"] } as UseEventDataProps,
        beforeRender: ({ axiosPrivate }) => {
          for (let i = 0; i < 10; i += 1) {
            axiosPrivate.mockResponse("get", event);
          }
        },
      },
    );

    rerender({ eventId: "event-1", include: ["user", "files"] } as UseEventDataProps);
    await waitFor(() => expect(result.current.event).toEqual(event));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(calls[1].config?.params).toMatchObject({ include: "user,files" });
  });

  // REGRESSION (#233): an inline `event` object is a fresh reference every
  // render. Held raw in the sync effect's deps, any re-render set state, which
  // re-rendered, which set state again: an endless loop. (Mount alone didn't
  // loop: the first sync sets the same object the state started with.)
  it("does not loop when re-rendered with an inline event prop", async () => {
    const base = makeEvent({ id: "event-1" });
    let renders = 0;
    const { result, rerender } = renderHookWithAxios(() => {
      renders += 1;
      // The old code looped synchronously; fail instead of hanging.
      if (renders > 50) throw new Error("render loop");
      return useEventData({ event: { ...base } } as UseEventDataProps);
    });

    for (let i = 0; i < 3; i += 1) rerender();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(renders).toBeLessThan(10);
    expect(result.current.event).toEqual(base);
  });

  it("still takes an event prop whose content really changes", async () => {
    const base = makeEvent({ id: "event-1" });
    let renders = 0;
    const { result, rerender } = renderHookWithAxios(
      (props: { value: string }) => {
        renders += 1;
        if (renders > 50) throw new Error("render loop");
        return useEventData({ event: { ...base, title: props.value } } as UseEventDataProps);
      },
      { initialProps: { value: "first" } },
    );

    rerender({ value: "second" });
    await waitFor(() => expect(result.current.event?.title).toBe("second"));
  });
});

describe("useEventData updateEvent input shape", () => {
  it("throws on an `update` wrapper, before any request", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));

    await expect(
      result.current.updateEvent({ update: { title: "New" } } as any),
    ).rejects.toThrow(
      "[Sublay] useEvent().updateEvent: pass the changes as the argument itself, not inside an `update` object.",
    );
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
  });

  it("sends the provider's event id in the path, not the body", async () => {
    const event = makeEvent({ id: "event-1" });
    const { result, axiosPrivate } = renderHookWithAxios(() => useEventData({ event }));
    axiosPrivate.mockResponse("patch", { ...event, title: "New" });

    await act(async () => {
      await result.current.updateEvent({ title: "New" });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/events/event-1");
    expect(call.body).toMatchObject({ title: "New" });
    expect(call.body).not.toHaveProperty("eventId");
  });
});
