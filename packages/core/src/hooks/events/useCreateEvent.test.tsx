import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeEvent } from "../../test-utils";
import useCreateEvent from "./useCreateEvent";

afterEach(() => {
  resetAxiosMocks();
});

describe("useCreateEvent", () => {
  it("creates an event via a plain JSON request when there is no cover or list files", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());

    const created = makeEvent({ title: "Launch party" });
    axiosPrivate.mockResponse("post", created, 201);

    let returned: typeof created | undefined;
    await act(async () => {
      returned = await result.current({
        title: "Launch party",
        startTime: "2024-06-01T00:00:00.000Z",
        endTime: "2024-06-01T02:00:00.000Z",
        timezone: "Europe/London",
        type: "online",
      });
    });

    expect(returned).toEqual(created);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/events");
    expect(call.body).toMatchObject({ title: "Launch party", type: "online" });
    expect(call.body instanceof FormData).toBe(false);
  });

  it("creates an event via multipart FormData when a cover image is provided", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());

    const created = makeEvent({ title: "With cover" });
    axiosPrivate.mockResponse("post", created, 201);

    const file = new File(["binary"], "cover.png", { type: "image/png" });

    await act(async () => {
      await result.current({
        title: "With cover",
        startTime: "2024-06-01T00:00:00.000Z",
        endTime: "2024-06-01T02:00:00.000Z",
        timezone: "Europe/London",
        type: "online",
        coverFile: { file, options: { mode: "original-aspect", sizes: { full: 1200 } } },
      });
    });

    const [call] = axiosPrivate.calls("post");
    expect(call.body instanceof FormData).toBe(true);
    const formData = call.body as FormData;
    expect(formData.get("title")).toBe("With cover");
    expect(formData.get("coverFile")).toBeInstanceOf(File);
    expect(formData.get("coverFile.options")).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { full: 1200 } }),
    );
    expect(formData.has("cover")).toBe(false);
    expect(formData.has("cover.options")).toBe(false);
    expect(call.config?.headers).toMatchObject({
      "Content-Type": "multipart/form-data",
    });
  });

  it("sends the event's list as `images` + `images.options` and `files` + `files.options`", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());
    axiosPrivate.mockResponse("post", makeEvent(), 201);

    const photo = new File(["binary"], "photo.png", { type: "image/png" });
    const doc = new File(["pdf"], "doc.pdf", { type: "application/pdf" });
    const options = { mode: "original-aspect" as const, sizes: { full: 1200 } };

    await act(async () => {
      await result.current({
        title: "With images",
        startTime: "2024-06-01T00:00:00.000Z",
        endTime: "2024-06-01T02:00:00.000Z",
        timezone: "Europe/London",
        type: "online",
        images: { files: [photo, photo], options },
        files: { files: [doc], options: { pathParts: ["events"] } },
      });
    });

    const [call] = axiosPrivate.calls("post");
    const formData = call.body as FormData;
    expect(formData.getAll("images")).toHaveLength(2);
    expect(formData.get("images.options")).toBe(JSON.stringify(options));
    expect(formData.getAll("files")).toHaveLength(1);
    expect(formData.get("files.options")).toBe(JSON.stringify({ pathParts: ["events"] }));
    expect(formData.has("gallery")).toBe(false);
    expect(formData.has("gallery.options")).toBe(false);
  });

  it("sends Date start and end times as ISO strings, as JSON and as multipart", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());
    axiosPrivate.mockResponse("post", makeEvent(), 201);
    axiosPrivate.mockResponse("post", makeEvent(), 201);

    const startTime = new Date("2024-06-01T10:00:00.000Z");
    const endTime = new Date("2024-06-01T12:00:00.000Z");

    await act(async () => {
      await result.current({
        title: "Dated",
        startTime,
        endTime,
        timezone: "Europe/London",
        type: "online",
      });
    });
    await act(async () => {
      await result.current({
        title: "Dated",
        startTime,
        endTime,
        timezone: "Europe/London",
        type: "online",
        coverFile: {
          file: new File(["binary"], "cover.png", { type: "image/png" }),
          options: { mode: "original-aspect", sizes: { full: 1200 } },
        },
      });
    });

    const [jsonCall, multipartCall] = axiosPrivate.calls("post");
    expect(jsonCall.body).toMatchObject({
      startTime: "2024-06-01T10:00:00.000Z",
      endTime: "2024-06-01T12:00:00.000Z",
    });
    const formData = multipartCall.body as FormData;
    expect(formData.get("startTime")).toBe("2024-06-01T10:00:00.000Z");
    expect(formData.get("endTime")).toBe("2024-06-01T12:00:00.000Z");
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());

    axiosPrivate.mockError("post", 500, { message: "Internal error" });

    await expect(
      result.current({
        title: "Launch party",
        startTime: "2024-06-01T00:00:00.000Z",
        endTime: "2024-06-01T02:00:00.000Z",
        timezone: "Europe/London",
        type: "online",
      }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent(), {
      projectId: "",
    });

    await expect(
      result.current({
        title: "Launch party",
        startTime: "2024-06-01T00:00:00.000Z",
        endTime: "2024-06-01T02:00:00.000Z",
        timezone: "Europe/London",
        type: "online",
      }),
    ).rejects.toThrow("No projectId available.");
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });
});

describe("useCreateEvent all-day events", () => {
  it("sends `startDate` / `endDate` as given, as JSON and as multipart, with no times", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());
    axiosPrivate.mockResponse("post", makeEvent(), 201);
    axiosPrivate.mockResponse("post", makeEvent(), 201);

    const allDay = {
      title: "Holiday",
      startDate: "2026-12-20",
      endDate: "2026-12-21",
      timezone: "Asia/Kolkata",
      type: "online" as const,
    };
    await act(async () => {
      await result.current(allDay);
      await result.current({
        ...allDay,
        coverFile: {
          file: new File(["binary"], "cover.png", { type: "image/png" }),
          options: { mode: "original-aspect", sizes: { full: 1200 } },
        },
      });
    });

    const [jsonCall, multipartCall] = axiosPrivate.calls("post");
    expect(jsonCall.body).toMatchObject({
      startDate: "2026-12-20",
      endDate: "2026-12-21",
      timezone: "Asia/Kolkata",
    });
    // Left out of the JSON (axios drops `undefined`).
    expect((jsonCall.body as Record<string, unknown>).startTime).toBeUndefined();
    expect((jsonCall.body as Record<string, unknown>).endTime).toBeUndefined();
    const form = multipartCall.body as FormData;
    expect(form.get("startDate")).toBe("2026-12-20");
    expect(form.get("endDate")).toBe("2026-12-21");
    expect(form.get("timezone")).toBe("Asia/Kolkata");
    expect(form.has("startTime")).toBe(false);
  });

  it("types a create as exactly one kind", () => {
    const { result } = renderHookWithAxios(() => useCreateEvent());
    const create = result.current;
    // Type-only checks: never called.
    if (Math.random() > 2) {
      // @ts-expect-error a timed event needs a timezone
      void create({ title: "T", type: "online", startTime: "x", endTime: "y" });
      // @ts-expect-error times and dates can't be mixed
      void create({ title: "M", type: "online", startTime: "x", endTime: "y", timezone: "UTC", startDate: "2026-12-20" });
      // @ts-expect-error half a pair
      void create({ title: "H", type: "online", startDate: "2026-12-20" });
    }
    expect(typeof create).toBe("function");
  });
});

describe("useCreateEvent `null` fields", () => {
  const nulls = {
    description: null,
    url: null,
    venueName: null,
    address: null,
    timezone: null,
    capacity: null,
    location: null,
    spaceId: null,
  };

  it("leaves `null` fields out of a JSON create", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());
    axiosPrivate.mockResponse("post", makeEvent(), 201);

    await act(async () => {
      await result.current({
        title: "Launch",
        startDate: "2024-06-01",
        endDate: "2024-06-01",
        type: "online",
        ...nulls,
      });
    });

    const [call] = axiosPrivate.calls("post");
    expect(call.body).toMatchObject({ title: "Launch", type: "online" });
    for (const field of Object.keys(nulls)) {
      expect(call.body).not.toHaveProperty(field);
    }
  });

  it("leaves `null` fields out of a multipart create, with no throw", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEvent());
    axiosPrivate.mockResponse("post", makeEvent(), 201);

    const file = new File(["binary"], "cover.png", { type: "image/png" });
    await act(async () => {
      await result.current({
        title: "Launch",
        startDate: "2024-06-01",
        endDate: "2024-06-02",
        type: "online",
        ...nulls,
        coverFile: { file, options: { mode: "original-aspect", sizes: { full: 1200 } } },
      });
    });

    const form = axiosPrivate.calls("post")[0].body as FormData;
    expect(form.get("title")).toBe("Launch");
    expect(form.get("startDate")).toBe("2024-06-01");
    expect(form.get("endDate")).toBe("2024-06-02");
    for (const field of Object.keys(nulls)) {
      expect(form.has(field)).toBe(false);
    }
    expect([...form.values()]).not.toContain("null");
  });
});
