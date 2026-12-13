import {
  addReaction,
  createEntity,
  deleteEntity,
  fetchDeletedEntities,
  fetchDrafts,
  fetchEntity,
  fetchEntityByForeignId,
  fetchOrCreateEntityByForeignId,
  fetchEntityByShortId,
  fetchManyEntities,
  fetchReactions,
  fetchMyReaction,
  publishDraft,
  removeReaction,
  restoreEntity,
  updateEntity,
} from "../src/modules/entities";
import { makeClient } from "./helpers/client";

const imageOptions = { mode: "original-aspect" as const, sizes: { full: 1000 } };

describe("js-sdk entities — request shaping", () => {
  it("createEntity posts the full body to /entities (no implicit actor)", async () => {
    const { client, projectInstance } = makeClient();
    const data = {
      title: "x",
      content: "hello world",
      keywords: ["a", "b"],
    };
    await createEntity(client, data);
    expect(projectInstance.post).toHaveBeenCalledWith("/entities", data);
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toHaveProperty("userId");
  });

  it("fetchEntity strips entityId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntity(client, {
      entityId: "e1",
      include: "user",
      spaceReputation: { spaceId: "none" },
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/e1", {
      params: { include: "user", spaceReputationId: "none" },
    });
  });

  it("fetchEntityByForeignId gets /entities/by-foreign-id with its declared params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntityByForeignId(client, {
      foreignId: "f1",
      include: "user",
    });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/entities/by-foreign-id",
      {
        params: { foreignId: "f1", include: "user" },
      }
    );
  });

  it("fetchEntityByForeignId does not forward an untyped createIfNotFound", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntityByForeignId(client, {
      foreignId: "f1",
      createIfNotFound: true,
    } as any);
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("createIfNotFound");
    expect(config.params.foreignId).toBe("f1");
  });

  it("fetchOrCreateEntityByForeignId sends createIfNotFound=true with the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchOrCreateEntityByForeignId(client, {
      foreignId: "f1",
      include: ["user", "space"],
    });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/entities/by-foreign-id",
      {
        params: { foreignId: "f1", include: "user,space", createIfNotFound: true },
      }
    );
  });

  it("fetchOrCreateEntityByForeignId reports created: true on 201", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", foreignId: "f1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity, status: 201 });
    await expect(
      fetchOrCreateEntityByForeignId(client, { foreignId: "f1" })
    ).resolves.toEqual({ entity, created: true });
  });

  it("fetchOrCreateEntityByForeignId reports created: false on 200", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", foreignId: "f1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity, status: 200 });
    await expect(
      fetchOrCreateEntityByForeignId(client, { foreignId: "f1" })
    ).resolves.toEqual({ entity, created: false });
  });

  it("fetchEntityByShortId gets /entities/by-short-id with the full data as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntityByShortId(client, { shortId: "s1", include: "space" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/entities/by-short-id",
      {
        params: { shortId: "s1", include: "space" },
      }
    );
  });

  it("fetchManyEntities gets /entities with the full query as params, including userId as a genuine author filter", async () => {
    const { client, projectInstance } = makeClient();
    const query = {
      sortBy: "hot" as const,
      page: 1,
      limit: 20,
      userId: "author-1",
    };
    await fetchManyEntities(client, query);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities", {
      params: query,
    });
  });

  it("fetchManyEntities forwards blockedFilter into the query params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEntities(client, {
      blockedFilter: "include-outbound-blocked",
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).toEqual(
      expect.objectContaining({ blockedFilter: "include-outbound-blocked" })
    );
  });

  it("fetchManyEntities serializes keywordsFilters as a raw nested params object", async () => {
    const { client, projectInstance } = makeClient();
    const data = {
      keywordsFilters: { includes: ["nodejs"], doesNotInclude: ["spam"] },
      limit: 10,
    };
    await fetchManyEntities(client, data);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities", {
      params: data,
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params.keywordsFilters).toEqual({
      includes: ["nodejs"],
      doesNotInclude: ["spam"],
    });
  });

  it("fetchManyEntities serializes metadataFilters as a raw nested params object", async () => {
    const { client, projectInstance } = makeClient();
    const data = {
      metadataFilters: {
        exists: ["category"],
        includesAny: [{ featured: true }],
      },
      sortBy: "top" as const,
    };
    await fetchManyEntities(client, data);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities", {
      params: data,
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params.metadataFilters).toEqual({
      exists: ["category"],
      includesAny: [{ featured: true }],
    });
  });

  it("fetchManyEntities serializes locationFilters and titleFilters as raw nested params objects", async () => {
    const { client, projectInstance } = makeClient();
    const data = {
      locationFilters: { latitude: "40.0", longitude: "-73.0", radius: "10" },
      titleFilters: { hasTitle: true, includes: "hello" },
    };
    await fetchManyEntities(client, data);
    // The boolean flag goes out as the "true" the API takes.
    expect(projectInstance.get).toHaveBeenCalledWith("/entities", {
      params: {
        ...data,
        titleFilters: { hasTitle: "true", includes: "hello" },
      },
    });
  });

  it("updateEntity strips entityId into the path and patches the rest (no userId)", async () => {
    const { client, projectInstance } = makeClient();
    await updateEntity(client, { entityId: "e1", title: "new" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/entities/e1", {
      title: "new",
    });
  });

  it("createEntity sends images and files as multipart, leaving null fields out", async () => {
    const { client, projectInstance } = makeClient();
    const photo = new File(["a"], "p.png", { type: "image/png" });
    const doc = new File(["b"], "d.pdf", { type: "application/pdf" });
    await createEntity(client, {
      title: "x",
      sourceId: null,
      keywords: ["a"],
      images: { files: [photo], options: imageOptions },
      files: { files: [doc], options: { pathParts: ["docs"] } },
    });
    const [path, body] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/entities");
    const form = body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("title")).toBe("x");
    expect(form.has("sourceId")).toBe(false);
    expect(form.get("keywords")).toBe(JSON.stringify(["a"]));
    expect((form.get("images") as File).name).toBe("p.png");
    expect(form.get("images.options")).toBe(JSON.stringify(imageOptions));
    expect((form.get("files") as File).name).toBe("d.pdf");
    expect(form.get("files.options")).toBe(JSON.stringify({ pathParts: ["docs"] }));
    expect(form.has("images.files")).toBe(false);
    expect(form.has("files.files")).toBe(false);
  });

  it("updateEntity uploads as multipart with removeFileIds as a JSON string", async () => {
    const { client, projectInstance } = makeClient();
    const photo = new File(["a"], "p.png", { type: "image/png" });
    await updateEntity(client, {
      entityId: "e1",
      title: "new",
      removeFileIds: ["f1"],
      images: { files: [photo], options: imageOptions },
    });
    const [path, body] = projectInstance.patch.mock.calls[0];
    expect(path).toBe("/entities/e1");
    const form = body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("title")).toBe("new");
    expect(form.get("removeFileIds")).toBe(JSON.stringify(["f1"]));
    expect(form.getAll("images")).toHaveLength(1);
    expect(form.has("files")).toBe(false);
  });

  it("updateEntity sends include in the body: as given in JSON, comma-joined in multipart", async () => {
    const { client, projectInstance } = makeClient();
    await updateEntity(client, { entityId: "e1", title: "t", include: ["files"] });
    expect(projectInstance.patch).toHaveBeenCalledWith("/entities/e1", {
      title: "t",
      include: ["files"],
    });
    await updateEntity(client, {
      entityId: "e1",
      include: ["files"],
      files: { files: [new File(["b"], "d.pdf", { type: "application/pdf" })] },
    });
    const [, body] = projectInstance.patch.mock.calls[1];
    // One `include` field holding exactly "files" (never a JSON array string).
    expect((body as FormData).getAll("include")).toEqual(["files"]);
  });

  it("updateEntity sends removeFileIds alone as JSON", async () => {
    const { client, projectInstance } = makeClient();
    await updateEntity(client, { entityId: "e1", removeFileIds: ["f1"], files: { files: [] } });
    expect(projectInstance.patch).toHaveBeenCalledWith("/entities/e1", {
      removeFileIds: ["f1"],
    });
  });

  it("deleteEntity deletes /entities/:entityId with no body/params", async () => {
    const { client, projectInstance } = makeClient();
    await deleteEntity(client, { entityId: "e1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/entities/e1");
  });

  it("fetchDrafts gets /entities/drafts with the full data as params (no implicit actor)", async () => {
    const { client, projectInstance } = makeClient();
    const data = { page: 2, limit: 5, spaceId: "sp1" };
    await fetchDrafts(client, data);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/drafts", {
      params: data,
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("userId");
  });

  it("publishDraft posts the publish route with only `include` in the body", async () => {
    const { client, projectInstance } = makeClient();
    await publishDraft(client, { entityId: "e1", include: ["files"] });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/entities/e1/publish",
      { include: ["files"] }
    );
  });

  it("restoreEntity posts the restore route with only `include` in the body", async () => {
    const { client, projectInstance } = makeClient();
    await restoreEntity(client, { entityId: "e1", include: ["files"] });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/entities/e1/restore",
      { include: ["files"] }
    );
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toHaveProperty("actingUserId");
  });

  it("fetchDeletedEntities gets /entities/deleted with the full data as params (no implicit actor)", async () => {
    const { client, projectInstance } = makeClient();
    const data = { page: 2, limit: 5 };
    await fetchDeletedEntities(client, data);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/deleted", {
      params: data,
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("userId");
    expect(config.params).not.toHaveProperty("actingUserId");
  });

  it("fetchDeletedEntities works with no arguments and joins an include array", async () => {
    const { client, projectInstance } = makeClient();
    await fetchDeletedEntities(client);
    await fetchDeletedEntities(client, { include: ["user", "space"] });
    expect(projectInstance.get.mock.calls[0][0]).toBe("/entities/deleted");
    expect(projectInstance.get.mock.calls[1][1].params.include).toBe("user,space");
  });

  it("entity fetchers forward topCommentsLimit / topCommentsSortByReaction", async () => {
    const { client, projectInstance } = makeClient();
    const top = { include: "topComments" as const, topCommentsLimit: 3, topCommentsSortByReaction: "love" as const };
    await fetchEntity(client, { entityId: "e1", ...top });
    await fetchEntityByShortId(client, { shortId: "s1", ...top });
    await fetchEntityByForeignId(client, { foreignId: "f1", ...top });
    await fetchManyEntities(client, { ...top });
    for (const [, config] of projectInstance.get.mock.calls) {
      expect(config.params).toMatchObject(top);
    }
  });

  it("fetchDrafts joins an include array into a comma string", async () => {
    const { client, projectInstance } = makeClient();
    await fetchDrafts(client, { include: ["user", "files"] });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params.include).toBe("user,files");
  });

  it("addReaction posts only reactionType to /entities/:entityId/reactions (no userId)", async () => {
    const { client, projectInstance } = makeClient();
    await addReaction(client, { entityId: "e1", reactionType: "love" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/entities/e1/reactions",
      { reactionType: "love" }
    );
  });

  it("removeReaction deletes /entities/:entityId/reactions with only `include` as a query param", async () => {
    const { client, projectInstance } = makeClient();
    await removeReaction(client, { entityId: "e1", include: ["files"] });
    expect(projectInstance.delete).toHaveBeenCalledWith(
      "/entities/e1/reactions",
      { params: { include: "files" } }
    );
  });

  it("fetchReactions strips entityId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchReactions(client, {
      entityId: "e1",
      reactionType: "upvote",
      page: 1,
      limit: 10,
      sortDir: "asc",
    });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/entities/e1/reactions",
      { params: { reactionType: "upvote", page: 1, limit: 10, sortDir: "asc" } }
    );
  });

  it("fetchMyReaction gets /entities/:entityId/reactions/me with no params (actor derived from token)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMyReaction(client, { entityId: "e1" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/entities/e1/reactions/me"
    );
  });
});

describe("js-sdk entities — response mapping", () => {
  it("createEntity returns the created Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", title: "x" };
    projectInstance.post.mockResolvedValueOnce({ data: entity });

    const result = await createEntity(client, { title: "x" });

    expect(result).toEqual(entity);
  });

  it("fetchEntity returns the Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", title: "hello" };
    projectInstance.get.mockResolvedValueOnce({ data: entity });

    const result = await fetchEntity(client, { entityId: "e1" });

    expect(result).toEqual(entity);
  });

  it("fetchEntityByForeignId returns the Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", foreignId: "f1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity });

    const result = await fetchEntityByForeignId(client, { foreignId: "f1" });

    expect(result).toEqual(entity);
  });

  it("fetchEntityByShortId returns the Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", shortId: "s1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity });

    const result = await fetchEntityByShortId(client, { shortId: "s1" });

    expect(result).toEqual(entity);
  });

  it("fetchManyEntities returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [{ id: "e1" }],
      pagination: {
        page: 1,
        pageSize: 20,
        totalPages: 1,
        totalItems: 1,
        hasMore: false,
      },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchManyEntities(client, {});

    expect(result).toEqual(envelope);
  });

  it("updateEntity returns the updated Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", title: "new" };
    projectInstance.patch.mockResolvedValueOnce({ data: entity });

    const result = await updateEntity(client, { entityId: "e1", title: "new" });

    expect(result).toEqual(entity);
  });

  it("deleteEntity resolves to undefined (void)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: undefined });

    const result = await deleteEntity(client, { entityId: "e1" });

    expect(result).toBeUndefined();
  });

  it("fetchDrafts returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [{ id: "e1", isDraft: true }],
      pagination: {
        page: 1,
        pageSize: 20,
        totalPages: 1,
        totalItems: 1,
        hasMore: false,
      },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchDrafts(client, {});

    expect(result).toEqual(envelope);
  });

  it("publishDraft returns the published Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", isDraft: false };
    projectInstance.post.mockResolvedValueOnce({ data: entity });

    const result = await publishDraft(client, { entityId: "e1" });

    expect(result).toEqual(entity);
  });

  it("restoreEntity returns the restored Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", deletedAt: null, userDeletedAt: null };
    projectInstance.post.mockResolvedValueOnce({ data: entity });

    const result = await restoreEntity(client, { entityId: "e1" });

    expect(result).toEqual(entity);
  });

  it("fetchDeletedEntities returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [{ id: "e1", deletedAt: "2026-01-01T00:00:00.000Z" }],
      pagination: { page: 1, pageSize: 10, totalPages: 1, totalItems: 1, hasMore: false },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchDeletedEntities(client, {});

    expect(result).toEqual(envelope);
  });

  it("addReaction returns the full populated Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = {
      id: "e1",
      reactionCounts: { love: 1, upvote: 0 },
      userReaction: "love",
    };
    projectInstance.post.mockResolvedValueOnce({ data: entity });

    const result = await addReaction(client, {
      entityId: "e1",
      reactionType: "love",
    });

    expect(result).toEqual(entity);
  });

  it("removeReaction returns the full populated Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = {
      id: "e1",
      reactionCounts: { love: 0, upvote: 0 },
      userReaction: null,
    };
    projectInstance.delete.mockResolvedValueOnce({ data: entity });

    const result = await removeReaction(client, { entityId: "e1" });

    expect(result).toEqual(entity);
  });

  it("fetchReactions returns the reactions envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [{ id: "r1", reactionType: "upvote", userId: "u1" }],
      pagination: {
        page: 1,
        pageSize: 20,
        totalPages: 1,
        totalItems: 1,
        hasMore: false,
      },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchReactions(client, { entityId: "e1" });

    expect(result).toEqual(envelope);
  });

  it("fetchMyReaction returns the reactionType wrapper", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.get.mockResolvedValueOnce({
      data: { reactionType: "upvote" },
    });

    const result = await fetchMyReaction(client, { entityId: "e1" });

    expect(result).toEqual({ reactionType: "upvote" });
  });
});
