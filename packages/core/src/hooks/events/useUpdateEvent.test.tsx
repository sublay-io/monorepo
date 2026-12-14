import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeEvent } from "../../test-utils";
import useUpdateEvent from "./useUpdateEvent";

afterEach(() => {
  resetAxiosMocks();
});

describe("useUpdateEvent", () => {
  it("updates an event via a plain JSON request when there is no cover or list files", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());

    const updated = makeEvent({ title: "New title" });
    axiosPrivate.mockResponse("patch", updated);

    let returned: typeof updated | undefined;
    await act(async () => {
      returned = await result.current({
        eventId: "event-1",
        title: "New title",
      });
    });

    expect(returned).toEqual(updated);

    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/events/event-1");
    expect(call.body).toEqual({ title: "New title" });
    expect(call.body instanceof FormData).toBe(false);
  });

  it("updates an event via multipart FormData when images and files are provided", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());

    const updated = makeEvent({ title: "With images" });
    axiosPrivate.mockResponse("patch", updated);

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current({
        eventId: "event-1",
        title: "With images",
        removeFileIds: ["file-1"],
        images: { files: [file], options: { mode: "original-aspect", sizes: { full: 1200 } } },
        files: { files: [new File(["pdf"], "doc.pdf", { type: "application/pdf" })] },
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.body instanceof FormData).toBe(true);
    const formData = call.body as FormData;
    expect(formData.get("title")).toBe("With images");
    expect(formData.get("removeFileIds")).toBe(JSON.stringify(["file-1"]));
    expect(formData.has("removeImageIds")).toBe(false);
    expect(formData.get("images")).toBeInstanceOf(File);
    expect(formData.get("images.options")).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { full: 1200 } }),
    );
    expect(formData.getAll("files")).toHaveLength(1);
    expect(formData.has("files.options")).toBe(false);
    expect(formData.has("gallery")).toBe(false);
    expect(formData.has("images.files")).toBe(false);
    expect(formData.has("files.files")).toBe(false);
    expect(call.config?.headers).toMatchObject({
      "Content-Type": "multipart/form-data",
    });
  });

  it("replaces the cover via multipart coverFile + coverFile.options", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    const file = new File(["binary"], "cover.png", { type: "image/png" });
    const options = { mode: "original-aspect" as const, sizes: { full: 1200 } };
    await act(async () => {
      await result.current({
        eventId: "event-1",
        removeFileIds: ["old-cover"], coverFile: { file, options },
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/events/event-1");
    const formData = call.body as FormData;
    expect(formData.get("coverFile")).toBeInstanceOf(File);
    expect(formData.get("coverFile.options")).toBe(JSON.stringify(options));
    expect(formData.get("removeFileIds")).toBe(JSON.stringify(["old-cover"]));
    expect(formData.has("cover")).toBe(false);
    expect(formData.has("cover.options")).toBe(false);
    expect(formData.getAll("coverFile")).toHaveLength(1);
  });

  it("leaves empty lists and no cover out of a JSON update", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    await act(async () => {
      await result.current({
        eventId: "event-1",
        title: "T",
        images: { files: [], options: { mode: "original-aspect", sizes: { full: 1200 } } },
        files: { files: [] },
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.body instanceof FormData).toBe(false);
    expect(call.body).toEqual({ title: "T" });
  });

  it("sends removeFileIds alone as a JSON array", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    await act(async () => {
      await result.current({
        eventId: "event-1",
        removeFileIds: ["file-1", "file-2"],
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.body instanceof FormData).toBe(false);
    // A removal asks for the event's files, so the cached copy gets the new list.
    expect(call.body).toEqual({ removeFileIds: ["file-1", "file-2"], include: "files" });
  });

  it("sends include: files with an upload, none on a plain edit, and the caller's include as given", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());
    axiosPrivate.mockResponse("patch", makeEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    const file = new File(["binary"], "photo.png", { type: "image/png" });
    await act(async () => {
      await result.current({
        eventId: "event-1",
        images: { files: [file], options: { mode: "original-aspect", sizes: { full: 1200 } } },
      });
    });
    await act(async () => {
      await result.current({ eventId: "event-1", title: "T" });
    });
    await act(async () => {
      await result.current({ eventId: "event-1", title: "T", include: ["files"] });
    });

    const [upload, plain, asked] = axiosPrivate.calls("patch");
    expect((upload.body as FormData).get("include")).toBe("files");
    expect(plain.body).toEqual({ title: "T" });
    expect(asked.body).toEqual({ title: "T", include: ["files"] });
  });

  it("sends a Date start time as an ISO string", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    await act(async () => {
      await result.current({
        eventId: "event-1",
        startTime: new Date("2024-06-01T10:00:00.000Z"),
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.body).toEqual({ startTime: "2024-06-01T10:00:00.000Z" });
  });

  it("switches a timed event to all-day: the dates as given, the times as `null`", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    await act(async () => {
      await result.current({
        eventId: "event-1",
        startDate: "2026-12-20",
        endDate: "2026-12-21",
        startTime: null,
        endTime: null,
        timezone: null,
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.body).toEqual({
      startDate: "2026-12-20",
      endDate: "2026-12-21",
      startTime: null,
      endTime: null,
      timezone: null,
    });
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());

    axiosPrivate.mockError("patch", 500, { message: "Internal error" });

    await expect(
      result.current({ eventId: "event-1", title: "New title" }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent(), {
      projectId: "",
    });

    await expect(
      result.current({ eventId: "event-1", title: "New title" }),
    ).rejects.toThrow("No projectId available.");
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
  });
});

describe("useUpdateEvent input shape", () => {
  it("throws on an `update` wrapper, before any request", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());

    await expect(
      result.current({ eventId: "event-1", update: { title: "New" } } as any),
    ).rejects.toThrow(
      "[Sublay] useUpdateEvent: pass the changes next to eventId, not inside an `update` object.",
    );
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
  });

  it("keeps eventId out of a JSON body", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    await act(async () => {
      await result.current({ eventId: "event-1", title: "New" });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.body).toMatchObject({ title: "New" });
    expect(call.body).not.toHaveProperty("eventId");
  });

  it("keeps eventId out of a multipart body", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());
    const file = new File(["pdf"], "doc.pdf", { type: "application/pdf" });

    await act(async () => {
      await result.current({ eventId: "event-1", title: "New", files: { files: [file] } });
    });

    const formData = axiosPrivate.calls("patch")[0].body as FormData;
    expect(formData.get("title")).toBe("New");
    expect(formData.has("eventId")).toBe(false);
  });
});

describe("useUpdateEvent with a file and `null` fields", () => {
  it("sends each `null` field as an empty form part, with no throw and no \"null\" text", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    const file = new File(["binary"], "cover.png", { type: "image/png" });
    await act(async () => {
      await result.current({
        eventId: "event-1",
        title: "Kept",
        description: null,
        url: null,
        venueName: null,
        address: null,
        timezone: null,
        capacity: null,
        location: null,
        coverFile: { file, options: { mode: "original-aspect", sizes: { full: 1200 } } },
      });
    });

    const formData = axiosPrivate.calls("patch")[0].body as FormData;
    for (const field of [
      "description",
      "url",
      "venueName",
      "address",
      "timezone",
      "capacity",
      "location",
    ]) {
      expect(formData.get(field)).toBe("");
    }
    expect(formData.get("title")).toBe("Kept");
    expect([...formData.values()]).not.toContain("null");
  });

  it("switches kind with a file: the dates as text, the cleared times as empty parts", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    const file = new File(["binary"], "a.pdf", { type: "application/pdf" });
    await act(async () => {
      await result.current({
        eventId: "event-1",
        startDate: "2026-12-20",
        endDate: "2026-12-21",
        startTime: null,
        endTime: null,
        files: { files: [file] },
      });
    });

    const formData = axiosPrivate.calls("patch")[0].body as FormData;
    expect(formData.get("startDate")).toBe("2026-12-20");
    expect(formData.get("endDate")).toBe("2026-12-21");
    expect(formData.get("startTime")).toBe("");
    expect(formData.get("endTime")).toBe("");
    expect([...formData.values()]).not.toContain("null");
  });

  it("doesn't throw on `capacity: null` with a file", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    const file = new File(["binary"], "a.pdf", { type: "application/pdf" });
    await act(async () => {
      await result.current({
        eventId: "event-1",
        capacity: null,
        files: { files: [file] },
      });
    });

    const formData = axiosPrivate.calls("patch")[0].body as FormData;
    expect(formData.get("capacity")).toBe("");
  });

  it("still sends values as text: numbers, booleans, dates and objects", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateEvent());
    axiosPrivate.mockResponse("patch", makeEvent());

    const file = new File(["binary"], "a.pdf", { type: "application/pdf" });
    await act(async () => {
      await result.current({
        eventId: "event-1",
        capacity: 10,
        allowMaybe: false,
        startTime: new Date("2024-06-01T10:00:00.000Z"),
        location: { latitude: 1, longitude: 2 },
        metadata: { a: 1 },
        files: { files: [file] },
      });
    });

    const formData = axiosPrivate.calls("patch")[0].body as FormData;
    expect(formData.get("capacity")).toBe("10");
    expect(formData.get("allowMaybe")).toBe("false");
    expect(formData.get("startTime")).toBe("2024-06-01T10:00:00.000Z");
    expect(formData.get("location")).toBe(JSON.stringify({ latitude: 1, longitude: 2 }));
    expect(formData.get("metadata")).toBe(JSON.stringify({ a: 1 }));
  });
});
