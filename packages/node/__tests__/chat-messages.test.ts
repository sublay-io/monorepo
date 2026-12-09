import {
  deleteMessage,
  editMessage,
  fetchMessage,
  fetchConversationMessages,
  fetchReactions,
  markAsRead,
  sendMessage,
  toggleReaction,
} from "../src/modules/chat";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk chat (messages) — request shaping", () => {
  it("fetchConversationMessages strips conversationId into the path and passes the rest as params (before/after cursor pagination)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversationMessages(client, { conversationId: "conv1", actingUserId: "u1", before: "msg0", limit: 20 });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages",
      { params: { actingUserId: "u1", before: "msg0", limit: 20 } },
    );
  });

  it("sendMessage sends a plain JSON body when there are no files", async () => {
    const { client, projectInstance } = makeClient();
    await sendMessage(client, { conversationId: "conv1", actingUserId: "u1", content: "hi" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages",
      { actingUserId: "u1", content: "hi" },
    );
    expect(projectInstance.post.mock.calls[0]).toHaveLength(2);
  });

  it("sendMessage sends multipart FormData when files are attached", async () => {
    const { client, projectInstance } = makeClient();
    await sendMessage(client, {
      conversationId: "conv1",
      actingUserId: "u1",
      content: "see attached",
      images: {
        files: [{ file: new Uint8Array([1, 2, 3]), filename: "photo.png", mimeType: "image/png" }],
        options: { mode: "original-aspect", sizes: { full: 1000 } },
      },
      files: { files: [{ file: new Uint8Array([4]), filename: "doc.pdf", mimeType: "application/pdf" }] },
    });

    expect(projectInstance.post).toHaveBeenCalledTimes(1);
    const [path, formData, config] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/chat/conversations/conv1/messages");
    expect(formData).toBeInstanceOf(FormData);
    expect(config).toBeUndefined();

    const fd = formData as FormData;
    expect(fd.get("actingUserId")).toBe("u1");
    expect(fd.get("content")).toBe("see attached");
    expect(fd.get("images")).toBeInstanceOf(Blob);
    expect((fd.get("images") as File).name).toBe("photo.png");
    expect((fd.get("images") as File).type).toBe("image/png");
    expect(fd.get("images.options")).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { full: 1000 } }),
    );
    expect((fd.get("files") as File).name).toBe("doc.pdf");
    expect(fd.has("files.options")).toBe(false);
  });

  it("sendMessage sends the spaceReputation options in the JSON body, never the query", async () => {
    const { client, projectInstance } = makeClient();
    await sendMessage(client, {
      conversationId: "conv1",
      actingUserId: "u1",
      content: "hi",
      spaceReputation: { spaceId: "rep1", includeDescendants: true },
    });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages",
      {
        actingUserId: "u1",
        content: "hi",
        spaceReputationId: "rep1",
        spaceReputationDescendants: true,
      },
    );
    expect(projectInstance.post.mock.calls[0]).toHaveLength(2);
  });

  it("sendMessage sends the spaceReputation options as form fields on a multipart send", async () => {
    const { client, projectInstance } = makeClient();
    await sendMessage(client, {
      conversationId: "conv1",
      actingUserId: "u1",
      spaceReputation: { spaceId: "rep1", includeDescendants: false },
      files: { files: [{ file: new Uint8Array([1]), filename: "a.png", mimeType: "image/png" }] },
    });
    const [, formData, config] = projectInstance.post.mock.calls[0];
    expect(config).toBeUndefined();
    const fd = formData as FormData;
    expect(fd.get("spaceReputationId")).toBe("rep1");
    expect(fd.get("spaceReputationDescendants")).toBe("false");
  });

  it("fetchMessage strips conversationId/messageId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMessage(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages/msg1",
      { params: { actingUserId: "u1" } },
    );
  });

  it("editMessage strips conversationId/messageId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await editMessage(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1", content: "edited" });
    expect(projectInstance.patch).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages/msg1",
      { actingUserId: "u1", content: "edited" },
    );
  });

  it("deleteMessage sends actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await deleteMessage(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages/msg1",
      { params: { actingUserId: "u1" } },
    );
  });

  it("toggleReaction posts emoji + actingUserId to the reactions route", async () => {
    const { client, projectInstance } = makeClient();
    await toggleReaction(client, { conversationId: "conv1", messageId: "msg1", emoji: "👍", actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages/msg1/reactions",
      { emoji: "👍", actingUserId: "u1" },
    );
  });

  it("fetchReactions strips conversationId/messageId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchReactions(client, { conversationId: "conv1", messageId: "msg1", emoji: "👍", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith(
      "/chat/conversations/conv1/messages/msg1/reactions",
      { params: { emoji: "👍", actingUserId: "u1" } },
    );
  });

  it("markAsRead posts messageId + actingUserId to the read route", async () => {
    const { client, projectInstance } = makeClient();
    await markAsRead(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/chat/conversations/conv1/read",
      { messageId: "msg1", actingUserId: "u1" },
    );
  });
});

describe("node-sdk chat (messages) — response mapping", () => {
  it("fetchConversationMessages returns the { data, pagination: { hasMore } } envelope as-is", async () => {
    const { client, projectInstance } = makeClient();
    const result = {
      data: [{ id: "msg1" }],
      pagination: { hasMore: false },
    };
    projectInstance.get.mockResolvedValueOnce({ data: result });
    await expect(
      fetchConversationMessages(client, { conversationId: "conv1", actingUserId: "u1" }),
    ).resolves.toEqual(result);
  });

  it("sendMessage (JSON path) returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const message = { id: "msg1", content: "hi" };
    projectInstance.post.mockResolvedValueOnce({ data: message });
    await expect(
      sendMessage(client, { conversationId: "conv1", actingUserId: "u1", content: "hi" }),
    ).resolves.toEqual(message);
  });

  it("sendMessage (multipart path) returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const message = { id: "msg2", content: "see attached" };
    projectInstance.post.mockResolvedValueOnce({ data: message });
    await expect(
      sendMessage(client, {
        conversationId: "conv1",
        actingUserId: "u1",
        content: "see attached",
        files: { files: [{ file: new Uint8Array([1]) }], options: { pathParts: ["chat"] } },
      }),
    ).resolves.toEqual(message);
  });

  it("fetchMessage returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const message = { id: "msg1" };
    projectInstance.get.mockResolvedValueOnce({ data: message });
    await expect(
      fetchMessage(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1" }),
    ).resolves.toEqual(message);
  });

  it("editMessage returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const message = { id: "msg1", content: "edited" };
    projectInstance.patch.mockResolvedValueOnce({ data: message });
    await expect(
      editMessage(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1", content: "edited" }),
    ).resolves.toEqual(message);
  });

  it("deleteMessage resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(
      deleteMessage(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1" }),
    ).resolves.toBeUndefined();
  });

  it("toggleReaction returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { reactionCounts: { "👍": 1 }, userReactions: ["👍"], delta: 1 as const };
    projectInstance.post.mockResolvedValueOnce({ data: result });
    await expect(
      toggleReaction(client, { conversationId: "conv1", messageId: "msg1", emoji: "👍", actingUserId: "u1" }),
    ).resolves.toEqual(result);
  });

  it("fetchReactions returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { data: [{ emoji: "👍", user: { id: "u2" } }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: result });
    await expect(
      fetchReactions(client, { conversationId: "conv1", messageId: "msg1", emoji: "👍", actingUserId: "u1" }),
    ).resolves.toEqual(result);
  });

  it("markAsRead resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(
      markAsRead(client, { conversationId: "conv1", messageId: "msg1", actingUserId: "u1" }),
    ).resolves.toBeUndefined();
  });
});
