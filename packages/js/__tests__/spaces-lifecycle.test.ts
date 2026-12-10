import {
  checkSlugAvailability,
  createSpace,
  deleteSpace,
  fetchManySpaces,
  fetchMutualSpaces,
  fetchSpace,
  fetchSpaceBreadcrumb,
  fetchSpaceByShortId,
  fetchSpaceBySlug,
  fetchMySpaces,
  updateSpace,
} from "../src/modules/spaces";
import { formDataToObject, makeClient } from "./helpers/client";

describe("js-sdk spaces (lifecycle) — request shaping", () => {
  it("createSpace posts the full body to /spaces as JSON when there is no avatar/banner", async () => {
    const { client, projectInstance } = makeClient();
    const data = { name: "My Space", slug: "my-space" };
    await createSpace(client, data);
    expect(projectInstance.post).toHaveBeenCalledWith("/spaces", data);
  });

  it("createSpace sends multipart/FormData when an avatar image is present", async () => {
    const { client, projectInstance } = makeClient();
    const file = new File(["avatar-bytes"], "avatar.png", {
      type: "image/png",
    });
    await createSpace(client, {
      name: "My Space",
      avatarFile: {
        file,
        options: { mode: "original-aspect", sizes: { thumbnail: 200 } },
      },
    });

    expect(projectInstance.post).toHaveBeenCalledTimes(1);
    const [path, body] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/spaces");
    expect(body).toBeInstanceOf(FormData);

    const obj = formDataToObject(body as FormData);
    expect(obj.name).toBe("My Space");
    expect(obj.avatarFile).toBeInstanceOf(File);
    expect((obj.avatarFile as File).name).toBe("avatar.png");
    expect(obj["avatarFile.options"]).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { thumbnail: 200 } })
    );
    expect(obj).not.toHaveProperty("bannerFile");
  });

  it("createSpace leaves a null field out of the multipart body (null there means none)", async () => {
    const { client, projectInstance } = makeClient();
    await createSpace(client, {
      name: "My Space",
      description: null,
      parentSpaceId: null,
      avatarFile: {
        file: new File(["a"], "a.png", { type: "image/png" }),
        options: { mode: "original-aspect", sizes: { thumbnail: 200 } },
      },
    });
    const obj = formDataToObject(projectInstance.post.mock.calls[0][1] as FormData);
    expect(obj.name).toBe("My Space");
    expect(obj).not.toHaveProperty("description");
    expect(obj).not.toHaveProperty("parentSpaceId");
  });

  it("updateSpace sends a null field together with a file as an empty form part", async () => {
    const { client, projectInstance } = makeClient();
    await updateSpace(client, {
      spaceId: "s1",
      description: null,
      slug: null,
      avatarFile: {
        file: new File(["a"], "a.png", { type: "image/png" }),
        options: { mode: "original-aspect", sizes: { thumbnail: 200 } },
      },
    });
    const [path, body] = projectInstance.patch.mock.calls[0];
    expect(path).toBe("/spaces/s1");
    const obj = formDataToObject(body as FormData);
    expect(obj.description).toBe("");
    expect(obj.slug).toBe("");
  });

  it("createSpace (JSON) leaves out a null field", async () => {
    const { client, projectInstance } = makeClient();
    await createSpace(client, {
      name: "My Space",
      description: null,
      parentSpaceId: null,
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/spaces", { name: "My Space" });
  });

  it("createSpace sends multipart/FormData when a banner image is present", async () => {
    const { client, projectInstance } = makeClient();
    const file = new File(["banner-bytes"], "banner.png", {
      type: "image/png",
    });
    await createSpace(client, {
      name: "My Space",
      bannerFile: {
        file,
        options: { mode: "original-aspect", sizes: { full: 1000 } },
      },
    });

    const [path, body] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/spaces");
    expect(body).toBeInstanceOf(FormData);

    const obj = formDataToObject(body as FormData);
    expect(obj.bannerFile).toBeInstanceOf(File);
    expect((obj.bannerFile as File).name).toBe("banner.png");
    expect(obj["bannerFile.options"]).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { full: 1000 } })
    );
    expect(obj).not.toHaveProperty("avatarFile");
  });

  it("createSpace sends both avatarFile and bannerFile together, with metadata JSON-stringified", async () => {
    const { client, projectInstance } = makeClient();
    const avatarFile = new File(["a"], "avatar.png", { type: "image/png" });
    const bannerFile = new File(["b"], "banner.png", { type: "image/png" });
    await createSpace(client, {
      name: "My Space",
      metadata: { category: "tech" },
      avatarFile: {
        file: avatarFile,
        options: { mode: "original-aspect", sizes: { thumbnail: 200 } },
      },
      bannerFile: {
        file: bannerFile,
        options: { mode: "original-aspect", sizes: { full: 1000 } },
      },
    });

    const [, body] = projectInstance.post.mock.calls[0];
    const obj = formDataToObject(body as FormData);
    expect((obj.avatarFile as File).name).toBe("avatar.png");
    expect((obj.bannerFile as File).name).toBe("banner.png");
    expect(obj.metadata).toBe(JSON.stringify({ category: "tech" }));
  });

  it("createSpace falls back to a generic filename when the avatar Blob has no name", async () => {
    const { client, projectInstance } = makeClient();
    const blob = new Blob(["raw-bytes"], { type: "image/png" });
    await createSpace(client, {
      name: "My Space",
      avatarFile: {
        file: blob,
        options: { mode: "original-aspect", sizes: { thumbnail: 200 } },
      },
    });

    const [, body] = projectInstance.post.mock.calls[0];
    const formData = body as FormData;
    const entries = formData.getAll("avatarFile");
    expect(entries).toHaveLength(1);
    expect((entries[0] as File).name).toBe("avatar");
  });

  it("fetchManySpaces gets /spaces with the full query as params", async () => {
    const { client, projectInstance } = makeClient();
    const query = { sortBy: "createdAt" as const, page: 1 };
    await fetchManySpaces(client, query);
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces", {
      params: query,
    });
  });

  it("fetchSpace strips spaceId into the path with no params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpace(client, { spaceId: "s1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/s1", {
      params: undefined,
    });
  });

  it("fetchSpace forwards include=files as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpace(client, { spaceId: "s1", include: ["files"] });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/s1", {
      params: { include: "files" },
    });
  });

  it("fetchSpaceByShortId gets /spaces/by-short-id with the full data as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpaceByShortId(client, { shortId: "sh1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/by-short-id", {
      params: { shortId: "sh1" },
    });
  });

  it("fetchSpaceBySlug gets /spaces/by-slug with the full data as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpaceBySlug(client, { slug: "my-space" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/by-slug", {
      params: { slug: "my-space" },
    });
  });

  it("checkSlugAvailability gets /spaces/check-slug with the full data as params", async () => {
    const { client, projectInstance } = makeClient();
    await checkSlugAvailability(client, { slug: "my-space" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/check-slug", {
      params: { slug: "my-space" },
    });
  });

  it("fetchMySpaces gets /spaces/mine with the full data as params (no userId — actor derived from token)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMySpaces(client, { role: "admin", page: 1 });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/mine", {
      params: { role: "admin", page: 1 },
    });
  });

  it("fetchMySpaces forwards query, searchFields, sortBy and sortDir", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMySpaces(client, {
      query: "design",
      searchFields: "name",
      sortBy: "members",
      sortDir: "asc",
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/mine", {
      params: { query: "design", searchFields: "name", sortBy: "members", sortDir: "asc" },
    });
  });

  it("fetchMySpaces forwards parentSpaceId, a space id, \"none\" or \"any\" as given", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMySpaces(client, { parentSpaceId: "s1" });
    await fetchMySpaces(client, { parentSpaceId: "none" });
    await fetchMySpaces(client, { parentSpaceId: "any" });
    expect(projectInstance.get).toHaveBeenNthCalledWith(3, "/spaces/mine", {
      params: { parentSpaceId: "any" },
    });
    expect(projectInstance.get).toHaveBeenNthCalledWith(1, "/spaces/mine", {
      params: { parentSpaceId: "s1" },
    });
    expect(projectInstance.get).toHaveBeenNthCalledWith(2, "/spaces/mine", {
      params: { parentSpaceId: "none" },
    });
  });

  it("fetchSpaceBreadcrumb hits the breadcrumb route with only `include` as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpaceBreadcrumb(client, { spaceId: "s1", include: "files" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/spaces/s1/breadcrumb",
      { params: { include: "files" } }
    );
  });

  it("fetchMutualSpaces puts the OTHER user's id in the path and the rest as params (no actingUserId — actor derived from token)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMutualSpaces(client, { userId: "target1", page: 1, limit: 10 });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/spaces/mutual/target1",
      { params: { page: 1, limit: 10 } }
    );
  });

  it("updateSpace strips spaceId into the path and patches the rest as JSON when there is no avatar/banner", async () => {
    const { client, projectInstance } = makeClient();
    await updateSpace(client, { spaceId: "s1", name: "New name" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/spaces/s1", {
      name: "New name",
    });
    const [, body] = projectInstance.patch.mock.calls[0];
    expect(body).not.toBeInstanceOf(FormData);
  });

  it("updateSpace sends removeFileIds (and requireJoinApproval) as JSON when there are no files", async () => {
    const { client, projectInstance } = makeClient();
    await updateSpace(client, {
      spaceId: "s1",
      requireJoinApproval: true,
      removeFileIds: ["11111111-1111-4111-8111-111111111111"],
    });
    expect(projectInstance.patch).toHaveBeenCalledWith("/spaces/s1", {
      requireJoinApproval: true,
      removeFileIds: ["11111111-1111-4111-8111-111111111111"],
    });
  });

  it("updateSpace sends removeFileIds as a JSON string next to an upload", async () => {
    const { client, projectInstance } = makeClient();
    await updateSpace(client, {
      spaceId: "s1",
      removeFileIds: ["11111111-1111-4111-8111-111111111111"],
      avatarFile: {
        file: new File(["a"], "a.png", { type: "image/png" }),
        options: { mode: "original-aspect", sizes: { thumbnail: 200 } },
      },
    });
    const [, body] = projectInstance.patch.mock.calls[0];
    const formData = body as FormData;
    expect([...formData.keys()].sort()).toEqual(
      ["avatarFile", "avatarFile.options", "removeFileIds"],
    );
    expect(formData.get("removeFileIds")).toBe(JSON.stringify(["11111111-1111-4111-8111-111111111111"]));
  });

  it("updateSpace sends multipart/FormData with avatarFile + avatarFile.options when an avatar is attached", async () => {
    const { client, projectInstance } = makeClient();
    const file = new File(["avatar-bytes"], "newavatar.png", {
      type: "image/png",
    });
    await updateSpace(client, {
      spaceId: "s1",
      name: "New name",
      avatarFile: {
        file,
        options: { mode: "original-aspect", sizes: { thumbnail: 200 } },
      },
    });

    const [path, body] = projectInstance.patch.mock.calls[0];
    expect(path).toBe("/spaces/s1");
    expect(body).toBeInstanceOf(FormData);

    const obj = formDataToObject(body as FormData);
    expect(obj.name).toBe("New name");
    expect(obj.avatarFile).toBeInstanceOf(File);
    expect((obj.avatarFile as File).name).toBe("newavatar.png");
    expect(obj["avatarFile.options"]).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { thumbnail: 200 } })
    );
  });

  it("updateSpace sends multipart/FormData with bannerFile + bannerFile.options when a banner is attached", async () => {
    const { client, projectInstance } = makeClient();
    const file = new File(["banner-bytes"], "newbanner.png", {
      type: "image/png",
    });
    await updateSpace(client, {
      spaceId: "s1",
      bannerFile: {
        file,
        options: { mode: "original-aspect", sizes: { full: 1000 } },
      },
    });

    const [, body] = projectInstance.patch.mock.calls[0];
    expect(body).toBeInstanceOf(FormData);

    const obj = formDataToObject(body as FormData);
    expect(obj.bannerFile).toBeInstanceOf(File);
    expect((obj.bannerFile as File).name).toBe("newbanner.png");
    expect(obj["bannerFile.options"]).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { full: 1000 } })
    );
  });

  it("deleteSpace deletes /spaces/:spaceId", async () => {
    const { client, projectInstance } = makeClient();
    await deleteSpace(client, { spaceId: "s1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/spaces/s1");
  });
});

describe("js-sdk spaces (lifecycle) — response mapping", () => {
  it("createSpace returns the created Space (JSON path)", async () => {
    const { client, projectInstance } = makeClient();
    const space = { id: "s1", name: "My Space" };
    projectInstance.post.mockResolvedValueOnce({ data: space });

    const result = await createSpace(client, { name: "My Space" });

    expect(result).toEqual(space);
  });

  it("createSpace returns the created Space (multipart path)", async () => {
    const { client, projectInstance } = makeClient();
    const space = { id: "s1", name: "My Space", avatarFileId: "img1" };
    projectInstance.post.mockResolvedValueOnce({ data: space });
    const file = new File(["x"], "avatar.png", { type: "image/png" });

    const result = await createSpace(client, {
      name: "My Space",
      avatarFile: { file, options: { mode: "original-aspect", sizes: {} } },
    });

    expect(result).toEqual(space);
  });

  it("fetchManySpaces returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [{ id: "s1" }],
      pagination: {
        page: 1,
        pageSize: 20,
        totalPages: 1,
        totalItems: 1,
        hasMore: false,
      },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchManySpaces(client, {});

    expect(result).toEqual(envelope);
  });

  it("fetchSpace returns the SpaceDetailed", async () => {
    const { client, projectInstance } = makeClient();
    const space = { id: "s1", parentSpace: null, childSpaces: [] };
    projectInstance.get.mockResolvedValueOnce({ data: space });

    const result = await fetchSpace(client, { spaceId: "s1" });

    expect(result).toEqual(space);
  });

  it("fetchSpaceByShortId returns the SpaceDetailed", async () => {
    const { client, projectInstance } = makeClient();
    const space = { id: "s1", shortId: "sh1" };
    projectInstance.get.mockResolvedValueOnce({ data: space });

    const result = await fetchSpaceByShortId(client, { shortId: "sh1" });

    expect(result).toEqual(space);
  });

  it("fetchSpaceBySlug returns the SpaceDetailed", async () => {
    const { client, projectInstance } = makeClient();
    const space = { id: "s1", slug: "my-space" };
    projectInstance.get.mockResolvedValueOnce({ data: space });

    const result = await fetchSpaceBySlug(client, { slug: "my-space" });

    expect(result).toEqual(space);
  });

  it("checkSlugAvailability returns the availability wrapper", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.get.mockResolvedValueOnce({ data: { available: false } });

    const result = await checkSlugAvailability(client, { slug: "my-space" });

    expect(result).toEqual({ available: false });
  });

  it("fetchMySpaces returns the full MySpacesResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [
        {
          space: { id: "s1" },
          membership: {
            membershipId: "m1",
            role: "member",
            status: "active",
            joinedAt: "now",
          },
        },
      ],
      pagination: {
        page: 1,
        pageSize: 20,
        totalPages: 1,
        totalItems: 1,
        hasMore: false,
      },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchMySpaces(client, {});

    expect(result).toEqual(envelope);
  });

  it("fetchSpaceBreadcrumb returns the SpaceBreadcrumb", async () => {
    const { client, projectInstance } = makeClient();
    const breadcrumb = {
      breadcrumb: [
        { hidden: true },
        {
          id: "s1",
          shortId: "sh1",
          name: "Child",
          slug: null,
          avatarFileId: null,
          visibility: "public",
          parentSpaceId: "s0",
          depth: 1,
          hidden: false,
        },
      ],
      depth: 1,
    };
    projectInstance.get.mockResolvedValueOnce({ data: breadcrumb });

    const result = await fetchSpaceBreadcrumb(client, { spaceId: "s1" });

    expect(result).toEqual(breadcrumb);
  });

  it("fetchMutualSpaces returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [{ id: "s3" }],
      pagination: {
        page: 1,
        pageSize: 20,
        totalPages: 1,
        totalItems: 1,
        hasMore: false,
      },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchMutualSpaces(client, { userId: "target1" });

    expect(result).toEqual(envelope);
  });

  it("updateSpace returns the updated Space (JSON path)", async () => {
    const { client, projectInstance } = makeClient();
    const space = { id: "s1", name: "New name" };
    projectInstance.patch.mockResolvedValueOnce({ data: space });

    const result = await updateSpace(client, {
      spaceId: "s1",
      name: "New name",
    });

    expect(result).toEqual(space);
  });

  it("updateSpace returns the updated Space (multipart path)", async () => {
    const { client, projectInstance } = makeClient();
    const space = { id: "s1", avatarFileId: "img2" };
    projectInstance.patch.mockResolvedValueOnce({ data: space });
    const file = new File(["x"], "newavatar.png", { type: "image/png" });

    const result = await updateSpace(client, {
      spaceId: "s1",
      avatarFile: { file, options: { mode: "original-aspect", sizes: {} } },
    });

    expect(result).toEqual(space);
  });

  it("deleteSpace resolves with nothing (204)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: "", status: 204 });

    const response = await deleteSpace(client, { spaceId: "s1" });

    expect(response).toBeUndefined();
  });
});
