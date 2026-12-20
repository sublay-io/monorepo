import { deleteFile, fetchFile, refreshFileLinks, uploadFile, uploadImage } from "../src/modules/storage";
import type { File as SublayFile } from "../src/interfaces/File";
import { makeClient } from "./helpers/mockClient";

function formDataToObject(formData: FormData): Record<string, FormDataEntryValue> {
  const obj: Record<string, FormDataEntryValue> = {};
  for (const [key, value] of formData.entries()) {
    obj[key] = value;
  }
  return obj;
}

const FILE = {
  id: "f1",
  userId: "u1",
  entityId: null,
  eventId: null,
  commentId: null,
  chatMessageId: null,
  spaceId: null,
  type: "document" as const,
  originalPath: "https://api.example.com/files/p1/files/f1/doc.pdf",
  originalSize: 1234,
  originalMimeType: "application/pdf",
  position: 0,
  metadata: { originalFilename: "doc.pdf" },
  image: null,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

const IMAGE_FILE = {
  ...FILE,
  id: "f2",
  type: "image" as const,
  originalPath: "https://api.example.com/files/p1/pics/f2/original.webp",
  originalMimeType: "image/webp",
  metadata: {
    originalFilename: "banner.png",
    originalFormat: "png",
    originalDimensions: { width: 2000, height: 1000 },
  },
  image: {
    originalWidth: 2000,
    originalHeight: 1000,
    variants: {
      full: {
        width: 1000,
        height: 500,
        size: 2000,
        format: "webp",
        publicPath: "https://api.example.com/files/p1/pics/f2/full.webp",
      },
    },
    processingStatus: "completed" as const,
    processingError: null,
    format: "webp",
    quality: 80,
    exifStripped: true,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
  },
};

describe("node-sdk storage — uploadFile request shaping", () => {
  it("posts the file, the top-level `pathParts`, the metadata and the acting user", async () => {
    const { client, projectInstance } = makeClient();
    await uploadFile(client, {
      file: new Uint8Array([1, 2, 3]),
      filename: "avatar.png",
      mimeType: "image/png",
      pathParts: ["avatars", "u1"],
      metadata: { source: "upload" },
      actingUserId: "u1",
    });

    expect(projectInstance.post).toHaveBeenCalledTimes(1);
    const [path, formData] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/storage");
    expect(formData).toBeInstanceOf(FormData);

    const fields = formDataToObject(formData as FormData);
    expect(Object.keys(fields).sort()).toEqual(["actingUserId", "file", "metadata", "pathParts"]);
    expect(fields.file).toBeInstanceOf(Blob);
    expect((fields.file as File).name).toBe("avatar.png");
    expect(fields.pathParts).toBe(JSON.stringify(["avatars", "u1"]));
    expect(fields.metadata).toBe(JSON.stringify({ source: "upload" }));
    expect(fields.actingUserId).toBe("u1");
  });

  it("defaults the filename to 'upload' and, without pathParts, sends the file alone", async () => {
    const { client, projectInstance } = makeClient();
    await uploadFile(client, { file: new Uint8Array([1]) });

    const [, formData] = projectInstance.post.mock.calls[0];
    const fields = formDataToObject(formData as FormData);
    expect((fields.file as File).name).toBe("upload");
    expect(Object.keys(fields)).toEqual(["file"]);
  });
});

describe("node-sdk storage — uploadImage request shaping", () => {
  it("sends the file, the top-level `pathParts` and the acting user, never `file.options`", async () => {
    const { client, projectInstance } = makeClient();
    await uploadImage(client, {
      file: new Uint8Array([1, 2, 3]),
      pathParts: ["spaces", "s1", "banner"],
      actingUserId: "u1",
    });

    expect(projectInstance.post).toHaveBeenCalledTimes(1);
    const [path, formData] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/storage/images");
    const fields = formDataToObject(formData as FormData);
    expect(Object.keys(fields).sort()).toEqual(["actingUserId", "file", "pathParts"]);
    expect(fields.file).toBeInstanceOf(Blob);
    expect(fields.pathParts).toBe(JSON.stringify(["spaces", "s1", "banner"]));
    expect(fields.actingUserId).toBe("u1");
  });

  it("sends the file alone when nothing else is given (the project's settings decide processing)", async () => {
    const { client, projectInstance } = makeClient();
    await uploadImage(client, { file: new Uint8Array([1, 2, 3]) });

    const [, formData] = projectInstance.post.mock.calls[0];
    const fields = formDataToObject(formData as FormData);
    expect(Object.keys(fields)).toEqual(["file"]);
  });

  it("sends metadata as its own JSON field", async () => {
    const { client, projectInstance } = makeClient();
    await uploadImage(client, {
      file: new Uint8Array([1]),
      metadata: { label: "cover" },
    });

    const [, formData] = projectInstance.post.mock.calls[0];
    const fields = formDataToObject(formData as FormData);
    expect(Object.keys(fields).sort()).toEqual(["file", "metadata"]);
    expect(fields.metadata).toBe(JSON.stringify({ label: "cover" }));
  });
});

describe("node-sdk storage — fetchFile/deleteFile request shaping", () => {
  it("fetchFile hits /storage/:fileId", async () => {
    const { client, projectInstance } = makeClient();
    await fetchFile(client, { fileId: "f1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/storage/f1", {
      params: { actingUserId: undefined },
    });
  });

  it("fetchFile sends the acting user as ?actingUserId", async () => {
    const { client, projectInstance } = makeClient();
    await fetchFile(client, { fileId: "f1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/storage/f1", {
      params: { actingUserId: "u1" },
    });
  });

  it("refreshFileLinks posts the ids (and the acting user) to /files/links", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.post.mockResolvedValueOnce({ data: { data: [FILE] } });
    const res = await refreshFileLinks(client, { fileIds: ["f1", "f2"], actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/files/links", {
      fileIds: ["f1", "f2"],
      actingUserId: "u1",
    });
    expect(res).toEqual({ data: [FILE] });
  });

  it("deleteFile deletes /storage/:fileId", async () => {
    const { client, projectInstance } = makeClient();
    await deleteFile(client, { fileId: "f1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/storage/f1", {
      params: { actingUserId: "u1" },
    });
  });
});

describe("node-sdk storage — response mapping", () => {
  it("uploadFile returns the File", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.post.mockResolvedValueOnce({ data: FILE });
    const response: SublayFile = await uploadFile(client, {
      file: new Uint8Array([1]),
      pathParts: ["docs"],
    });
    expect(response).toEqual(FILE);
  });

  it("uploadImage returns the File with its image", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.post.mockResolvedValueOnce({ data: IMAGE_FILE });
    const response: SublayFile = await uploadImage(client, { file: new Uint8Array([1]) });
    expect(response).toEqual(IMAGE_FILE);
  });

  it("fetchFile returns the File", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.get.mockResolvedValueOnce({ data: IMAGE_FILE });
    const response: SublayFile = await fetchFile(client, { fileId: "f2" });
    expect(response).toEqual(IMAGE_FILE);
  });

  it("deleteFile resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(deleteFile(client, { fileId: "f1" })).resolves.toBeUndefined();
  });
});
