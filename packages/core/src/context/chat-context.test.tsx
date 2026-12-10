import { describe, it, expect, afterEach, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import {
  resetAxiosMocks,
  makeChatMessage,
  makeConversation,
  makeConversationPreview,
  makePreviewLastMessage,
  makeAuthUser,
  makeUserSummary,
} from "../test-utils";
import { makeProvidersWrapper, createFakeSocket, type FakeSocket } from "./testHelpers";
import {
  selectMessages,
  selectThreadReplies,
  selectTypingUsers,
  selectConversationList,
  selectSocketConnected,
  selectConversation,
  setConversation,
  setConversationList,
  setThreadReplies,
  setUnreadSummary,
  upsertMessage,
} from "../store/slices/chatSlice";

const fakeSocket: FakeSocket = createFakeSocket();

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => fakeSocket),
}));

import { io } from "socket.io-client";
import { ChatProvider, useChatContext } from "./chat-context";

afterEach(() => {
  resetAxiosMocks();
  vi.mocked(io).mockClear();
  fakeSocket.on.mockClear();
  fakeSocket.off.mockClear();
  fakeSocket.emit.mockClear();
  fakeSocket.connect.mockClear();
  fakeSocket.disconnect.mockClear();
  fakeSocket.removeAllListeners.mockClear();
  fakeSocket.connected = false;
});

function renderChatProvider(accessToken: string | null = "token-1", userId?: string) {
  const { Wrapper, store, axiosPrivate } = makeProvidersWrapper({
    accessToken,
    user: userId ? makeAuthUser({ id: userId }) : null,
    beforeRender: ({ axiosPrivate }) =>
      axiosPrivate.mockResponse("get", { totalUnread: 0, unreadConversationCount: 0 }),
  });

  const rendered = renderHook(() => useChatContext(), {
    wrapper: ({ children }) => (
      <Wrapper>
        <ChatProvider>{children}</ChatProvider>
      </Wrapper>
    ),
  });

  return { ...rendered, store, axiosPrivate };
}

describe("ChatProvider", () => {
  it("opens a socket using the access token and project id, and exposes connected once it connects", async () => {
    const { result, axiosPrivate } = renderChatProvider("token-1");

    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    const [, options] = vi.mocked(io).mock.calls[0];
    expect(vi.mocked(io).mock.calls[0][0]).toBe("https://api.sublay.io");
    expect(options).toMatchObject({ auth: { token: "token-1" }, query: { projectId: "test-project" } });

    expect(result.current.socket).toBe(fakeSocket);
    expect(result.current.connected).toBe(false);

    act(() => {
      fakeSocket.trigger("connect");
    });

    expect(result.current.connected).toBe(true);
  });

  it("does not open a socket when there is no access token", () => {
    renderChatProvider(null);
    expect(io).not.toHaveBeenCalled();
  });

  it("dispatches an incoming message and increments unread for a loaded, inactive conversation", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));
    await waitFor(() => expect(store.getState().sublay.chat.totalUnreadCount).toBe(0));

    // Seed the conversation into the loaded inbox list (loaded path).
    act(() => {
      store.dispatch(
        setConversationList([makeConversationPreview({ id: "conversation-1" })]),
      );
    });

    const message = makeChatMessage({ id: "message-1", conversationId: "conversation-1" });

    act(() => {
      fakeSocket.trigger("message:created", message);
    });

    expect(selectMessages("conversation-1")(store.getState())).toEqual([message]);
    expect(store.getState().sublay.chat.totalUnreadCount).toBe(1);
    expect(store.getState().sublay.chat.unreadConversationCount).toBe(1);
  });

  it("sets the inbox row's last message in the list's preview shape", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(
        setConversationList([
          makeConversationPreview({ id: "group-1", type: "group" }),
          makeConversationPreview({ id: "direct-1", type: "direct" }),
        ]),
      );
    });

    const avatarFile = { id: "avatar-2" } as never;
    const sender = makeUserSummary({
      id: "user-2",
      name: "Sam",
      avatarFileId: "avatar-2",
      avatarFile,
    });
    const long = "y".repeat(140);
    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({
          id: "m-group",
          conversationId: "group-1",
          content: long,
          user: { ...sender, spaceReputation: 3 },
          files: [{ id: "file-1" } as never],
        }),
      );
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({ id: "m-direct", conversationId: "direct-1", user: sender }),
      );
    });

    const list = selectConversationList(store.getState());
    const group = list.find((c) => c.id === "group-1")!.lastMessage!;
    expect(group).toEqual({
      id: "m-group",
      conversationId: "group-1",
      content: "y".repeat(100),
      gif: null,
      userId: "user-1",
      moderationStatus: null,
      userDeletedAt: null,
      createdAt: "2024-01-01T00:00:00.000Z",
      files: [{ id: "file-1" }],
      // The sender's user summary as it is (its avatar included), without
      // `spaceReputation`.
      user: sender,
    });

    const direct = list.find((c) => c.id === "direct-1")!.lastMessage!;
    expect(direct.user).toBeNull();
    // A message without `files` isn't given an empty list.
    expect(direct).not.toHaveProperty("files");
    expect(direct).not.toHaveProperty("mentions");
  });

  it("does not bump unread for a conversation registered as active", async () => {
    const { result, store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));
    await waitFor(() => expect(store.getState().sublay.chat.totalUnreadCount).toBe(0));

    act(() => {
      store.dispatch(
        setConversationList([makeConversationPreview({ id: "conversation-1" })]),
      );
      result.current.registerActiveConversation("conversation-1");
    });

    const message = makeChatMessage({ id: "message-1", conversationId: "conversation-1" });
    act(() => {
      fakeSocket.trigger("message:created", message);
    });

    expect(store.getState().sublay.chat.totalUnreadCount).toBe(0);
  });

  it("tracks typing:start/typing:stop into the chat slice", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      fakeSocket.trigger("typing:start", { userId: "user-2", conversationId: "conversation-1" });
    });
    expect(selectTypingUsers("conversation-1")(store.getState())).toEqual(["user-2"]);

    act(() => {
      fakeSocket.trigger("typing:stop", { userId: "user-2", conversationId: "conversation-1" });
    });
    expect(selectTypingUsers("conversation-1")(store.getState())).toEqual([]);
  });

  it("disconnects and removes listeners on unmount", async () => {
    const { unmount, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    unmount();

    expect(fakeSocket.removeAllListeners).toHaveBeenCalled();
    expect(fakeSocket.disconnect).toHaveBeenCalled();
  });
});

// ─── Connection lifecycle (server-fired connect / disconnect) ────────────────
// These paths only run when the socket itself fires "connect"/"disconnect", so
// they are driven through the fake socket's `trigger`, not the client methods.
describe("ChatProvider — connection lifecycle", () => {
  const UNREAD_URL = "/test-project/chat/conversations/unread-count";
  const unreadCalls = (axiosPrivate: { calls: (m: "get") => { url: string }[] }) =>
    axiosPrivate.calls("get").filter((c) => c.url === UNREAD_URL);

  it("a server-fired disconnect clears `connected` and the store's socketConnected", async () => {
    const { result, store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      fakeSocket.trigger("connect");
    });
    expect(result.current.connected).toBe(true);
    expect(selectSocketConnected(store.getState())).toBe(true);

    act(() => {
      fakeSocket.trigger("disconnect");
    });
    expect(result.current.connected).toBe(false);
    expect(selectSocketConnected(store.getState())).toBe(false);
    // The socket is kept (socket.io reconnects on its own) — not torn down.
    expect(result.current.socket).toBe(fakeSocket);
    expect(fakeSocket.disconnect).not.toHaveBeenCalled();
  });

  it("does not refetch the unread summary on the first connect (mount already fetched it)", async () => {
    const { axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(unreadCalls(axiosPrivate)).toHaveLength(1));

    act(() => {
      fakeSocket.trigger("connect");
    });

    // Give any (wrongly) fired refetch a chance to land before asserting.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(unreadCalls(axiosPrivate)).toHaveLength(1);
  });

  it("refetches the authoritative unread summary on every reconnect after the first connect", async () => {
    const { result, store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(unreadCalls(axiosPrivate)).toHaveLength(1));
    await waitFor(() => expect(store.getState().sublay.chat.totalUnreadCount).toBe(0));

    act(() => {
      fakeSocket.trigger("connect");
    });
    act(() => {
      fakeSocket.trigger("disconnect");
    });
    expect(result.current.connected).toBe(false);

    // Messages arrived while the socket was down; the server's summary moved.
    axiosPrivate.mockResponse("get", { totalUnread: 4, unreadConversationCount: 2 });
    act(() => {
      fakeSocket.trigger("connect");
    });

    expect(result.current.connected).toBe(true);
    await waitFor(() => expect(unreadCalls(axiosPrivate)).toHaveLength(2));
    await waitFor(() => expect(store.getState().sublay.chat.totalUnreadCount).toBe(4));
    expect(store.getState().sublay.chat.unreadConversationCount).toBe(2);

    // A later reconnect refetches again — not only the second connect.
    act(() => {
      fakeSocket.trigger("disconnect");
    });
    axiosPrivate.mockResponse("get", { totalUnread: 1, unreadConversationCount: 1 });
    act(() => {
      fakeSocket.trigger("connect");
    });

    await waitFor(() => expect(unreadCalls(axiosPrivate)).toHaveLength(3));
    await waitFor(() => expect(store.getState().sublay.chat.totalUnreadCount).toBe(1));
    expect(store.getState().sublay.chat.unreadConversationCount).toBe(1);
  });
});

// ─── Unread-accounting regression matrix (Task 4.1) ──────────────────────────
// The four accounting cases the live-list plan calls out as the highest-risk
// area, plus the insert/remove provider flows. Uses REAL timers + `waitFor` for
// the debounced authoritative refetch — fake timers corrupt the React scheduler.
describe("ChatProvider — unread accounting", () => {
  const chat = (store: { getState: () => any }) => store.getState().sublay.chat;

  it("(a) message in a loaded, already-unread conversation bumps total only — no double-count", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(
        setConversationList([makeConversationPreview({ id: "c1", unreadCount: 1 })]),
      );
      store.dispatch(setUnreadSummary({ totalUnread: 1, unreadConversationCount: 1 }));
    });

    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({ id: "m1", conversationId: "c1" }),
      );
    });

    expect(chat(store).totalUnreadCount).toBe(2);
    // Already unread → conversation count must NOT increment again
    expect(chat(store).unreadConversationCount).toBe(1);
  });

  it("(b) message in a loaded, previously-read conversation bumps both once", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(
        setConversationList([makeConversationPreview({ id: "c1", unreadCount: 0 })]),
      );
      store.dispatch(setUnreadSummary({ totalUnread: 0, unreadConversationCount: 0 }));
    });

    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({ id: "m1", conversationId: "c1" }),
      );
    });

    expect(chat(store).totalUnreadCount).toBe(1);
    expect(chat(store).unreadConversationCount).toBe(1);
  });

  it("(c) message in a not-loaded conversation defers globals to the debounced refetch (no client arithmetic)", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(setUnreadSummary({ totalUnread: 0, unreadConversationCount: 0 }));
    });

    // Queue the preview fetch, then the authoritative summary refetch.
    axiosPrivate.mockResponse("get", makeConversationPreview({ id: "c1", unreadCount: 1 }));
    axiosPrivate.mockResponse("get", { totalUnread: 1, unreadConversationCount: 1 });

    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({ id: "m1", conversationId: "c1" }),
      );
    });

    // No client-side increment for a not-loaded conversation
    expect(chat(store).totalUnreadCount).toBe(0);

    // The preview is fetched and inserted
    await waitFor(() =>
      expect(selectConversationList(store.getState()).some((c) => c.id === "c1")).toBe(true),
    );

    // Globals land on the authoritative refetch value (no over/undershoot)
    await waitFor(() => expect(chat(store).totalUnreadCount).toBe(1), { timeout: 2000 });
    expect(chat(store).unreadConversationCount).toBe(1);
  });

  it("(d) removing a not-loaded conversation self-corrects globals via refetch, not a guessed decrement", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(setUnreadSummary({ totalUnread: 5, unreadConversationCount: 2 }));
    });

    // The authoritative summary after the conversation is gone
    axiosPrivate.mockResponse("get", { totalUnread: 3, unreadConversationCount: 1 });

    act(() => {
      fakeSocket.trigger("conversation:deleted", { conversationId: "not-loaded" });
    });

    // Not loaded → no guessed decrement happens synchronously
    expect(chat(store).totalUnreadCount).toBe(5);
    expect(chat(store).unreadConversationCount).toBe(2);

    // Debounced authoritative refetch corrects them
    await waitFor(() => expect(chat(store).totalUnreadCount).toBe(3), { timeout: 2000 });
    expect(chat(store).unreadConversationCount).toBe(1);
  });

  it("conversation:created inserts the row from the full preview payload", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      fakeSocket.trigger(
        "conversation:created",
        makeConversationPreview({ id: "new-c", lastMessageAt: "2024-02-01T00:00:00.000Z" }),
      );
    });

    expect(selectConversationList(store.getState()).map((c) => c.id)).toContain("new-c");
  });

  it("member:left (self) removes a loaded conversation and decrements globals", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1", "user-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(
        setConversationList([makeConversationPreview({ id: "c1", unreadCount: 2 })]),
      );
      store.dispatch(setUnreadSummary({ totalUnread: 5, unreadConversationCount: 3 }));
    });

    act(() => {
      fakeSocket.trigger("member:left", { userId: "user-1", conversationId: "c1" });
    });

    expect(selectConversationList(store.getState()).some((c) => c.id === "c1")).toBe(false);
    expect(chat(store).totalUnreadCount).toBe(3);
    expect(chat(store).unreadConversationCount).toBe(2);
  });

  it("member:left for another user does not remove the conversation", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1", "user-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(
        setConversationList([makeConversationPreview({ id: "c1" })]),
      );
    });

    act(() => {
      fakeSocket.trigger("member:left", { userId: "user-2", conversationId: "c1" });
    });

    expect(selectConversationList(store.getState()).some((c) => c.id === "c1")).toBe(true);
  });

  it("conversation:deleted removes a loaded conversation from the inbox", async () => {
    const { store, axiosPrivate } = renderChatProvider("token-1");
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      store.dispatch(
        setConversationList([makeConversationPreview({ id: "c1" })]),
      );
    });

    act(() => {
      fakeSocket.trigger("conversation:deleted", { conversationId: "c1" });
    });

    expect(selectConversationList(store.getState()).some((c) => c.id === "c1")).toBe(false);
  });
});

describe("ChatProvider — message-scoped socket events", () => {
  /** Seed one loaded message into conversation-1 so the events have a target. */
  async function renderWithLoadedMessage(currentUserId = "user-me") {
    const rendered = renderChatProvider("token-1", currentUserId);
    await waitFor(() => expect(rendered.axiosPrivate.calls("get")).toHaveLength(1));

    act(() => {
      rendered.store.dispatch(
        setConversationList([makeConversationPreview({ id: "conversation-1" })]),
      );
      // upsertMessage via the socket path — same route the app uses.
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({ id: "message-1", conversationId: "conversation-1" }),
      );
    });

    return rendered;
  }

  it("applies another user's reaction to the loaded message without touching my userReactions", async () => {
    const { store } = await renderWithLoadedMessage();

    act(() => {
      fakeSocket.trigger("message:reaction", {
        messageId: "message-1",
        conversationId: "conversation-1",
        emoji: "🔥",
        userId: "user-other",
        delta: 1,
        reactionCounts: { "🔥": 1 },
      });
    });

    const [message] = selectMessages("conversation-1")(store.getState());
    expect(message.reactionCounts).toEqual({ "🔥": 1 });
    expect(message.userReactions).toEqual([]);
  });

  it("adds the emoji to userReactions when the reaction is my own (echo from another device)", async () => {
    const { store } = await renderWithLoadedMessage("user-me");

    act(() => {
      fakeSocket.trigger("message:reaction", {
        messageId: "message-1",
        conversationId: "conversation-1",
        emoji: "🔥",
        userId: "user-me",
        delta: 1,
        reactionCounts: { "🔥": 1 },
      });
    });

    const [message] = selectMessages("conversation-1")(store.getState());
    expect(message.userReactions).toEqual(["🔥"]);
  });

  it("falls back to the loaded message when the server omits conversationId", async () => {
    // Regression: the server used to emit message:reaction without a
    // conversationId, so the handler keyed into state.messages[undefined] and
    // silently dropped every reaction from other members.
    const { store } = await renderWithLoadedMessage();

    act(() => {
      fakeSocket.trigger("message:reaction", {
        messageId: "message-1",
        emoji: "🔥",
        userId: "user-other",
        delta: 1,
        reactionCounts: { "🔥": 1 },
      });
    });

    const [message] = selectMessages("conversation-1")(store.getState());
    expect(message.reactionCounts).toEqual({ "🔥": 1 });
  });

  // The remaining message-scoped events use conversationId to scope the lookup
  // to one bucket instead of scanning every loaded conversation. Each is
  // checked both ways: with the field, and without it (older server).
  it("applies message:updated scoped by conversationId", async () => {
    const { store } = await renderWithLoadedMessage();

    act(() => {
      fakeSocket.trigger("message:updated", {
        messageId: "message-1",
        conversationId: "conversation-1",
        content: "edited",
        gif: null,
        mentions: [],
        metadata: {},
        editedAt: "2024-01-02T00:00:00.000Z",
      });
    });

    const [message] = selectMessages("conversation-1")(store.getState());
    expect(message.content).toBe("edited");
    expect(message.editedAt).toBe("2024-01-02T00:00:00.000Z");
  });

  it("still applies message:updated when the server omits conversationId", async () => {
    const { store } = await renderWithLoadedMessage();

    act(() => {
      fakeSocket.trigger("message:updated", {
        messageId: "message-1",
        content: "edited",
        gif: null,
        mentions: [],
        metadata: {},
        editedAt: "2024-01-02T00:00:00.000Z",
      });
    });

    expect(selectMessages("conversation-1")(store.getState())[0].content).toBe("edited");
  });

  it("applies message:deleted and message:removed scoped by conversationId", async () => {
    const { store } = await renderWithLoadedMessage();

    act(() => {
      fakeSocket.trigger("message:deleted", {
        messageId: "message-1",
        conversationId: "conversation-1",
        userDeletedAt: "2024-01-02T00:00:00.000Z",
      });
    });
    expect(selectMessages("conversation-1")(store.getState())[0].content).toBeNull();

    act(() => {
      fakeSocket.trigger("message:removed", {
        messageId: "message-1",
        conversationId: "conversation-1",
      });
    });
    expect(selectMessages("conversation-1")(store.getState())[0].moderationStatus).toBe(
      "removed",
    );
  });

  it("message:deleted clears the content and the metadata, as a refetch would", async () => {
    const { store } = await renderWithLoadedMessage();
    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({
          id: "message-2",
          conversationId: "conversation-1",
          content: "with metadata",
          metadata: { pinned: true },
        }),
      );
    });

    act(() => {
      fakeSocket.trigger("message:deleted", {
        messageId: "message-2",
        conversationId: "conversation-1",
        userDeletedAt: "2024-01-02T00:00:00.000Z",
      });
    });

    const deleted = selectMessages("conversation-1")(store.getState()).find(
      (m) => m.id === "message-2",
    )!;
    expect(deleted).toMatchObject({
      userDeletedAt: "2024-01-02T00:00:00.000Z",
      content: null,
      gif: null,
      mentions: [],
      metadata: null,
    });
  });

  it("message:removed blanks someone else's message and its sender, as a refetch would", async () => {
    const { store } = await renderWithLoadedMessage("user-me");
    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({
          id: "message-other",
          conversationId: "conversation-1",
          userId: "user-other",
          content: "theirs",
          metadata: { pinned: true },
        }),
      );
    });
    act(() => {
      fakeSocket.trigger("message:removed", {
        messageId: "message-other",
        conversationId: "conversation-1",
      });
    });
    const removed = selectMessages("conversation-1")(store.getState()).find(
      (m) => m.id === "message-other",
    )!;
    expect(removed).toMatchObject({
      moderationStatus: "removed",
      userId: null,
      user: null,
      content: null,
      gif: null,
      metadata: null,
      mentions: [],
    });
  });

  it("message:removed and message:deleted also blank the quoted copy inside a message that quotes it", async () => {
    const { store } = await renderWithLoadedMessage("user-me");
    const quoted = makeChatMessage({
      id: "message-q",
      conversationId: "conversation-1",
      userId: "user-other",
      content: "quoted text",
    });
    act(() => {
      fakeSocket.trigger("message:created", quoted);
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({
          id: "message-quoting",
          conversationId: "conversation-1",
          userId: "user-me",
          quotedMessageId: "message-q",
          quotedMessage: quoted,
        }),
      );
    });
    act(() => {
      fakeSocket.trigger("message:removed", {
        messageId: "message-q",
        conversationId: "conversation-1",
      });
    });
    const quoting = () =>
      selectMessages("conversation-1")(store.getState()).find(
        (m) => m.id === "message-quoting",
      )!;
    expect(quoting().quotedMessage).toMatchObject({
      moderationStatus: "removed",
      userId: null,
      user: null,
      content: null,
    });
  });

  it("message:removed leaves my own message in full", async () => {
    const { store } = await renderWithLoadedMessage("user-me");
    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({
          id: "message-mine",
          conversationId: "conversation-1",
          userId: "user-me",
          content: "mine",
          metadata: { pinned: true },
        }),
      );
    });
    act(() => {
      fakeSocket.trigger("message:removed", {
        messageId: "message-mine",
        conversationId: "conversation-1",
      });
    });
    const mine = selectMessages("conversation-1")(store.getState()).find(
      (m) => m.id === "message-mine",
    )!;
    expect(mine).toMatchObject({
      moderationStatus: "removed",
      userId: "user-me",
      content: "mine",
      metadata: { pinned: true },
    });
  });

  it("applies thread:reply_count scoped by conversationId", async () => {
    const { store } = await renderWithLoadedMessage();

    act(() => {
      fakeSocket.trigger("thread:reply_count", {
        messageId: "message-1",
        conversationId: "conversation-1",
        threadReplyCount: 3,
      });
    });

    expect(selectMessages("conversation-1")(store.getState())[0].threadReplyCount).toBe(3);
  });

  it("ignores an event for a conversation whose messages aren't loaded", async () => {
    const { store } = await renderWithLoadedMessage();

    act(() => {
      fakeSocket.trigger("message:updated", {
        messageId: "message-1",
        conversationId: "conversation-unloaded",
        content: "should not apply",
        gif: null,
        mentions: [],
        metadata: {},
        editedAt: null,
      });
    });

    expect(selectMessages("conversation-1")(store.getState())[0].content).toBe("hello");
  });

  // message:grant is the one message-scoped event with NO omit-conversationId
  // variant below. It shipped with the field mandatory on its single emit site
  // (`emitGrantSocketEvent` reads it off the resolved chat message target), so
  // no deployed server omits it and the handler reads `payload.conversationId`
  // directly rather than carrying a fallback that can never run.
  it("applies message:grant scoped by the payload's conversationId", async () => {
    const { store } = await renderWithLoadedMessage("user-me");

    act(() => {
      fakeSocket.trigger("message:grant", {
        messageId: "message-1",
        conversationId: "conversation-1",
        grant: { id: "grant-1", senderId: "user-other", amount: 50 },
        summary: { total: 50, count: 1 },
      });
    });

    const [message] = selectMessages("conversation-1")(store.getState());
    // viewerTotal stays 0: the grant came from somebody else.
    expect(message.grants).toEqual({ total: 50, count: 1, viewerTotal: 0 });
  });

  it("derives viewerTotal from my own message:grant (echo from another device)", async () => {
    const { store } = await renderWithLoadedMessage("user-me");

    act(() => {
      fakeSocket.trigger("message:grant", {
        messageId: "message-1",
        conversationId: "conversation-1",
        grant: { id: "grant-1", senderId: "user-me", amount: 50 },
        summary: { total: 50, count: 1 },
      });
    });

    const [message] = selectMessages("conversation-1")(store.getState());
    expect(message.grants).toEqual({ total: 50, count: 1, viewerTotal: 50 });
  });

  it("ignores a message:grant for a conversation whose messages aren't loaded", async () => {
    const { store } = await renderWithLoadedMessage("user-me");

    act(() => {
      fakeSocket.trigger("message:grant", {
        messageId: "message-1",
        conversationId: "conversation-unloaded",
        grant: { id: "grant-1", senderId: "user-other", amount: 50 },
        summary: { total: 50, count: 1 },
      });
    });

    expect(
      selectMessages("conversation-1")(store.getState())[0].grants,
    ).toBeUndefined();
  });
});

describe("ChatProvider — thread replies", () => {
  const PARENT = makeChatMessage({
    id: "parent-1",
    conversationId: "conversation-1",
    createdAt: "2024-01-01T00:00:00.000Z",
  });

  function reply(id: string, createdAt: string) {
    return makeChatMessage({
      id,
      conversationId: "conversation-1",
      parentMessageId: "parent-1",
      createdAt,
    });
  }

  /** conversation-1 is in the inbox, read, with the parent loaded and its thread open. */
  async function renderWithOpenThread() {
    const rendered = renderChatProvider("token-1", "user-me");
    await waitFor(() => expect(rendered.axiosPrivate.calls("get")).toHaveLength(1));
    await waitFor(() => expect(rendered.store.getState().sublay.chat.totalUnreadCount).toBe(0));

    act(() => {
      rendered.store.dispatch(
        setConversationList([
          makeConversationPreview({
            id: "conversation-1",
            unreadCount: 0,
            lastMessage: makePreviewLastMessage({
              id: PARENT.id,
              conversationId: PARENT.conversationId,
              createdAt: PARENT.createdAt,
            }),
            lastMessageAt: PARENT.createdAt,
          }),
        ]),
      );
      // Loaded like a fetched page (a live top-level message would count as unread).
      rendered.store.dispatch(upsertMessage(PARENT));
      rendered.store.dispatch(
        setThreadReplies({
          parentMessageId: "parent-1",
          messages: [reply("reply-1", "2024-01-01T00:00:01.000Z")],
          hasMore: false,
        }),
      );
    });

    return rendered;
  }

  it("adds a live reply to its open thread and keeps it out of the main stream", async () => {
    const { store } = await renderWithOpenThread();

    act(() => {
      fakeSocket.trigger("message:created", reply("reply-2", "2024-01-01T00:00:02.000Z"));
    });

    expect(selectThreadReplies("parent-1")(store.getState()).map((m) => m.id)).toEqual([
      "reply-1",
      "reply-2",
    ]);
    expect(selectMessages("conversation-1")(store.getState()).map((m) => m.id)).toEqual([
      "parent-1",
    ]);
  });

  it("moves the conversation up for a reply, without unread or a new last message", async () => {
    const { store } = await renderWithOpenThread();

    act(() => {
      fakeSocket.trigger("message:created", reply("reply-2", "2024-01-01T00:00:02.000Z"));
    });

    const [preview] = selectConversationList(store.getState());
    expect(preview.lastMessageAt).toBe("2024-01-01T00:00:02.000Z");
    expect(preview.lastMessage?.id).toBe("parent-1");
    expect(preview.unreadCount).toBe(0);
    expect(store.getState().sublay.chat.totalUnreadCount).toBe(0);
    expect(store.getState().sublay.chat.unreadConversationCount).toBe(0);
  });

  it("brings in a not-loaded conversation for a reply, without touching unread", async () => {
    const { store, axiosPrivate } = await renderWithOpenThread();

    axiosPrivate.mockResponse("get", makeConversationPreview({ id: "conversation-2", unreadCount: 0 }));
    act(() => {
      fakeSocket.trigger(
        "message:created",
        makeChatMessage({
          id: "reply-x",
          conversationId: "conversation-2",
          parentMessageId: "parent-x",
          createdAt: "2024-01-01T00:00:05.000Z",
        }),
      );
    });

    await waitFor(() =>
      expect(selectConversationList(store.getState()).some((c) => c.id === "conversation-2")).toBe(true),
    );
    expect(store.getState().sublay.chat.totalUnreadCount).toBe(0);
    // Only the preview fetch: no unread-summary refetch is scheduled for a reply.
    await new Promise((r) => setTimeout(r, 1000));
    expect(axiosPrivate.calls("get").filter((c) => c.url.includes("unread"))).toHaveLength(1);
  });

  it("applies edits, deletions, removals and reactions to a reply in the open thread", async () => {
    const { store } = await renderWithOpenThread();
    const replyOne = () => selectThreadReplies("parent-1")(store.getState())[0];

    act(() => {
      fakeSocket.trigger("message:updated", {
        messageId: "reply-1",
        conversationId: "conversation-1",
        content: "edited",
        gif: null,
        mentions: [],
        metadata: {},
        editedAt: "2024-01-02T00:00:00.000Z",
      });
    });
    expect(replyOne().content).toBe("edited");

    act(() => {
      fakeSocket.trigger("message:reaction", {
        messageId: "reply-1",
        conversationId: "conversation-1",
        emoji: "👍",
        userId: "user-2",
        delta: 1,
        reactionCounts: { "👍": 1 },
      });
    });
    expect(replyOne().reactionCounts).toEqual({ "👍": 1 });

    act(() => {
      fakeSocket.trigger("message:removed", {
        messageId: "reply-1",
        conversationId: "conversation-1",
      });
    });
    expect(replyOne().moderationStatus).toBe("removed");

    act(() => {
      fakeSocket.trigger("message:deleted", {
        messageId: "reply-1",
        conversationId: "conversation-1",
        userDeletedAt: "2024-01-03T00:00:00.000Z",
      });
    });
    expect(replyOne().userDeletedAt).toBe("2024-01-03T00:00:00.000Z");
    expect(replyOne().content).toBeNull();
  });
});

describe("ChatProvider — conversation:updated", () => {
  const avatar = { id: "file-2", originalPath: "https://api.example/files/a.webp?exp=1&sig=s" } as any;

  async function renderWithConversation() {
    const rendered = renderChatProvider("token-1");
    await waitFor(() => expect(rendered.axiosPrivate.calls("get")).toHaveLength(1));
    act(() => {
      rendered.store.dispatch(
        setConversationList([
          makeConversationPreview({ id: "c1", name: "Old" }),
          makeConversationPreview({ id: "c2", name: "Other" }),
        ]),
      );
      rendered.store.dispatch(
        setConversation(makeConversation({ id: "c1", name: "Old", avatarFileId: "file-1" })),
      );
    });
    return rendered;
  }

  it("applies the changed fields to the inbox row and the loaded conversation it names", async () => {
    const { store } = await renderWithConversation();

    act(() => {
      fakeSocket.trigger("conversation:updated", {
        conversationId: "c1",
        name: "Renamed",
        postingPermission: "team",
      });
    });

    const row = selectConversationList(store.getState()).find((c) => c.id === "c1")!;
    expect(row).toMatchObject({ name: "Renamed", postingPermission: "team" });
    expect(selectConversation("c1")(store.getState())).toMatchObject({
      name: "Renamed",
      postingPermission: "team",
      avatarFileId: "file-1",
    });
    // Another conversation is untouched.
    expect(selectConversationList(store.getState()).find((c) => c.id === "c2")!.name).toBe("Other");
  });

  it("puts a new avatar's File on the loaded conversation, and clears it when the avatar is removed", async () => {
    const { store } = await renderWithConversation();

    act(() => {
      fakeSocket.trigger("conversation:updated", {
        conversationId: "c1",
        avatarFileId: "file-2",
        avatarFile: avatar,
      });
    });
    expect(selectConversation("c1")(store.getState())).toMatchObject({
      avatarFileId: "file-2",
      avatarFile: avatar,
    });
    const row = selectConversationList(store.getState()).find((c) => c.id === "c1")!;
    expect(row.avatarFileId).toBe("file-2");

    act(() => {
      fakeSocket.trigger("conversation:updated", {
        conversationId: "c1",
        avatarFileId: null,
        avatarFile: null,
      });
    });
    expect(selectConversation("c1")(store.getState())).toMatchObject({
      avatarFileId: null,
      avatarFile: null,
    });
  });

  it("updates an inbox row whose conversation isn't loaded", async () => {
    const { store } = await renderWithConversation();

    act(() => {
      fakeSocket.trigger("conversation:updated", { conversationId: "c2", description: "About" });
    });

    expect(selectConversationList(store.getState()).find((c) => c.id === "c2")!.description).toBe("About");
    expect(selectConversation("c2")(store.getState())).toBeNull();
  });

  it("ignores a payload that doesn't name the conversation", async () => {
    const { store } = await renderWithConversation();
    const before = store.getState().sublay.chat;

    act(() => {
      fakeSocket.trigger("conversation:updated", { name: "Renamed" });
    });

    expect(store.getState().sublay.chat).toBe(before);
  });
});
