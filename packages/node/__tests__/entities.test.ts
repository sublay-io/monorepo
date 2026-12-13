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
  incrementEntityViews,
  publishDraft,
  removeReaction,
  restoreEntity,
  updateEntity,
} from "../src/modules/entities";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk entities — request shaping", () => {
  it("createEntity posts the full body to /entities", async () => {
    const { client, projectInstance } = makeClient();
    await createEntity(client, { title: "x", actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/entities", {
      title: "x",
      actingUserId: "u1",
    });
  });

  it("fetchEntity strips entityId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntity(client, { entityId: "e1", include: "user" });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/e1", {
      params: { include: "user" },
    });
  });

  it("fetchEntityByForeignId hits /entities/by-foreign-id with its declared params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntityByForeignId(client, { foreignId: "f1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/by-foreign-id", {
      params: { foreignId: "f1", actingUserId: "u1" },
    });
  });

  it("fetchEntityByForeignId does not forward an untyped createIfNotFound", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntityByForeignId(client, {
      foreignId: "f1",
      actingUserId: "u1",
      createIfNotFound: true,
    } as any);
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("createIfNotFound");
    expect(config.params).toMatchObject({ foreignId: "f1", actingUserId: "u1" });
  });

  it("fetchEntityByForeignId returns the bare Entity", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", foreignId: "f1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity, status: 200 });
    await expect(fetchEntityByForeignId(client, { foreignId: "f1" })).resolves.toEqual(entity);
  });

  it("fetchOrCreateEntityByForeignId sends createIfNotFound=true with the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchOrCreateEntityByForeignId(client, {
      foreignId: "f1",
      include: ["user", "space"],
      actingUserId: "u1",
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/by-foreign-id", {
      params: {
        foreignId: "f1",
        include: "user,space",
        actingUserId: "u1",
        createIfNotFound: true,
      },
    });
  });

  it("fetchOrCreateEntityByForeignId reports created: true on 201", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", foreignId: "f1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity, status: 201 });
    await expect(
      fetchOrCreateEntityByForeignId(client, { foreignId: "f1" }),
    ).resolves.toEqual({ entity, created: true });
  });

  it("fetchOrCreateEntityByForeignId reports created: false on 200", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", foreignId: "f1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity, status: 200 });
    await expect(
      fetchOrCreateEntityByForeignId(client, { foreignId: "f1" }),
    ).resolves.toEqual({ entity, created: false });
  });

  it("fetchEntityByShortId hits /entities/by-short-id with the full body as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntityByShortId(client, { shortId: "s1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/by-short-id", {
      params: { shortId: "s1" },
    });
  });

  it("fetchManyEntities passes keywordsFilters through as a raw params object", async () => {
    const { client, projectInstance } = makeClient();
    const data = { keywordsFilters: { includes: ["nodejs"] }, limit: 10 };
    await fetchManyEntities(client, data);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities", { params: data });
  });

  it("fetchManyEntities passes metadataFilters through as a raw params object", async () => {
    const { client, projectInstance } = makeClient();
    const data = { metadataFilters: { exists: ["category"] }, sortBy: "hot" as const };
    await fetchManyEntities(client, data);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities", { params: data });
  });

  it("updateEntity strips entityId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await updateEntity(client, { entityId: "e1", title: "new" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/entities/e1", {
      title: "new",
    });
  });

  it("incrementEntityViews sends count as a JSON number in the body, no query", async () => {
    const { client, projectInstance } = makeClient();
    await incrementEntityViews(client, { entityId: "e1", count: 3 });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/entities/e1/increment-views",
      { count: 3 },
    );
  });

  it("incrementEntityViews sends an empty body when count is not supplied", async () => {
    const { client, projectInstance } = makeClient();
    await incrementEntityViews(client, { entityId: "e1" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/entities/e1/increment-views",
      {},
    );
  });

  it("deleteEntity deletes /entities/:id with actingUserId as a query param", async () => {
    const { client, projectInstance } = makeClient();
    await deleteEntity(client, { entityId: "e1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/entities/e1", {
      params: { actingUserId: "u1" },
    });
  });

  it("deleteEntity sends no actingUserId for an app-owned entity", async () => {
    const { client, projectInstance } = makeClient();
    await deleteEntity(client, { entityId: "e1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/entities/e1", {
      params: { actingUserId: undefined },
    });
  });

  it("fetchDrafts hits /entities/drafts with the full body as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchDrafts(client, { actingUserId: "u1", page: 2 });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/drafts", {
      params: { actingUserId: "u1", page: 2 },
    });
  });

  it("publishDraft posts the publish route with actingUserId in the body", async () => {
    const { client, projectInstance } = makeClient();
    await publishDraft(client, { entityId: "e1", actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/entities/e1/publish", {
      actingUserId: "u1",
    });
  });

  it("publishDraft requires actingUserId (the draft's author)", async () => {
    const { client } = makeClient();
    // @ts-expect-error actingUserId is required: a draft always has an author.
    await publishDraft(client, { entityId: "e1" });
  });

  it("restoreEntity posts the restore route with actingUserId and include in the body", async () => {
    const { client, projectInstance } = makeClient();
    await restoreEntity(client, { entityId: "e1", actingUserId: "u1", include: "files" });
    expect(projectInstance.post).toHaveBeenCalledWith("/entities/e1/restore", {
      actingUserId: "u1",
      include: "files",
    });
  });

  it("restoreEntity takes no actingUserId for an app-owned entity", async () => {
    const { client, projectInstance } = makeClient();
    await restoreEntity(client, { entityId: "e1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/entities/e1/restore", {
      actingUserId: undefined,
      include: undefined,
    });
  });

  it("fetchDeletedEntities hits /entities/deleted with the full body as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchDeletedEntities(client, { actingUserId: "u1", page: 2, limit: 5 });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/deleted", {
      params: { actingUserId: "u1", page: 2, limit: 5 },
    });
  });

  it("fetchDeletedEntities works with no arguments (app-owned list)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchDeletedEntities(client);
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/deleted", {
      params: { include: undefined },
    });
  });

  it("fetchDeletedEntities joins an include array into a comma string", async () => {
    const { client, projectInstance } = makeClient();
    await fetchDeletedEntities(client, { include: ["user", "space"] });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).toMatchObject({ include: "user,space" });
    expect(config.params.actingUserId).toBeUndefined();
  });

  it("updateEntity sends actingUserId in the body", async () => {
    const { client, projectInstance } = makeClient();
    await updateEntity(client, { entityId: "e1", title: "new", actingUserId: "u1" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/entities/e1", {
      title: "new",
      actingUserId: "u1",
    });
  });

  it("entity reads send actingUserId as a query param, apart from the userId author filter", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEntity(client, { entityId: "e1", actingUserId: "u1" });
    await fetchEntityByShortId(client, { shortId: "s1", actingUserId: "u1" });
    await fetchEntityByForeignId(client, { foreignId: "f1", actingUserId: "u1" });
    await fetchManyEntities(client, { userId: "author1", actingUserId: "u1" });
    await fetchReactions(client, { entityId: "e1", actingUserId: "u1" });
    for (const [, config] of projectInstance.get.mock.calls) {
      expect(config.params.actingUserId).toBe("u1");
    }
    expect(projectInstance.get.mock.calls[3][1].params.userId).toBe("author1");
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
    await fetchDrafts(client, { actingUserId: "u1", include: ["user", "files"] });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).toMatchObject({ actingUserId: "u1", include: "user,files" });
  });

  it("addReaction posts reactionType and actingUserId to /entities/:id/reactions", async () => {
    const { client, projectInstance } = makeClient();
    await addReaction(client, { entityId: "e1", reactionType: "like", actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/entities/e1/reactions", {
      reactionType: "like",
      actingUserId: "u1",
    });
  });

  it("removeReaction sends actingUserId in the query, no body", async () => {
    const { client, projectInstance } = makeClient();
    await removeReaction(client, { entityId: "e1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/entities/e1/reactions", {
      params: { actingUserId: "u1" },
    });
  });

  it("fetchReactions strips entityId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchReactions(client, { entityId: "e1", reactionType: "like", page: 1 });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/e1/reactions", {
      params: { reactionType: "like", page: 1 },
    });
  });

  it("fetchMyReaction hits the /reactions/me route with actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMyReaction(client, { entityId: "e1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/entities/e1/reactions/me", {
      params: { actingUserId: "u1" },
    });
  });
});

describe("node-sdk entities — response mapping", () => {
  it("createEntity returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", title: "x" };
    projectInstance.post.mockResolvedValueOnce({ data: entity });
    await expect(createEntity(client, { title: "x" })).resolves.toEqual(entity);
  });

  it("fetchEntity returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity });
    await expect(fetchEntity(client, { entityId: "e1" })).resolves.toEqual(entity);
  });

  it("fetchEntityByForeignId returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity });
    await expect(
      fetchEntityByForeignId(client, { foreignId: "f1" }),
    ).resolves.toEqual(entity);
  });

  it("fetchEntityByShortId returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1" };
    projectInstance.get.mockResolvedValueOnce({ data: entity });
    await expect(
      fetchEntityByShortId(client, { shortId: "s1" }),
    ).resolves.toEqual(entity);
  });

  it("fetchManyEntities returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ id: "e1" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(fetchManyEntities(client, {})).resolves.toEqual(envelope);
  });

  it("updateEntity returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", title: "new" };
    projectInstance.patch.mockResolvedValueOnce({ data: entity });
    await expect(
      updateEntity(client, { entityId: "e1", title: "new" }),
    ).resolves.toEqual(entity);
  });

  it("incrementEntityViews returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", views: 4 };
    projectInstance.post.mockResolvedValueOnce({ data: entity });
    await expect(
      incrementEntityViews(client, { entityId: "e1" }),
    ).resolves.toEqual(entity);
  });

  it("deleteEntity resolves with response.data (void)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: undefined });
    await expect(deleteEntity(client, { entityId: "e1" })).resolves.toBeUndefined();
  });

  it("fetchDrafts returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ id: "e1" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(fetchDrafts(client, { actingUserId: "u1" })).resolves.toEqual(envelope);
  });

  it("publishDraft returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", isDraft: false };
    projectInstance.post.mockResolvedValueOnce({ data: entity });
    await expect(publishDraft(client, { entityId: "e1", actingUserId: "u1" })).resolves.toEqual(entity);
  });

  it("restoreEntity returns the restored entity (response.data)", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", deletedAt: null, userDeletedAt: null };
    projectInstance.post.mockResolvedValueOnce({ data: entity });
    await expect(restoreEntity(client, { entityId: "e1", actingUserId: "u1" })).resolves.toEqual(entity);
  });

  it("fetchDeletedEntities returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ id: "e1", deletedAt: "2026-01-01" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(fetchDeletedEntities(client, { actingUserId: "u1" })).resolves.toEqual(envelope);
  });

  it("addReaction returns the updated entity (response.data)", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", userReaction: "like", reactionCounts: { like: 1 } };
    projectInstance.post.mockResolvedValueOnce({ data: entity });
    await expect(
      addReaction(client, { entityId: "e1", reactionType: "like", actingUserId: "u1" }),
    ).resolves.toEqual(entity);
  });

  it("removeReaction returns the updated entity (response.data)", async () => {
    const { client, projectInstance } = makeClient();
    const entity = { id: "e1", userReaction: null, reactionCounts: { like: 0 } };
    projectInstance.delete.mockResolvedValueOnce({ data: entity });
    await expect(
      removeReaction(client, { entityId: "e1", actingUserId: "u1" }),
    ).resolves.toEqual(entity);
  });

  it("fetchReactions returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ id: "r1" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(fetchReactions(client, { entityId: "e1" })).resolves.toEqual(envelope);
  });

  it("fetchMyReaction returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { reactionType: "like" as const };
    projectInstance.get.mockResolvedValueOnce({ data: result });
    await expect(
      fetchMyReaction(client, { entityId: "e1", actingUserId: "u1" }),
    ).resolves.toEqual(result);
  });
});
