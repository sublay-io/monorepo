import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeEntity } from "../../test-utils";
import useCreateEntity from "./useCreateEntity";

afterEach(() => {
  resetAxiosMocks();
});

describe("useCreateEntity", () => {
  it("creates an entity via a plain JSON request when there are no files/images", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEntity());

    const created = makeEntity({ title: "Hello" });
    axiosPrivate.mockResponse("post", created, 201);

    let returned: typeof created | undefined;
    await act(async () => {
      returned = await result.current({ title: "Hello" });
    });

    expect(returned).toEqual(created);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/entities");
    expect(call.body).toMatchObject({ title: "Hello" });
    expect(call.body instanceof FormData).toBe(false);
  });

  it("creates an entity via multipart FormData when images are provided", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEntity());

    const created = makeEntity({ title: "With image" });
    axiosPrivate.mockResponse("post", created, 201);

    const file = new File(["binary"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current({
        title: "With image",
        images: {
          files: [file],
          options: { mode: "original-aspect", sizes: { full: 1080 } },
        },
      });
    });

    const [call] = axiosPrivate.calls("post");
    expect(call.body instanceof FormData).toBe(true);
    const formData = call.body as FormData;
    expect(formData.get("title")).toBe("With image");
    expect(formData.get("images")).toBeInstanceOf(File);
    expect(formData.has("images.files")).toBe(false);
    expect(formData.get("images.options")).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { full: 1080 } }),
    );
    expect(call.config?.headers).toMatchObject({
      "Content-Type": "multipart/form-data",
    });
  });

  it("sends raw files as `files` with optional `files.options`", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEntity());
    axiosPrivate.mockResponse("post", makeEntity(), 201);
    axiosPrivate.mockResponse("post", makeEntity(), 201);

    const doc = new File(["pdf"], "doc.pdf", { type: "application/pdf" });
    await act(async () => {
      await result.current({ title: "Doc", files: { files: [doc, doc] } });
    });
    await act(async () => {
      await result.current({
        title: "Doc",
        files: { files: [doc], options: { pathParts: ["docs"] } },
      });
    });

    const [plain, withOptions] = axiosPrivate.calls("post");
    const first = plain.body as FormData;
    expect(first.getAll("files")).toHaveLength(2);
    expect(first.has("files.options")).toBe(false);
    expect(first.has("files.files")).toBe(false);
    expect((withOptions.body as FormData).get("files.options")).toBe(
      JSON.stringify({ pathParts: ["docs"] }),
    );
  });

  it("leaves `null` fields out, JSON and multipart", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEntity());
    axiosPrivate.mockResponse("post", makeEntity(), 201);
    axiosPrivate.mockResponse("post", makeEntity(), 201);

    await act(async () => {
      await result.current({
        title: "Plain",
        sourceId: null,
        foreignId: null,
        spaceId: null,
        content: null,
        location: null,
      } as any);
    });
    await act(async () => {
      await result.current({
        title: "With image",
        sourceId: null,
        foreignId: null,
        spaceId: null,
        content: null,
        location: null,
        images: {
          files: [new File(["b"], "p.png", { type: "image/png" })],
          options: { mode: "original-aspect", sizes: { full: 1080 } },
        },
      } as any);
    });

    const [json, multipart] = axiosPrivate.calls("post");
    for (const field of ["sourceId", "foreignId", "spaceId", "content", "location"]) {
      expect(json.body).not.toHaveProperty(field);
      expect((multipart.body as FormData).has(field)).toBe(false);
    }
    expect(json.body).toMatchObject({ title: "Plain" });
    expect((multipart.body as FormData).get("title")).toBe("With image");
    expect([...(multipart.body as FormData).values()]).not.toContain("null");
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEntity());

    axiosPrivate.mockError("post", 500, { message: "Internal error" });

    await expect(result.current({ title: "Hello" })).rejects.toMatchObject({
      status: 500,
    });
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEntity(), {
      projectId: "",
    });

    await expect(result.current({ title: "Hello" })).rejects.toThrow(
      "No projectId available.",
    );
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });
});
