import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks } from "../../test-utils";
import useUploadImage from "./useUploadImage";
import type { File as SublayFile } from "../../interfaces/models/File";

afterEach(() => {
  resetAxiosMocks();
});

function makeImageResponse(overrides: Partial<SublayFile> = {}): SublayFile {
  return {
    id: "file-1",
    userId: "user-1",
    entityId: null,
    eventId: null,
    commentId: null,
    chatMessageId: null,
    spaceId: null,
    type: "image",
    originalPath: "/files/original.webp",
    originalSize: 4096,
    originalMimeType: "image/png",
    position: 0,
    metadata: { originalFilename: "photo.png", originalFormat: "png", originalDimensions: { width: 800, height: 600 } },
    image: {
      originalWidth: 1080,
      originalHeight: 1080,
      variants: {
        thumbnail: {
          publicPath: "/files/thumbnail.webp",
          width: 100,
          height: 100,
          size: 512,
          format: "webp",
        },
      },
      processingStatus: "completed",
      processingError: null,
      format: "webp",
      quality: 85,
      exifStripped: true,
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: "2024-01-01T00:00:00.000Z",
    },
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("useUploadImage", () => {
  it("uploads the image alone: no `file.options`, no processing fields", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());

    const response = makeImageResponse();
    axiosPrivate.mockResponse("post", response);

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    let returned: SublayFile | undefined;
    await act(async () => {
      returned = await result.current.uploadImage({ file });
    });

    expect(returned).toEqual(response);
    expect(result.current.uploading).toBe(false);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/storage/images");
    expect(call.body instanceof FormData).toBe(true);
    const formData = call.body as FormData;
    // The project's settings decide how the image is processed, so the
    // request carries only the file.
    expect([...formData.keys()]).toEqual(["file"]);
    expect(call.config?.headers).toMatchObject({ "Content-Type": "multipart/form-data" });
  });

  it("sends `pathParts` as its own top-level JSON field", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());

    axiosPrivate.mockResponse("post", makeImageResponse());

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current.uploadImage({ file, pathParts: ["pics", "2026"] });
    });

    const [call] = axiosPrivate.calls("post");
    const formData = call.body as FormData;
    expect([...formData.keys()]).toEqual(["file", "pathParts"]);
    expect(formData.get("pathParts")).toBe(JSON.stringify(["pics", "2026"]));
  });

  it("sends exactly the file, `pathParts` and `metadata` fields", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());

    axiosPrivate.mockResponse("post", makeImageResponse());

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current.uploadImage({
        file,
        pathParts: ["pics"],
        metadata: { label: "cover" },
        onProgress: () => {},
      });
    });

    const [call] = axiosPrivate.calls("post");
    const formData = call.body as FormData;
    expect([...formData.keys()]).toEqual(["file", "pathParts", "metadata"]);
    expect(formData.get("metadata")).toBe(JSON.stringify({ label: "cover" }));
    expect(formData.has("file.options")).toBe(false);
  });

  it("uploads a React Native-shaped file object", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());
    const appendSpy = vi.spyOn(FormData.prototype, "append");

    axiosPrivate.mockResponse("post", makeImageResponse());

    await act(async () => {
      await result.current.uploadImage({
        file: { uri: "file:///photo.jpg", name: "photo.jpg" },
      });
    });

    expect(appendSpy).toHaveBeenCalledWith("file", {
      uri: "file:///photo.jpg",
      type: "image/jpeg",
      name: "photo.jpg",
    });
    appendSpy.mockRestore();
  });

  it("tracks upload progress via onUploadProgress and resets after completion", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());

    axiosPrivate.mockResponse("post", makeImageResponse());

    const file = new File(["binary"], "photo.png", { type: "image/png" });
    const onProgress = vi.fn();

    let uploadPromise!: Promise<SublayFile>;
    act(() => {
      uploadPromise = result.current.uploadImage({ file, onProgress });
    });

    expect(result.current.uploading).toBe(true);

    const [call] = axiosPrivate.calls("post");
    act(() => {
      call.config?.onUploadProgress?.({ loaded: 50, total: 100 } as any);
    });

    expect(result.current.progress).toBe(50);
    expect(onProgress).toHaveBeenCalledWith(50);
    // The callback is the call's own; nothing but the file is sent.
    expect([...(call.body as FormData).keys()]).toEqual(["file"]);

    await act(async () => {
      await uploadPromise;
    });

    expect(result.current.uploading).toBe(false);
    expect(result.current.progress).toBe(0);
  });

  it("resets uploading to false when the request fails", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());

    axiosPrivate.mockError("post", 500, { message: "Internal error" });

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    await expect(result.current.uploadImage({ file })).rejects.toMatchObject({ status: 500 });

    await waitFor(() => expect(result.current.uploading).toBe(false));
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage(), {
      projectId: "",
    });

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    await expect(result.current.uploadImage({ file })).rejects.toThrow(
      "No projectId available.",
    );
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });

  it("throws before making a request when no file is provided", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());

    await expect(result.current.uploadImage({ file: null as any })).rejects.toThrow(
      "No file provided.",
    );
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });

  it("throws before making a request when pathParts isn't an array", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUploadImage());

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    await expect(
      result.current.uploadImage({ file, pathParts: "pics" as any }),
    ).rejects.toThrow("Invalid arguments. pathParts must be an array.");
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });
});
