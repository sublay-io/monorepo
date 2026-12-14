import { describe, it, expect, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeEvent } from "../../test-utils";
import useFetchManyEventsWrapper from "./useFetchManyEventsWrapper";
import type { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import type { Event } from "../../interfaces/models/Event";

afterEach(() => {
  resetAxiosMocks();
});

function makePage(events: Event[], hasMore: boolean): PaginatedResponse<Event> {
  return {
    data: events,
    pagination: {
      page: 1,
      pageSize: 10,
      totalPages: hasMore ? 2 : 1,
      totalItems: events.length,
      hasMore,
    },
  };
}

describe("useFetchManyEventsWrapper", () => {
  it("fetches the first page on mount and loads more on demand", async () => {
    const firstEvent = makeEvent({ id: "event-1" });
    const secondEvent = makeEvent({ id: "event-2" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchManyEventsWrapper({ timezone: "UTC" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", makePage([firstEvent], true)),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.events).toEqual([firstEvent]);
    expect(result.current.hasMore).toBe(true);

    axiosPrivate.mockResponse("get", makePage([secondEvent], false));

    act(() => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.hasMore).toBe(false));
    expect(result.current.events).toEqual([firstEvent, secondEvent]);

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(calls[0].config?.params).toMatchObject({ page: 1 });
    expect(calls[1].config?.params).toMatchObject({ page: 2 });
  });

  it("resets to page 1 and refetches when the sort options change", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchManyEventsWrapper({ timezone: "UTC" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", makePage([makeEvent()], false)),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    axiosPrivate.mockResponse("get", makePage([], false));

    act(() => {
      result.current.setSortBy("going");
    });

    await waitFor(() => expect(result.current.sortBy).toBe("going"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const calls = axiosPrivate.calls("get");
    const lastCall = calls[calls.length - 1];
    expect(lastCall.config?.params).toMatchObject({ page: 1, sortBy: "going" });
    // No direction by default: the server uses the sort's natural one (most
    // going first).
    expect(result.current.sortDir).toBeNull();
    expect(lastCall.config?.params?.sortDir).toBeUndefined();

    axiosPrivate.mockResponse("get", makePage([], false));
    act(() => {
      result.current.setSortDir("asc");
    });
    await waitFor(() => expect(result.current.sortDir).toBe("asc"));
    await waitFor(() => {
      const all = axiosPrivate.calls("get");
      expect(all[all.length - 1].config?.params).toMatchObject({ sortBy: "going", sortDir: "asc" });
    });
  });

  it("refetch() re-runs the query from page 1", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchManyEventsWrapper({ timezone: "UTC" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", makePage([makeEvent({ id: "event-1" })], true)),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    axiosPrivate.mockResponse("get", makePage([makeEvent({ id: "event-2" })], false));

    act(() => {
      result.current.refetch();
    });

    await waitFor(() =>
      expect(result.current.events.map((e) => e.id)).toEqual(["event-2"]),
    );
  });

  it("stops loading without throwing when the request fails", async () => {
    const { result } = renderHookWithAxios(() => useFetchManyEventsWrapper({ timezone: "UTC" }), {
      beforeRender: ({ axiosPrivate }) =>
        axiosPrivate.mockError("get", 500, { message: "Internal error" }),
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.events).toEqual([]);
  });

  // REGRESSION: inline `include` / `myRsvp` arrays are fresh references every
  // render. Held raw in the buildParams deps they re-fired the reset effect
  // forever. The hook depends on flattened keys, so equal arrays must not refetch.
  it("does not refetch when re-rendered with equal inline include and myRsvp arrays", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      () =>
        useFetchManyEventsWrapper({
          timezone: "UTC",
          include: ["user", "space"],
          myRsvp: ["going", "maybe"],
        }),
      {
        beforeRender: ({ axiosPrivate }) => {
          for (let i = 0; i < 10; i += 1) {
            axiosPrivate.mockResponse("get", makePage([], false));
          }
        },
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    for (let i = 0; i < 5; i += 1) rerender();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(1);
    expect(calls[0].config?.params).toMatchObject({
      include: "user,space",
      myRsvp: "going,maybe",
    });
  });

  it("refetches when include really changes", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { include: ("user" | "space" | "files" | "userRsvp")[] }) =>
        useFetchManyEventsWrapper({ timezone: "UTC", include: props.include }),
      {
        initialProps: { include: ["user", "space"] },
        beforeRender: ({ axiosPrivate }) => {
          for (let i = 0; i < 10; i += 1) {
            axiosPrivate.mockResponse("get", makePage([], false));
          }
        },
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ include: ["user", "userRsvp"] });
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(calls[1].config?.params).toMatchObject({ include: "user,userRsvp" });
  });

  // REGRESSION (#202): inline filter objects are fresh references every render,
  // the same loop as `include` above. The hook depends on their serialized form.
  it("does not refetch when re-rendered with equal inline filter objects", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      () =>
        useFetchManyEventsWrapper({
          timezone: "UTC",
          titleFilters: { hasTitle: true, includes: ["launch"] },
          descriptionFilters: { doesNotInclude: "draft" },
        }),
      {
        beforeRender: ({ axiosPrivate }) => {
          for (let i = 0; i < 10; i += 1) {
            axiosPrivate.mockResponse("get", makePage([], false));
          }
        },
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    for (let i = 0; i < 5; i += 1) rerender();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(axiosPrivate.calls("get")).toHaveLength(1);
  });

  it("refetches when a filter object really changes", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { word: string }) =>
        useFetchManyEventsWrapper({ timezone: "UTC", titleFilters: { includes: props.word } }),
      {
        initialProps: { word: "launch" },
        beforeRender: ({ axiosPrivate }) => {
          for (let i = 0; i < 10; i += 1) {
            axiosPrivate.mockResponse("get", makePage([], false));
          }
        },
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ word: "meetup" });
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(2));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].config?.params)).toContain("meetup");
  });
});
