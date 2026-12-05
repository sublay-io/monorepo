import {
  addReaction,
  createComment,
  deleteComment,
  fetchComment,
  fetchCommentByForeignId,
  fetchManyComments,
  fetchReactions,
  getUserReaction,
  removeReaction,
  updateComment,
} from "../src/modules/comments";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk comments — request shaping", () => {
  it("createComment posts the full body to /comments", async () => {
    const { client, projectInstance } = makeClient();
    await createComment(client, { actingUserId: "u1", entityId: "e1", content: "hi" });
    expect(projectInstance.post).toHaveBeenCalledWith("/comments", {
      actingUserId: "u1",
      entityId: "e1",
      content: "hi",
    });
  });

  it("createComment leaves content: null out (a gif-only comment)", async () => {
    const { client, projectInstance } = makeClient();
    const gif = {
      id: "g1",
      url: "u",
      gifUrl: "g",
      gifPreviewUrl: "p",
      altText: "a",
      aspectRatio: "1.5",
    };
    await createComment(client, { actingUserId: "u1", entityId: "e1", content: null, gif });
    expect(projectInstance.post).toHaveBeenCalledWith("/comments", {
      actingUserId: "u1",
      entityId: "e1",
      gif,
    });
  });

  it("fetchComment strips commentId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchComment(client, { commentId: "c1", include: "user" });
    expect(projectInstance.get).toHaveBeenCalledWith("/comments/c1", {
      params: { include: "user" },
    });
  });

  it("fetchCommentByForeignId hits /comments/by-foreign-id with the full body as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchCommentByForeignId(client, { foreignId: "f1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/comments/by-foreign-id", {
      params: { foreignId: "f1" },
    });
  });

  it("fetchCommentByForeignId flattens the space-reputation options into the query", async () => {
    const { client, projectInstance } = makeClient();
    await fetchCommentByForeignId(client, {
      foreignId: "f1",
      include: ["user"],
      spaceReputation: { spaceId: "context" },
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/comments/by-foreign-id", {
      params: { foreignId: "f1", include: "user", spaceReputationId: "context" },
    });
  });

  it("updateComment strips commentId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await updateComment(client, { commentId: "c1", content: "edited" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/comments/c1", {
      content: "edited",
    });
  });

  it("updateComment sends content: null to clear the text", async () => {
    const { client, projectInstance } = makeClient();
    await updateComment(client, { commentId: "c1", actingUserId: "u1", content: null });
    expect(projectInstance.patch).toHaveBeenCalledWith("/comments/c1", {
      actingUserId: "u1",
      content: null,
    });
  });

  it("updateComment forwards metadata, with or without content", async () => {
    const { client, projectInstance } = makeClient();

    await updateComment(client, {
      commentId: "c1",
      content: "edited",
      metadata: { revision: 2 },
    });
    expect(projectInstance.patch).toHaveBeenCalledWith("/comments/c1", {
      content: "edited",
      metadata: { revision: 2 },
    });

    // Metadata-only edits are valid server-side; content must not be injected.
    await updateComment(client, { commentId: "c1", metadata: { pinned: true } });
    expect(projectInstance.patch).toHaveBeenLastCalledWith("/comments/c1", {
      metadata: { pinned: true },
    });
  });

  it("deleteComment deletes /comments/:id with actingUserId as a query param", async () => {
    const { client, projectInstance } = makeClient();
    await deleteComment(client, { commentId: "c1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/comments/c1", {
      params: { actingUserId: "u1" },
    });
  });

  it("updateComment sends actingUserId in the body", async () => {
    const { client, projectInstance } = makeClient();
    await updateComment(client, { commentId: "c1", content: "x", actingUserId: "u1" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/comments/c1", {
      content: "x",
      actingUserId: "u1",
    });
  });

  it("comment reads send actingUserId as a query param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchComment(client, { commentId: "c1", actingUserId: "u1" });
    await fetchCommentByForeignId(client, { foreignId: "f1", actingUserId: "u1" });
    await fetchManyComments(client, { entityId: "e1", actingUserId: "u1" });
    await fetchReactions(client, { commentId: "c1", actingUserId: "u1" });
    for (const [, config] of projectInstance.get.mock.calls) {
      expect(config.params.actingUserId).toBe("u1");
    }
  });

  it("fetchManyComments sends only thread params, with cursor and nesting", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyComments(client, {
      entityId: "e1",
      cursor: "abc",
      limit: 20,
      sortBy: "top",
      sortDir: "asc",
      sortByReaction: "love",
      replyDepth: 2,
      replyLimit: 3,
      replySortBy: "createdAt",
      replySortDir: "desc",
      replySortByReaction: "like",
      include: ["user", "grants"],
      spaceReputation: { spaceId: "none" },
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/comments", {
      params: {
        entityId: "e1",
        cursor: "abc",
        limit: 20,
        sortBy: "top",
        sortDir: "asc",
        sortByReaction: "love",
        replyDepth: 2,
        replyLimit: 3,
        replySortBy: "createdAt",
        replySortDir: "desc",
        replySortByReaction: "like",
        include: "user,grants",
        spaceReputationId: "none",
      },
    });
  });

  it("fetchManyComments never forwards params the thread endpoint rejects", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyComments(client, {
      parentCommentId: "c0",
      page: 2,
      userId: "u1",
      sourceId: "s1",
      blockedFilter: "exclude",
    } as any);
    expect(projectInstance.get).toHaveBeenCalledWith("/comments", {
      params: { parentCommentId: "c0" },
    });
  });

  it("addReaction posts reactionType and actingUserId to /comments/:id/reactions", async () => {
    const { client, projectInstance } = makeClient();
    await addReaction(client, { commentId: "c1", reactionType: "like", actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/comments/c1/reactions", {
      reactionType: "like",
      actingUserId: "u1",
    });
  });

  it("removeReaction sends actingUserId in the query, no body", async () => {
    const { client, projectInstance } = makeClient();
    await removeReaction(client, { commentId: "c1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/comments/c1/reactions", {
      params: { actingUserId: "u1" },
    });
  });

  it("fetchReactions strips commentId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchReactions(client, { commentId: "c1", reactionType: "like" });
    expect(projectInstance.get).toHaveBeenCalledWith("/comments/c1/reactions", {
      params: { reactionType: "like" },
    });
  });

  it("getUserReaction hits the /reactions/me route with actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await getUserReaction(client, { commentId: "c1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/comments/c1/reactions/me", {
      params: { actingUserId: "u1" },
    });
  });
});

describe("node-sdk comments — response mapping", () => {
  it("createComment returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const comment = { id: "c1", content: "hi" };
    projectInstance.post.mockResolvedValueOnce({ data: comment });
    await expect(
      createComment(client, { actingUserId: "u1", entityId: "e1" }),
    ).resolves.toEqual(comment);
  });

  it("fetchComment returns the bare v8 response", async () => {
    const { client, projectInstance } = makeClient();
    const comment = { id: "c1" };
    projectInstance.get.mockResolvedValueOnce({ data: comment });
    await expect(fetchComment(client, { commentId: "c1" })).resolves.toEqual(comment);
  });

  it("fetchCommentByForeignId returns the bare v8 response", async () => {
    const { client, projectInstance } = makeClient();
    const comment = { id: "c1" };
    projectInstance.get.mockResolvedValueOnce({ data: comment });
    await expect(
      fetchCommentByForeignId(client, { foreignId: "f1" }),
    ).resolves.toEqual(comment);
  });

  it("updateComment returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const comment = { id: "c1", content: "edited" };
    projectInstance.patch.mockResolvedValueOnce({ data: comment });
    await expect(
      updateComment(client, { commentId: "c1", content: "edited" }),
    ).resolves.toEqual(comment);
  });

  it("deleteComment resolves with response.data (void)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: undefined });
    await expect(deleteComment(client, { commentId: "c1" })).resolves.toBeUndefined();
  });

  it("fetchManyComments returns the cursor envelope (nested replies included)", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [
        {
          id: "c1",
          isAuthorBlocked: false,
          isUnavailable: false,
          replies: { data: [{ id: "r1" }], pagination: { nextCursor: "n", hasMore: true } },
        },
      ],
      pagination: { nextCursor: null, hasMore: false },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(fetchManyComments(client, { entityId: "e1" })).resolves.toEqual(envelope);
  });

  it("addReaction returns the updated comment (response.data)", async () => {
    const { client, projectInstance } = makeClient();
    const comment = { id: "c1", userReaction: "like", reactionCounts: { like: 1 } };
    projectInstance.post.mockResolvedValueOnce({ data: comment });
    await expect(
      addReaction(client, { commentId: "c1", reactionType: "like", actingUserId: "u1" }),
    ).resolves.toEqual(comment);
  });

  it("removeReaction returns the updated comment (response.data)", async () => {
    const { client, projectInstance } = makeClient();
    const comment = { id: "c1", userReaction: null, reactionCounts: { like: 0 } };
    projectInstance.delete.mockResolvedValueOnce({ data: comment });
    await expect(
      removeReaction(client, { commentId: "c1", actingUserId: "u1" }),
    ).resolves.toEqual(comment);
  });

  it("fetchReactions returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ id: "r1" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(fetchReactions(client, { commentId: "c1" })).resolves.toEqual(envelope);
  });

  it("getUserReaction returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { reactionType: "like" as const };
    projectInstance.get.mockResolvedValueOnce({ data: result });
    await expect(
      getUserReaction(client, { commentId: "c1", actingUserId: "u1" }),
    ).resolves.toEqual(result);
  });
});

describe("node-sdk comments — cursor accepts `pagination.nextCursor` as returned", () => {
  it("fetchManyComments takes a `string | null` cursor and omits null", async () => {
    const { client, projectInstance } = makeClient();
    // What a paging loop holds: the previous response's `nextCursor`.
    const nextCursor: string | null = null as string | null;
    await fetchManyComments(client, { entityId: "e1", cursor: nextCursor });
    expect(projectInstance.get).toHaveBeenCalledWith("/comments", {
      params: { entityId: "e1" },
    });

    const later: string | null = "abc" as string | null;
    await fetchManyComments(client, { entityId: "e1", cursor: later });
    expect(projectInstance.get).toHaveBeenLastCalledWith("/comments", {
      params: { entityId: "e1", cursor: "abc" },
    });
  });
});
