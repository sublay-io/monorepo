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
import { makeClient } from "./helpers/mockClient";

describe("node-sdk chat (conversations) — request shaping", () => {
  it("fetchConversations hits /chat/conversations with the full body as params (cursor pagination)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversations(client, { actingUserId: "u1", cursor: "opaque-cursor" });
    expect(projectInstance.get).toHaveBeenCalledWith("/chat/conversations", {
      params: { actingUserId: "u1", cursor: "opaque-cursor" },
    });
  });

  it("fetchConversations does not send a null cursor (the last page's nextCursor)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversations(client, { actingUserId: "u1", cursor: null });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("cursor");
  });

  it("fetchConversations joins a `types` array into a comma string", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversations(client, { actingUserId: "u1", types: ["direct", "space"] });
    expect(projectInstance.get).toHaveBeenCalledWith("/chat/conversations", {
      params: { actingUserId: "u1", types: "direct,space" },
    });
  });

  it("createDirectConversation posts the target userId + actingUserId to /chat/conversations/direct", async () => {
    const { client, projectInstance } = makeClient();
    await createDirectConversation(client, { userId: "target1", actingUserId: "acting1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/chat/conversations/direct", {
      userId: "target1",
      actingUserId: "acting1",
    });
  });

  it("createGroupConversation posts type: 'group' plus the rest of the body", async () => {
    const { client, projectInstance } = makeClient();
    await createGroupConversation(client, { actingUserId: "u1", name: "Team chat" });
    expect(projectInstance.post).toHaveBeenCalledWith("/chat/conversations", {
      type: "group",
      actingUserId: "u1",
      name: "Team chat",
    });
  });

  it("fetchConversation strips conversationId into the path, sends actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversation(client, { conversationId: "conv1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/chat/conversations/conv1", {
      params: { actingUserId: "u1" },
    });
  });

  it("updateConversation strips conversationId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await updateConversation(client, { conversationId: "conv1", actingUserId: "u1", name: "New name" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/chat/conversations/conv1", {
      actingUserId: "u1",
      name: "New name",
    });
  });

  it("deleteConversation sends actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await deleteConversation(client, { conversationId: "conv1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/chat/conversations/conv1", {
      params: { actingUserId: "u1" },
    });
  });

  it("fetchUnreadCount hits the unread-count route with actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchUnreadCount(client, { actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/unread-count",
      { params: { actingUserId: "u1" } },
    );
  });

  it("fetchConversationMembers strips conversationId into the path and passes the rest as params (offset pagination)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversationMembers(client, { conversationId: "conv1", actingUserId: "u1", page: 2, limit: 10 });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/conv1/members",
      { params: { actingUserId: "u1", page: 2, limit: 10 } },
    );
  });

  it("addMember posts the target userId + actingUserId to the members route", async () => {
    const { client, projectInstance } = makeClient();
    await addMember(client, { conversationId: "conv1", userId: "target1", actingUserId: "admin1" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/chat/conversations/conv1/members",
      { userId: "target1", actingUserId: "admin1" },
    );
  });

  it("removeMember puts the target userId in the path, actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await removeMember(client, { conversationId: "conv1", userId: "target1", actingUserId: "admin1" });
    expect(projectInstance.delete).toHaveBeenCalledWith(
      "/chat/conversations/conv1/members/target1",
      { params: { actingUserId: "admin1" } },
    );
  });

  it("checkMyConversationMembership GETs /chat/conversations/:conversationId/members/me with actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await checkMyConversationMembership(client, { conversationId: "conv1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/conv1/members/me",
      { params: { actingUserId: "u1" } },
    );
  });

  it("leaveConversation sends actingUserId as a param to /chat/conversations/:conversationId/members/me", async () => {
    const { client, projectInstance } = makeClient();
    await leaveConversation(client, { conversationId: "conv1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith(
      "/chat/conversations/conv1/members/me",
      { params: { actingUserId: "u1" } },
    );
  });

  it("changeMemberRole puts the target userId in the path, role + actingUserId in the body", async () => {
    const { client, projectInstance } = makeClient();
    await changeMemberRole(client, {
      conversationId: "conv1",
      userId: "target1",
      role: "admin",
      actingUserId: "admin1",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith(
      "/chat/conversations/conv1/members/target1/role",
      { role: "admin", actingUserId: "admin1" },
    );
  });
});

describe("node-sdk chat (conversations) — response mapping", () => {
  it("fetchConversations returns the { data, pagination: { nextCursor, hasMore } } envelope as-is", async () => {
    const { client, projectInstance } = makeClient();
    const result = {
      data: [{ id: "conv1" }],
      pagination: { nextCursor: "opaque-next", hasMore: true },
    };
    projectInstance.get.mockResolvedValueOnce({ data: result });
    await expect(fetchConversations(client, { actingUserId: "u1" })).resolves.toEqual(result);
  });

  it("createDirectConversation reports created: true on 201", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "conv1", type: "direct" };
    projectInstance.post.mockResolvedValueOnce({ data: conversation, status: 201 });
    await expect(
      createDirectConversation(client, { userId: "target1", actingUserId: "acting1" }),
    ).resolves.toEqual({ conversation, created: true });
  });

  it("createDirectConversation reports created: false on 200 (existing conversation)", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "conv1", type: "direct" };
    projectInstance.post.mockResolvedValueOnce({ data: conversation, status: 200 });
    await expect(
      createDirectConversation(client, { userId: "target1", actingUserId: "acting1" }),
    ).resolves.toEqual({ conversation, created: false });
  });

  it("createGroupConversation returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "conv1", type: "group" };
    projectInstance.post.mockResolvedValueOnce({ data: conversation });
    await expect(
      createGroupConversation(client, { actingUserId: "u1" }),
    ).resolves.toEqual(conversation);
  });

  it("fetchConversation returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "conv1" };
    projectInstance.get.mockResolvedValueOnce({ data: conversation });
    await expect(
      fetchConversation(client, { conversationId: "conv1", actingUserId: "u1" }),
    ).resolves.toEqual(conversation);
  });

  it("updateConversation returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "conv1", name: "New name" };
    projectInstance.patch.mockResolvedValueOnce({ data: conversation });
    await expect(
      updateConversation(client, { conversationId: "conv1", actingUserId: "u1", name: "New name" }),
    ).resolves.toEqual(conversation);
  });

  it("deleteConversation resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(
      deleteConversation(client, { conversationId: "conv1", actingUserId: "u1" }),
    ).resolves.toBeUndefined();
  });

  it("fetchUnreadCount returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { totalUnread: 3, unreadConversationCount: 2 };
    projectInstance.get.mockResolvedValueOnce({ data: result });
    await expect(fetchUnreadCount(client, { actingUserId: "u1" })).resolves.toEqual(result);
  });

  it("fetchConversationMembers returns the full PaginatedResponse envelope (offset pagination, distinct from cursor pagination above)", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ userId: "u2" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(
      fetchConversationMembers(client, { conversationId: "conv1", actingUserId: "u1" }),
    ).resolves.toEqual(envelope);
  });

  it("addMember returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const member = { userId: "target1", role: "member" };
    projectInstance.post.mockResolvedValueOnce({ data: member });
    await expect(
      addMember(client, { conversationId: "conv1", userId: "target1", actingUserId: "admin1" }),
    ).resolves.toEqual(member);
  });

  it("removeMember resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(
      removeMember(client, { conversationId: "conv1", userId: "target1", actingUserId: "admin1" }),
    ).resolves.toBeUndefined();
  });

  it.each([
    ["an active member", { isMember: true, role: "member", lastReadAt: null, mutedForever: false, mutedUntil: null }],
    ["a member who left", { isMember: false, leftAt: "2026-01-01T00:00:00.000Z" }],
    ["a user with no membership row", { isMember: false }],
  ])("checkMyConversationMembership returns response.data for %s", async (_label, body) => {
    const { client, projectInstance } = makeClient();
    projectInstance.get.mockResolvedValueOnce({ data: body });
    await expect(checkMyConversationMembership(client, { conversationId: "conv1", actingUserId: "u1" })).resolves.toEqual(body);
  });

  it("leaveConversation resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(
      leaveConversation(client, { conversationId: "conv1", actingUserId: "u1" }),
    ).resolves.toBeUndefined();
  });

  it("changeMemberRole returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const member = { userId: "target1", role: "admin" };
    projectInstance.patch.mockResolvedValueOnce({ data: member });
    await expect(
      changeMemberRole(client, {
        conversationId: "conv1",
        userId: "target1",
        role: "admin",
        actingUserId: "admin1",
      }),
    ).resolves.toEqual(member);
  });
});
