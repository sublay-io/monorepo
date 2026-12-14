import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeAuthUser, makeEvent } from "../../test-utils";
import useCancelEvent from "./useCancelEvent";
import useSetRsvp from "./useSetRsvp";
import useAddHost from "./useAddHost";
import useAddInvite from "./useAddInvite";
import useWithdrawRsvp from "./useWithdrawRsvp";
import useRemoveHost from "./useRemoveHost";
import useRemoveInvite from "./useRemoveInvite";
import useFetchEventRsvps from "./useFetchEventRsvps";
import useFetchInvitees from "./useFetchInvitees";
import useCreateEvent from "./useCreateEvent";

afterEach(() => {
  resetAxiosMocks();
});

const page = { data: [], pagination: { page: 1, pageSize: 20, totalPages: 0, totalItems: 0, hasMore: false } };

describe("event hooks send `include`", () => {
  const postCases: Array<[string, () => any, Record<string, unknown>]> = [
    ["useCancelEvent", useCancelEvent, { eventId: "event-1" }],
    ["useSetRsvp", useSetRsvp, { eventId: "event-1", status: "going" }],
    ["useAddHost", useAddHost, { eventId: "event-1", userId: "user-2" }],
    ["useAddInvite", useAddInvite, { eventId: "event-1", userId: "user-2" }],
  ];
  for (const [name, hook, props] of postCases) {
    it(`${name}: in the body; left out when not given`, async () => {
      const { result, axiosPrivate } = renderHookWithAxios(() => hook(), { user: makeAuthUser() });
      axiosPrivate.mockResponse("post", makeEvent());
      axiosPrivate.mockResponse("post", makeEvent());
      await act(async () => {
        await result.current({ ...props, include: "files" });
        await result.current({ ...props });
      });
      const [withInclude, without] = axiosPrivate.calls("post");
      expect(withInclude.body).toMatchObject({ include: "files" });
      expect(without.body ?? {}).not.toHaveProperty("include");
    });
  }

  const deleteCases: Array<[string, () => any, Record<string, unknown>]> = [
    ["useWithdrawRsvp", useWithdrawRsvp, { eventId: "event-1" }],
    ["useRemoveHost", useRemoveHost, { eventId: "event-1", userId: "user-2" }],
    ["useRemoveInvite", useRemoveInvite, { eventId: "event-1", userId: "user-2" }],
  ];
  for (const [name, hook, props] of deleteCases) {
    it(`${name}: query param on the DELETE`, async () => {
      const { result, axiosPrivate } = renderHookWithAxios(() => hook(), { user: makeAuthUser() });
      axiosPrivate.mockResponse("delete", makeEvent());
      axiosPrivate.mockResponse("delete", makeEvent());
      await act(async () => {
        await result.current({ ...props, include: ["files"] });
        await result.current({ ...props });
      });
      const [withInclude, without] = axiosPrivate.calls("delete");
      expect(withInclude.config?.params?.include).toBe("files");
      expect(without.config?.params?.include).toBeUndefined();
    });
  }

  const listCases: Array<[string, () => any]> = [
    ["useFetchEventRsvps", useFetchEventRsvps],
    ["useFetchInvitees", useFetchInvitees],
  ];
  for (const [name, hook] of listCases) {
    it(`${name}: query param; absent when not given`, async () => {
      const { result, axiosPrivate } = renderHookWithAxios(() => hook(), { user: makeAuthUser() });
      axiosPrivate.mockResponse("get", page);
      axiosPrivate.mockResponse("get", page);
      await act(async () => {
        await result.current({ eventId: "event-1", include: "files" });
        await result.current({ eventId: "event-1" });
      });
      const [withInclude, without] = axiosPrivate.calls("get");
      expect(withInclude.config?.params?.include).toBe("files");
      expect(without.config?.params).not.toHaveProperty("include");
    });
  }

  it("useCreateEvent: `include` in the JSON body as given; none without one", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());
    axiosPrivate.mockResponse("post", makeEvent(), 201);
    axiosPrivate.mockResponse("post", makeEvent(), 201);
    const base = {
      title: "E",
      startTime: "2024-06-01T00:00:00.000Z",
      endTime: "2024-06-01T02:00:00.000Z",
      timezone: "UTC",
      type: "online" as const,
    };
    await act(async () => {
      await result.current({ ...base, include: "files" });
      await result.current(base);
    });
    const [withInclude, without] = axiosPrivate.calls("post");
    expect(withInclude.body).toMatchObject({ include: "files" });
    expect(without.body).not.toHaveProperty("include");
  });

  it("useCreateEvent: a create that uploads a cover always sends `files` (multipart field)", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());
    axiosPrivate.mockResponse("post", makeEvent(), 201);
    const file = new File(["binary"], "cover.png", { type: "image/png" });
    await act(async () => {
      await result.current({
        title: "E",
        startTime: "2024-06-01T00:00:00.000Z",
        endTime: "2024-06-01T02:00:00.000Z",
        timezone: "UTC",
        type: "online",
        coverFile: { file, options: { mode: "original-aspect", sizes: { full: 1200 } } },
      });
    });
    const formData = axiosPrivate.calls("post")[0].body as FormData;
    expect(formData.get("include")).toBe("files");
  });
});
