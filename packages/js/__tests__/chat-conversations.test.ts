import {
  addMember,
  changeMemberRole,
  createDirectConversation,
  createGroupConversation,
  deleteConversation,
  fetchConversation,
  fetchUnreadCount,
  leaveConversation,
  checkMyConversationMembership,
  fetchConversations,
  fetchConversationMembers,
  removeMember,
  updateConversation,
} from "../src/modules/chat";
import { formDataToObject, makeClient } from "./helpers/client";

describe("js-sdk chat conversations — request shaping", () => {
  it("fetchConversations gets /chat/conversations with the full query (incl. the opaque cursor) as params", async () => {
    const { client, projectInstance } = makeClient();
    const query = {
      types: ["direct", "group"] as ("direct" | "group")[],
      cursor: "opaque-cursor",
      limit: 20,
    };
    await fetchConversations(client, query);
    expect(projectInstance.get).toHaveBeenCalledWith("/chat/conversations", {
      params: { ...query, types: "direct,group" },
    });
  });

  it("fetchConversations does not send a null cursor (the last page's nextCursor)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversations(client, { cursor: null, limit: 5 });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("cursor");
    expect(config.params.limit).toBe(5);
  });

  it("fetchConversations sends a single `types` value as-is", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversations(client, { types: "space" });
    expect(projectInstance.get).toHaveBeenCalledWith("/chat/conversations", {
      params: { types: "space" },
    });
  });

  it("fetchConversations omits the params object's own fields when called with no args (params is undefined)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversations(client);
    expect(projectInstance.get).toHaveBeenCalledWith("/chat/conversations", {
      params: undefined,
    });
  });

  it("createGroupConversation posts to /chat/conversations with type 'group' injected", async () => {
    const { client, projectInstance } = makeClient();
    const data = {
      name: "Engineering",
      description: "Eng team chat",
      memberIds: ["u1", "u2"],
      metadata: { topic: "eng" },
    };
    await createGroupConversation(client, data);
    expect(projectInstance.post).toHaveBeenCalledWith("/chat/conversations", {
      type: "group",
      ...data,
    });
  });

  it("createGroupConversation sends an avatar as multipart avatarFile + avatarFile.options, with type 'group'", async () => {
    const { client, projectInstance } = makeClient();
    const file = new File(["bytes"], "a.png", { type: "image/png" });
    const options = { mode: "original-aspect" as const, sizes: { small: 64 } };
    await createGroupConversation(client, {
      name: "Engineering",
      memberIds: ["u1", "u2"],
      metadata: { topic: "eng" },
      avatarFile: { file, options },
    });
    const [path, body] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/chat/conversations");
    expect(body).toBeInstanceOf(FormData);
    const fields = formDataToObject(body as FormData);
    expect(fields.type).toBe("group");
    expect(fields.name).toBe("Engineering");
    expect(fields.memberIds).toBe(JSON.stringify(["u1", "u2"]));
    expect(fields.metadata).toBe(JSON.stringify({ topic: "eng" }));
    expect(fields.avatarFile).toBeInstanceOf(File);
    expect(fields["avatarFile.options"]).toBe(JSON.stringify(options));
  });

  it("createDirectConversation posts the full body to /chat/conversations/direct (no actingUserId — actor derived from token)", async () => {
    const { client, projectInstance } = makeClient();
    const data = { userId: "target1" };
    await createDirectConversation(client, data);
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/chat/conversations/direct",
      data
    );
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toHaveProperty("actingUserId");
  });

  it("fetchConversation gets /chat/conversations/:conversationId with only `include` as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversation(client, { conversationId: "c1", include: "files" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/c1",
      { params: { include: "files" } }
    );
  });

  it("updateConversation strips conversationId into the path and patches the rest as JSON", async () => {
    const { client, projectInstance } = makeClient();
    await updateConversation(client, {
      conversationId: "c1",
      name: "New name",
      postingPermission: "team",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith("/chat/conversations/c1", {
      name: "New name",
      postingPermission: "team",
    });
  });

  it("updateConversation sends a new avatar as multipart avatarFile + avatarFile.options", async () => {
    const { client, projectInstance } = makeClient();
    const file = new File(["bytes"], "a.png", { type: "image/png" });
    const options = { mode: "original-aspect" as const, sizes: { small: 64 } };
    await updateConversation(client, {
      conversationId: "c1",
      name: "New name",
      avatarFile: { file, options },
    });
    const [path, body] = projectInstance.patch.mock.calls[0];
    expect(path).toBe("/chat/conversations/c1");
    const fields = formDataToObject(body as FormData);
    expect(fields.avatarFile).toBeInstanceOf(File);
    expect(fields["avatarFile.options"]).toBe(JSON.stringify(options));
    expect(fields.name).toBe("New name");
  });

  it("updateConversation sends removeFileIds as a JSON array, alone or as a JSON string next to an avatar", async () => {
    const { client, projectInstance } = makeClient();
    await updateConversation(client, { conversationId: "c1", removeFileIds: ["f1"] });
    expect(projectInstance.patch).toHaveBeenCalledWith("/chat/conversations/c1", {
      removeFileIds: ["f1"],
    });

    const file = new File(["bytes"], "a.png", { type: "image/png" });
    await updateConversation(client, {
      conversationId: "c1",
      removeFileIds: ["f1"],
      avatarFile: { file, options: { mode: "original-aspect", sizes: { small: 64 } } },
    });
    const [, body] = projectInstance.patch.mock.calls[1];
    const fields = formDataToObject(body as FormData);
    expect(fields.removeFileIds).toBe(JSON.stringify(["f1"]));
    expect(fields.avatarFile).toBeInstanceOf(File);
  });

  it("deleteConversation deletes /chat/conversations/:conversationId", async () => {
    const { client, projectInstance } = makeClient();
    await deleteConversation(client, { conversationId: "c1" });
    expect(projectInstance.delete).toHaveBeenCalledWith(
      "/chat/conversations/c1"
    );
  });

  it("fetchUnreadCount gets /chat/conversations/unread-count with no args", async () => {
    const { client, projectInstance } = makeClient();
    await fetchUnreadCount(client);
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/unread-count"
    );
    expect(projectInstance.get.mock.calls[0]).toHaveLength(1);
  });
});

describe("js-sdk chat members — request shaping", () => {
  it("fetchConversationMembers strips conversationId into the path and uses offset pagination (page/limit) — NOT cursor pagination", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversationMembers(client, {
      conversationId: "c1",
      page: 2,
      limit: 25,
      role: "admin",
    });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/c1/members",
      { params: { page: 2, limit: 25, role: "admin" } }
    );
    // Contrast with fetchConversations/fetchConversationMessages: no cursor/before/after here.
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("cursor");
    expect(config.params).not.toHaveProperty("before");
    expect(config.params).not.toHaveProperty("after");
  });

  it("addMember posts the target userId only (no actingUserId — actor derived from token)", async () => {
    const { client, projectInstance } = makeClient();
    await addMember(client, { conversationId: "c1", userId: "target1" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/chat/conversations/c1/members",
      { userId: "target1" }
    );
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toHaveProperty("actingUserId");
  });

  it("removeMember deletes /chat/conversations/:conversationId/members/:userId (target in path, no actingUserId param)", async () => {
    const { client, projectInstance } = makeClient();
    await removeMember(client, { conversationId: "c1", userId: "target1" });
    expect(projectInstance.delete).toHaveBeenCalledWith(
      "/chat/conversations/c1/members/target1"
    );
    expect(projectInstance.delete.mock.calls[0]).toHaveLength(1);
  });

  it("checkMyConversationMembership GETs /chat/conversations/:conversationId/members/me with no config", async () => {
    const { client, projectInstance } = makeClient();
    await checkMyConversationMembership(client, { conversationId: "c1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/chat/conversations/c1/members/me");
    expect(projectInstance.get.mock.calls[0]).toHaveLength(1);
  });

  it("leaveConversation deletes /chat/conversations/:conversationId/members/me with no body", async () => {
    const { client, projectInstance } = makeClient();
    await leaveConversation(client, { conversationId: "c1" });
    expect(projectInstance.delete).toHaveBeenCalledWith(
      "/chat/conversations/c1/members/me"
    );
    expect(projectInstance.delete.mock.calls[0]).toHaveLength(1);
  });

  it("changeMemberRole patches the target's role at /members/:userId/role (no actingUserId in body)", async () => {
    const { client, projectInstance } = makeClient();
    await changeMemberRole(client, {
      conversationId: "c1",
      userId: "target1",
      role: "admin",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith(
      "/chat/conversations/c1/members/target1/role",
      { role: "admin" }
    );
    const [, body] = projectInstance.patch.mock.calls[0];
    expect(body).not.toHaveProperty("actingUserId");
  });
});

describe("js-sdk chat conversations — response mapping", () => {
  it("fetchConversations returns the { data, pagination: { nextCursor, hasMore } } envelope as-is", async () => {
    const { client, projectInstance } = makeClient();
    const payload = {
      data: [
        { id: "c1", type: "direct", lastMessageAt: "2026-06-01T00:00:00Z" },
        { id: "c2", type: "group", lastMessageAt: null },
      ],
      pagination: { nextCursor: "opaque-next", hasMore: true },
    };
    projectInstance.get.mockResolvedValueOnce({ data: payload });

    const result = await fetchConversations(client, { limit: 2 });

    expect(result).toEqual(payload);
    expect(result.pagination.nextCursor).toBe("opaque-next");
    expect(result).not.toHaveProperty("conversations");
  });

  it("createGroupConversation returns the created Conversation", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "c1", type: "group", name: "Engineering" };
    projectInstance.post.mockResolvedValueOnce({ data: conversation });

    const result = await createGroupConversation(client, { name: "Engineering" });

    expect(result).toEqual(conversation);
  });

  it("createDirectConversation reports created: true on 201", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "c2", type: "direct", name: null };
    projectInstance.post.mockResolvedValueOnce({ data: conversation, status: 201 });

    const result = await createDirectConversation(client, { userId: "target1" });

    expect(result).toEqual({ conversation, created: true });
  });

  it("createDirectConversation reports created: false on 200 (existing conversation)", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "c2", type: "direct", name: null };
    projectInstance.post.mockResolvedValueOnce({ data: conversation, status: 200 });

    const result = await createDirectConversation(client, { userId: "target1" });

    expect(result).toEqual({ conversation, created: false });
  });

  it("fetchConversation returns the Conversation", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "c1", type: "direct", memberCount: 2 };
    projectInstance.get.mockResolvedValueOnce({ data: conversation });

    const result = await fetchConversation(client, { conversationId: "c1" });

    expect(result).toEqual(conversation);
  });

  it("updateConversation returns the updated Conversation", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "c1", name: "New name" };
    projectInstance.patch.mockResolvedValueOnce({ data: conversation });

    const result = await updateConversation(client, {
      conversationId: "c1",
      name: "New name",
    });

    expect(result).toEqual(conversation);
  });

  it("deleteConversation resolves with nothing (204)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: "", status: 204 });

    const result = await deleteConversation(client, { conversationId: "c1" });

    expect(result).toBeUndefined();
  });

  it("fetchUnreadCount returns the UnreadCountResponse", async () => {
    const { client, projectInstance } = makeClient();
    const payload = { totalUnread: 7, unreadConversationCount: 3 };
    projectInstance.get.mockResolvedValueOnce({ data: payload });

    const result = await fetchUnreadCount(client);

    expect(result).toEqual(payload);
  });
});

describe("js-sdk chat members — response mapping", () => {
  it("fetchConversationMembers returns the full PaginatedResponse envelope (data + pagination) — distinct from cursor pagination", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [
        { id: "m1", conversationId: "c1", userId: "u1", role: "admin" },
        { id: "m2", conversationId: "c1", userId: "u2", role: "member" },
      ],
      pagination: {
        page: 1,
        pageSize: 25,
        totalPages: 1,
        totalItems: 2,
        hasMore: false,
      },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });

    const result = await fetchConversationMembers(client, { conversationId: "c1" });

    expect(result).toEqual(envelope);
    expect(result.pagination).toEqual(envelope.pagination);
    expect(result).not.toHaveProperty("hasMore");
  });

  it("addMember returns the created/reactivated ConversationMember", async () => {
    const { client, projectInstance } = makeClient();
    const member = { id: "m1", conversationId: "c1", userId: "target1", role: "member" };
    projectInstance.post.mockResolvedValueOnce({ data: member });

    const result = await addMember(client, { conversationId: "c1", userId: "target1" });

    expect(result).toEqual(member);
  });

  it("removeMember resolves with nothing (204)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: "", status: 204 });

    const result = await removeMember(client, { conversationId: "c1", userId: "target1" });

    expect(result).toBeUndefined();
  });

  it.each([
    ["an active member", { isMember: true, role: "member", lastReadAt: null, mutedForever: false, mutedUntil: null }],
    ["a member who left", { isMember: false, leftAt: "2026-01-01T00:00:00.000Z" }],
    ["a user with no membership row", { isMember: false }],
  ])("checkMyConversationMembership returns response.data for %s", async (_label, body) => {
    const { client, projectInstance } = makeClient();
    projectInstance.get.mockResolvedValueOnce({ data: body });
    await expect(checkMyConversationMembership(client, { conversationId: "c1" })).resolves.toEqual(body);
  });

  it("leaveConversation resolves with nothing (204)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: "", status: 204 });

    const result = await leaveConversation(client, { conversationId: "c1" });

    expect(result).toBeUndefined();
  });

  it("changeMemberRole returns the updated ConversationMember", async () => {
    const { client, projectInstance } = makeClient();
    const member = { id: "m1", conversationId: "c1", userId: "target1", role: "admin" };
    projectInstance.patch.mockResolvedValueOnce({ data: member });

    const result = await changeMemberRole(client, {
      conversationId: "c1",
      userId: "target1",
      role: "admin",
    });

    expect(result).toEqual(member);
  });
});
