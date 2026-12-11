import { describe, it, expect } from "vitest";

import reducer, {
  addOptimisticMessage,
  failOptimisticMessage,
  insertConversationPreview,
  forgetCurrentMember,
  setConversation,
  applyOwnMute,
  mergeThreadReplies,
  patchMessage,
  removeConversationPreview,
  removeMessage,
  markMessageRemoved,
  markMessageDeleted,
  applyOwnDelete,
  replaceMessages,
  startThreadLoad,
  updateGrants,
  updateReactions,
  upsertMessage,
  type ChatState,
} from "./chatSlice";
import {
  makeChatMessage,
  makeConversation,
  makeConversationMember,
  makePreviewLastMessage,
  makeConversationPreview,
  makeReputationGrant,
  makeUserSummary,
} from "../../test-utils";

function baseState(overrides: Partial<ChatState> = {}): ChatState {
  return {
    conversations: {},
    conversationList: {
      items: [],
      loading: false,
      hasMore: true,
      cursor: null,
    },
    messages: {},
    threads: {},
    typingUsers: {},
    socketConnected: false,
    totalUnreadCount: null,
    unreadConversationCount: null,
    ...overrides,
  };
}

describe("chatSlice — insertConversationPreview", () => {
  it("inserts an absent preview at the correct sorted position (lastMessageAt DESC)", () => {
    const older = makeConversationPreview({
      id: "older",
      lastMessageAt: "2024-01-01T00:00:00.000Z",
    });
    const newer = makeConversationPreview({
      id: "newer",
      lastMessageAt: "2024-01-03T00:00:00.000Z",
    });
    let state = baseState({
      conversationList: {
        items: [older],
        loading: false,
        hasMore: true,
        cursor: null,
      },
    });

    state = reducer(state, insertConversationPreview(newer));

    expect(state.conversationList.items.map((c) => c.id)).toEqual([
      "newer",
      "older",
    ]);
    // Mirrored into the per-conversation entry
    expect(state.conversations["newer"]?.data?.id).toBe("newer");
  });

  it("is idempotent when the preview is already present (patch, not duplicate)", () => {
    const existing = makeConversationPreview({
      id: "c1",
      lastMessageAt: "2024-01-01T00:00:00.000Z",
      unreadCount: 2,
    });
    let state = baseState({
      conversationList: {
        items: [existing],
        loading: false,
        hasMore: true,
        cursor: null,
      },
    });

    const patched = makeConversationPreview({
      id: "c1",
      lastMessageAt: "2024-01-05T00:00:00.000Z",
      unreadCount: 5,
    });
    state = reducer(state, insertConversationPreview(patched));

    expect(state.conversationList.items).toHaveLength(1);
    expect(state.conversationList.items[0].unreadCount).toBe(5);
    expect(state.conversationList.items[0].lastMessageAt).toBe(
      "2024-01-05T00:00:00.000Z"
    );
  });

  it("never mutates the global unread counters", () => {
    let state = baseState({
      totalUnreadCount: 3,
      unreadConversationCount: 1,
    });

    const preview = makeConversationPreview({ id: "c1", unreadCount: 7 });
    state = reducer(state, insertConversationPreview(preview));

    expect(state.totalUnreadCount).toBe(3);
    expect(state.unreadConversationCount).toBe(1);
  });
});

describe("chatSlice — removeConversationPreview", () => {
  it("removes a loaded preview with unread and decrements the globals (clamped)", () => {
    const preview = makeConversationPreview({ id: "c1", unreadCount: 2 });
    let state = baseState({
      conversationList: {
        items: [preview],
        loading: false,
        hasMore: true,
        cursor: null,
      },
      conversations: {
        c1: { data: preview, loading: false, error: null },
      },
      totalUnreadCount: 5,
      unreadConversationCount: 3,
    });

    state = reducer(state, removeConversationPreview("c1"));

    expect(state.conversationList.items).toHaveLength(0);
    expect(state.totalUnreadCount).toBe(3);
    expect(state.unreadConversationCount).toBe(2);
    // Cached detail bucket dropped
    expect(state.conversations["c1"]).toBeUndefined();
  });

  it("clamps the globals at 0 and never goes negative", () => {
    const preview = makeConversationPreview({ id: "c1", unreadCount: 10 });
    let state = baseState({
      conversationList: {
        items: [preview],
        loading: false,
        hasMore: true,
        cursor: null,
      },
      totalUnreadCount: 4,
      unreadConversationCount: 0,
    });

    state = reducer(state, removeConversationPreview("c1"));

    expect(state.totalUnreadCount).toBe(0);
    expect(state.unreadConversationCount).toBe(0);
  });

  it("does not touch the globals when the removed preview had no unread", () => {
    const preview = makeConversationPreview({ id: "c1", unreadCount: 0 });
    let state = baseState({
      conversationList: {
        items: [preview],
        loading: false,
        hasMore: true,
        cursor: null,
      },
      totalUnreadCount: 5,
      unreadConversationCount: 3,
    });

    state = reducer(state, removeConversationPreview("c1"));

    expect(state.conversationList.items).toHaveLength(0);
    expect(state.totalUnreadCount).toBe(5);
    expect(state.unreadConversationCount).toBe(3);
  });

  it("no-ops on the globals when the conversation is not loaded (leaves them to the summary refetch)", () => {
    let state = baseState({
      conversationList: {
        items: [makeConversationPreview({ id: "other", unreadCount: 1 })],
        loading: false,
        hasMore: true,
        cursor: null,
      },
      totalUnreadCount: 5,
      unreadConversationCount: 3,
    });

    state = reducer(state, removeConversationPreview("not-loaded"));

    expect(state.conversationList.items).toHaveLength(1);
    expect(state.totalUnreadCount).toBe(5);
    expect(state.unreadConversationCount).toBe(3);
  });
});

describe("chatSlice — updateGrants", () => {
  function stateWithMessage(messageId = "message-1", grants?: {
    total: number;
    count: number;
    viewerTotal: number;
  }) {
    return baseState({
      messages: {
        "conversation-1": {
          items: [makeChatMessage({ id: messageId, grants })],
          loading: false,
          hasMore: false,
          oldestMessageId: messageId,
          newestMessageId: messageId,
        },
      },
    });
  }

  it("writes the server's total/count onto the message", () => {
    let state = stateWithMessage();

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-1",
        grant: makeReputationGrant({ senderId: "user-9", amount: 30 }),
        summary: { total: 30, count: 1 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.messages["conversation-1"].items[0].grants).toEqual({
      total: 30,
      count: 1,
      // Somebody else's grant — the viewer's own total is untouched.
      viewerTotal: 0,
    });
  });

  it("derives viewerTotal locally when the viewer is the granter (the payload has none)", () => {
    let state = stateWithMessage("message-1", {
      total: 30,
      count: 1,
      viewerTotal: 5,
    });

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-1",
        grant: makeReputationGrant({ senderId: "viewer-1", amount: 20 }),
        summary: { total: 50, count: 2 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.messages["conversation-1"].items[0].grants).toEqual({
      total: 50,
      count: 2,
      viewerTotal: 25,
    });
  });

  it("leaves viewerTotal alone for an app mint (null senderId)", () => {
    let state = stateWithMessage("message-1", {
      total: 10,
      count: 1,
      viewerTotal: 10,
    });

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-1",
        grant: makeReputationGrant({
          sourceType: "app",
          senderId: null,
          amount: 40,
        }),
        summary: { total: 50, count: 2 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.messages["conversation-1"].items[0].grants).toEqual({
      total: 50,
      count: 2,
      viewerTotal: 10,
    });
  });

  it("stays coherent across the fetch→socket seam: server totals are absolute, viewerTotal accrues on the fetched baseline", () => {
    // Baseline as it arrives from an `include: "grants"` page fetch: 100
    // total across 4 grants, 20 of which this viewer sent.
    let state = stateWithMessage("message-1", {
      total: 100,
      count: 4,
      viewerTotal: 20,
    });

    // Somebody else grants 30. total/count come straight from the server's
    // recompute; the viewer's own figure must not move.
    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-1",
        grant: makeReputationGrant({ senderId: "user-9", amount: 30 }),
        summary: { total: 130, count: 5 },
        currentUserId: "viewer-1",
      })
    );
    expect(state.messages["conversation-1"].items[0].grants).toEqual({
      total: 130,
      count: 5,
      viewerTotal: 20,
    });

    // Then the viewer grants 15 themselves.
    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-1",
        grant: makeReputationGrant({ senderId: "viewer-1", amount: 15 }),
        summary: { total: 145, count: 6 },
        currentUserId: "viewer-1",
      })
    );
    expect(state.messages["conversation-1"].items[0].grants).toEqual({
      total: 145,
      count: 6,
      // 20 from the fetch + 15 from this event — the two mechanisms compose
      // without double-counting, because only viewerTotal is incremental.
      viewerTotal: 35,
    });
  });

  it("seeds a summary from the event when the message was fetched without grants", () => {
    // total/count are still exact (the server recomputes them per event);
    // viewerTotal starts from 0 because no baseline was ever loaded.
    let state = stateWithMessage("message-1");

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-1",
        grant: makeReputationGrant({ senderId: "viewer-1", amount: 15 }),
        summary: { total: 145, count: 6 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.messages["conversation-1"].items[0].grants).toEqual({
      total: 145,
      count: 6,
      viewerTotal: 15,
    });
  });

  it("no-ops when the conversation bucket is not loaded", () => {
    const state = baseState();

    const next = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-1",
        grant: makeReputationGrant(),
        summary: { total: 10, count: 1 },
        currentUserId: "viewer-1",
      })
    );

    expect(next.messages["conversation-1"]).toBeUndefined();
  });

  it("applies a grant that landed on a thread reply", () => {
    // Thread replies live in `threads[parentMessageId]`, never in the
    // conversation bucket: the server's message list filters
    // `parentMessageId: null`, so the two are disjoint on the fetch path.
    // `useLiveChatMessages` still passes its `include` on the thread fetch,
    // which makes replies a grants-rendering surface — so the socket path has
    // to reach them too.
    let state = baseState({
      messages: {
        "conversation-1": {
          items: [makeChatMessage({ id: "parent-1" })],
          loading: false,
          hasMore: false,
          oldestMessageId: "parent-1",
          newestMessageId: "parent-1",
        },
      },
      threads: {
        "parent-1": {
          items: [
            makeChatMessage({ id: "reply-1" }),
            makeChatMessage({
              id: "reply-2",
              grants: { total: 10, count: 1, viewerTotal: 10 },
            }),
          ],
          loading: false,
          hasMore: false,
          cursor: null,
        },
      },
    });

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "reply-2",
        grant: makeReputationGrant({ senderId: "viewer-1", amount: 25 }),
        summary: { total: 35, count: 2 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.threads["parent-1"].items[1].grants).toEqual({
      total: 35,
      count: 2,
      // 10 from the fetched baseline + 25 the viewer just sent
      viewerTotal: 35,
    });
    // Untouched neighbours
    expect(state.threads["parent-1"].items[0].grants).toBeUndefined();
    expect(state.messages["conversation-1"].items[0].grants).toBeUndefined();
  });

  it("patches both copies when a reply is in the thread bucket AND the main stream", () => {
    // `message:created` is emitted for thread replies too, so a reply that
    // arrived live is appended to the conversation bucket as well. Both copies
    // are rendered, so both have to move.
    let state = baseState({
      messages: {
        "conversation-1": {
          items: [makeChatMessage({ id: "reply-1" })],
          loading: false,
          hasMore: false,
          oldestMessageId: "reply-1",
          newestMessageId: "reply-1",
        },
      },
      threads: {
        "parent-1": {
          items: [makeChatMessage({ id: "reply-1" })],
          loading: false,
          hasMore: false,
          cursor: null,
        },
      },
    });

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "reply-1",
        grant: makeReputationGrant({ senderId: "user-9", amount: 12 }),
        summary: { total: 12, count: 1 },
        currentUserId: "viewer-1",
      })
    );

    const expected = { total: 12, count: 1, viewerTotal: 0 };
    expect(state.messages["conversation-1"].items[0].grants).toEqual(expected);
    expect(state.threads["parent-1"].items[0].grants).toEqual(expected);
  });

  it("applies a thread-reply grant even when the conversation bucket was never created", () => {
    let state = baseState({
      threads: {
        "parent-1": {
          items: [makeChatMessage({ id: "reply-1" })],
          loading: false,
          hasMore: false,
          cursor: null,
        },
      },
    });

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "reply-1",
        grant: makeReputationGrant({ senderId: "user-9", amount: 7 }),
        summary: { total: 7, count: 1 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.threads["parent-1"].items[0].grants).toEqual({
      total: 7,
      count: 1,
      viewerTotal: 0,
    });
    // No bucket is invented for the conversation.
    expect(state.messages["conversation-1"]).toBeUndefined();
  });

  it("no-ops when the message is loaded in neither bucket", () => {
    let state = baseState({
      threads: {
        "parent-1": {
          items: [makeChatMessage({ id: "reply-1" })],
          loading: false,
          hasMore: false,
          cursor: null,
        },
      },
    });

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-absent",
        grant: makeReputationGrant(),
        summary: { total: 10, count: 1 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.threads["parent-1"].items[0].grants).toBeUndefined();
    expect(state.messages["conversation-1"]).toBeUndefined();
  });

  it("no-ops when the message is not loaded", () => {
    let state = stateWithMessage("message-1");

    state = reducer(
      state,
      updateGrants({
        conversationId: "conversation-1",
        messageId: "message-absent",
        grant: makeReputationGrant(),
        summary: { total: 10, count: 1 },
        currentUserId: "viewer-1",
      })
    );

    expect(state.messages["conversation-1"].items[0].grants).toBeUndefined();
  });
});

describe("chatSlice — thread replies", () => {
  const CONV = "conversation-1";

  function parent() {
    return makeChatMessage({
      id: "parent-1",
      conversationId: CONV,
      createdAt: "2024-01-01T00:00:00.000Z",
    });
  }

  function reply(id: string, createdAt: string, extra: Record<string, unknown> = {}) {
    return makeChatMessage({
      id,
      conversationId: CONV,
      parentMessageId: "parent-1",
      createdAt,
      ...extra,
    });
  }

  // The main stream holds the parent; the thread is open with one reply.
  function openThread(hasMore = false, socketConnected = true) {
    return baseState({
      socketConnected,
      messages: {
        [CONV]: {
          items: [parent()],
          loading: false,
          hasMore: false,
          oldestMessageId: "parent-1",
          newestMessageId: "parent-1",
        },
      },
      threads: {
        "parent-1": {
          items: [reply("reply-1", "2024-01-01T00:00:01.000Z")],
          loading: false,
          hasMore,
          cursor: { id: "reply-1", createdAt: "2024-01-01T00:00:01.000Z" },
        },
      },
    });
  }

  it("upsertMessage puts a reply in its open thread, never in the main stream", () => {
    const state = reducer(openThread(), upsertMessage(reply("reply-2", "2024-01-01T00:00:02.000Z")));

    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual(["reply-1", "reply-2"]);
    expect(state.messages[CONV].items.map((m) => m.id)).toEqual(["parent-1"]);
    expect(state.messages[CONV].newestMessageId).toBe("parent-1");
  });

  it("upsertMessage drops a reply whose thread isn't loaded", () => {
    const start = baseState({
      messages: {
        [CONV]: {
          items: [parent()],
          loading: false,
          hasMore: false,
          oldestMessageId: "parent-1",
          newestMessageId: "parent-1",
        },
      },
    });
    const state = reducer(start, upsertMessage(reply("reply-1", "2024-01-01T00:00:01.000Z")));

    expect(state.messages[CONV].items.map((m) => m.id)).toEqual(["parent-1"]);
    expect(state.threads).toEqual({});
  });

  it("a live reply advances the cursor when the thread is loaded to its end", () => {
    const state = reducer(openThread(false), upsertMessage(reply("reply-2", "2024-01-01T00:00:02.000Z")));
    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-2", createdAt: "2024-01-01T00:00:02.000Z" });
  });

  it("a reply confirmed while the socket is down leaves the cursor, so catch-up covers what was missed", () => {
    const state = reducer(
      openThread(false, false),
      upsertMessage(reply("reply-6", "2024-01-01T00:00:06.000Z")),
    );

    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual(["reply-1", "reply-6"]);
    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-1", createdAt: "2024-01-01T00:00:01.000Z" });
  });

  it("confirming a send or an edit keeps the reactions the server response leaves out", () => {
    let state = reducer(
      openThread(),
      addOptimisticMessage(reply("temp-abc", "2024-01-01T00:00:05.000Z", { localId: "abc" })),
    );
    // Server-shaped: the send response has no reactionCounts / userReactions.
    const confirmed = reply("reply-2", "2024-01-01T00:00:05.000Z", { localId: "abc" }) as unknown as Record<string, unknown>;
    delete confirmed.reactionCounts;
    delete confirmed.userReactions;
    state = reducer(state, upsertMessage(confirmed as never));

    // Reacting to your own fresh reply works.
    state = reducer(
      state,
      updateReactions({
        conversationId: CONV,
        messageId: "reply-2",
        reactionCounts: { "👍": 1 },
        userId: "user-1",
        emoji: "👍",
        delta: 1,
        currentUserId: "user-1",
      }),
    );
    expect(state.threads["parent-1"].items[1].userReactions).toEqual(["👍"]);

    // An edit response (also without reaction fields) keeps them.
    const edited = { ...confirmed, content: "edited" };
    state = reducer(state, upsertMessage(edited as never));
    expect(state.threads["parent-1"].items[1].content).toBe("edited");
    expect(state.threads["parent-1"].items[1].reactionCounts).toEqual({ "👍": 1 });
    expect(state.threads["parent-1"].items[1].userReactions).toEqual(["👍"]);
  });

  it("a send marked failed that the server delivered anyway is no longer failed", () => {
    let state = reducer(
      openThread(),
      addOptimisticMessage(reply("temp-abc", "2024-01-01T00:00:05.000Z", { localId: "abc" })),
    );
    state = reducer(state, failOptimisticMessage({ conversationId: CONV, localId: "abc" }));
    expect(state.threads["parent-1"].items[1].sendFailed).toBe(true);

    // The message:created echo arrives with the same localId.
    state = reducer(state, upsertMessage(reply("reply-2", "2024-01-01T00:00:05.000Z", { localId: "abc" })));
    expect(state.threads["parent-1"].items[1].id).toBe("reply-2");
    expect(state.threads["parent-1"].items[1].sendFailed).toBeUndefined();
  });

  it("a message inserted without reaction fields starts with none", () => {
    const incoming = reply("reply-2", "2024-01-01T00:00:02.000Z") as unknown as Record<string, unknown>;
    delete incoming.reactionCounts;
    delete incoming.userReactions;
    const state = reducer(openThread(), upsertMessage(incoming as never));

    expect(state.threads["parent-1"].items[1].reactionCounts).toEqual({});
    expect(state.threads["parent-1"].items[1].userReactions).toEqual([]);
  });

  it("a live reply beyond unloaded replies leaves the cursor where the fetched run ends", () => {
    const state = reducer(openThread(true), upsertMessage(reply("reply-9", "2024-01-01T00:00:09.000Z")));

    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual(["reply-1", "reply-9"]);
    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-1", createdAt: "2024-01-01T00:00:01.000Z" });
  });

  it("mergeThreadReplies merges a page in order, keeping live replies, and moves the cursor", () => {
    let state = reducer(openThread(true), upsertMessage(reply("reply-9", "2024-01-01T00:00:09.000Z")));
    state = reducer(
      state,
      mergeThreadReplies({
        parentMessageId: "parent-1",
        messages: [reply("reply-2", "2024-01-01T00:00:02.000Z"), reply("reply-3", "2024-01-01T00:00:03.000Z")],
        hasMore: false,
      }),
    );

    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual([
      "reply-1",
      "reply-2",
      "reply-3",
      "reply-9",
    ]);
    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-3", createdAt: "2024-01-01T00:00:03.000Z" });
    expect(state.threads["parent-1"].hasMore).toBe(false);
  });

  it("reopening a kept thread takes the cursor from its first page, not a cursor that jumped a gap", () => {
    // Read to the end, closed; replies 2–8 were missed while closed, then
    // reply-9 arrived live and moved the cursor past them.
    let state = reducer(openThread(false), upsertMessage(reply("reply-9", "2024-01-01T00:00:09.000Z")));
    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-9", createdAt: "2024-01-01T00:00:09.000Z" });

    // Reopened: the load starts by forgetting the fetched run…
    state = reducer(state, startThreadLoad({ parentMessageId: "parent-1" }));
    expect(state.threads["parent-1"].cursor).toBeNull();
    expect(state.threads["parent-1"].hasMore).toBe(true);
    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual(["reply-1", "reply-9"]);

    // …then the first page from the start, with more to come.
    state = reducer(
      state,
      mergeThreadReplies({
        parentMessageId: "parent-1",
        messages: [reply("reply-1", "2024-01-01T00:00:01.000Z"), reply("reply-2", "2024-01-01T00:00:02.000Z")],
        hasMore: true,
      }),
    );

    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-2", createdAt: "2024-01-01T00:00:02.000Z" });
    expect(state.threads["parent-1"].hasMore).toBe(true);
    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual(["reply-1", "reply-2", "reply-9"]);
  });

  it("between replies created at the same time, the cursor takes the later id, as the server orders them", () => {
    const state = reducer(
      openThread(true),
      mergeThreadReplies({
        parentMessageId: "parent-1",
        messages: [
          reply("reply-a", "2024-01-01T00:00:04.000Z"),
          reply("reply-b", "2024-01-01T00:00:04.000Z"),
        ],
        hasMore: true,
      }),
    );
    expect(state.threads["parent-1"].cursor).toEqual({
      id: "reply-b",
      createdAt: "2024-01-01T00:00:04.000Z",
    });
  });

  it("a temp- reply never becomes the thread cursor, so loadMore can't page from it", () => {
    const state = reducer(
      openThread(false),
      upsertMessage(reply("temp-abc", "2024-01-01T00:00:05.000Z", { localId: "abc" })),
    );
    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-1", createdAt: "2024-01-01T00:00:01.000Z" });
  });

  it("an optimistic reply goes to its thread, and a failed one is flagged there", () => {
    const optimistic = reply("temp-abc", "2024-01-01T00:00:05.000Z", { localId: "abc" });
    let state = reducer(openThread(), addOptimisticMessage(optimistic));

    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual(["reply-1", "temp-abc"]);
    expect(state.messages[CONV].items.map((m) => m.id)).toEqual(["parent-1"]);
    // Optimistic replies don't move the cursor
    expect(state.threads["parent-1"].cursor).toEqual({ id: "reply-1", createdAt: "2024-01-01T00:00:01.000Z" });

    state = reducer(state, failOptimisticMessage({ conversationId: CONV, localId: "abc" }));
    expect(state.threads["parent-1"].items[1].sendFailed).toBe(true);
  });

  it("the confirmed reply replaces its optimistic copy in the thread", () => {
    let state = reducer(
      openThread(),
      addOptimisticMessage(reply("temp-abc", "2024-01-01T00:00:05.000Z", { localId: "abc" })),
    );
    state = reducer(state, upsertMessage(reply("reply-2", "2024-01-01T00:00:05.000Z", { localId: "abc" })));

    expect(state.threads["parent-1"].items.map((m) => m.id)).toEqual(["reply-1", "reply-2"]);
  });

  it("patchMessage, updateReactions and removeMessage reach a thread reply", () => {
    let state = reducer(
      openThread(),
      patchMessage({ conversationId: CONV, messageId: "reply-1", patch: { content: "edited" } }),
    );
    expect(state.threads["parent-1"].items[0].content).toBe("edited");

    state = reducer(
      state,
      updateReactions({
        conversationId: CONV,
        messageId: "reply-1",
        reactionCounts: { "👍": 1 },
        userId: "user-1",
        emoji: "👍",
        delta: 1,
        currentUserId: "user-1",
      }),
    );
    expect(state.threads["parent-1"].items[0].reactionCounts).toEqual({ "👍": 1 });
    expect(state.threads["parent-1"].items[0].userReactions).toEqual(["👍"]);

    state = reducer(
      state,
      patchMessage({ conversationId: CONV, messageId: "reply-1", patch: { metadata: { pinned: true } } }),
    );
    state = reducer(state, removeMessage({ conversationId: CONV, messageId: "reply-1" }));
    expect(state.threads["parent-1"].items[0].userDeletedAt).not.toBeNull();
    expect(state.threads["parent-1"].items[0].content).toBeNull();
    // A deleted message's metadata is cleared, as the server returns it.
    expect(state.threads["parent-1"].items[0].metadata).toBeNull();
  });

  it("patchMessage reaches a thread reply when the payload has no conversationId", () => {
    const state = reducer(
      openThread(),
      patchMessage({ messageId: "reply-1", patch: { moderationStatus: "removed" } }),
    );
    expect(state.threads["parent-1"].items[0].moderationStatus).toBe("removed");
  });
});

describe("chatSlice — moderation details left out of socket messages", () => {
  const CONV = "conversation-1";
  const FIELDS = ["moderationReason", "moderatedById", "moderatedByType"] as const;

  // The `message:created` payload carries no moderation details, on the
  // message or on its quotedMessage.
  function socketPayload(message: Record<string, any>) {
    const copy: Record<string, any> = { ...message };
    for (const f of FIELDS) delete copy[f];
    if (copy.quotedMessage) {
      copy.quotedMessage = { ...copy.quotedMessage };
      for (const f of FIELDS) delete copy.quotedMessage[f];
    }
    return copy as never;
  }

  function quoted(extra: Record<string, unknown> = {}) {
    return makeChatMessage({
      id: "quoted-1",
      conversationId: CONV,
      createdAt: "2024-01-01T00:00:00.000Z",
      ...extra,
    });
  }

  function withState(items: ReturnType<typeof makeChatMessage>[]) {
    return baseState({
      messages: {
        [CONV]: {
          items,
          loading: false,
          hasMore: false,
          oldestMessageId: items[0]?.id ?? null,
          newestMessageId: items[items.length - 1]?.id ?? null,
        },
      },
    });
  }

  it("a message inserted from the socket has them null, on it and its quotedMessage", () => {
    const incoming = makeChatMessage({
      id: "msg-1",
      conversationId: CONV,
      createdAt: "2024-01-01T00:00:01.000Z",
      quotedMessageId: "quoted-1",
      quotedMessage: quoted({ moderationReason: "spam", moderatedById: "mod-1", moderatedByType: "user" }),
    });
    const state = reducer(withState([]), upsertMessage(socketPayload(incoming)));

    const stored = state.messages[CONV].items[0] as Record<string, any>;
    for (const f of FIELDS) {
      expect(stored[f]).toBeNull();
      expect(stored.quotedMessage[f]).toBeNull();
    }
  });

  it("a socket copy merged into a REST copy keeps its values, on it and its quotedMessage", () => {
    const rest = makeChatMessage({
      id: "msg-1",
      conversationId: CONV,
      createdAt: "2024-01-01T00:00:01.000Z",
      content: "before",
      moderationReason: "off-topic",
      moderatedById: "mod-1",
      moderatedByType: "user",
      quotedMessageId: "quoted-1",
      quotedMessage: quoted({ moderationReason: "spam", moderatedById: "mod-2", moderatedByType: "client" }),
    });
    const incoming = socketPayload({
      ...rest,
      content: "after",
      quotedMessage: { ...rest.quotedMessage, content: "quoted after" },
    });
    const state = reducer(withState([rest]), upsertMessage(incoming));

    const stored = state.messages[CONV].items[0];
    expect(state.messages[CONV].items).toHaveLength(1);
    expect(stored.content).toBe("after");
    expect(stored.moderationReason).toBe("off-topic");
    expect(stored.moderatedById).toBe("mod-1");
    expect(stored.moderatedByType).toBe("user");
    expect(stored.quotedMessage?.content).toBe("quoted after");
    expect(stored.quotedMessage?.moderationReason).toBe("spam");
    expect(stored.quotedMessage?.moderatedById).toBe("mod-2");
    expect(stored.quotedMessage?.moderatedByType).toBe("client");
  });

  it("a socket copy merged into an optimistic send without a quotedMessage gets null on its quotedMessage", () => {
    const optimistic = makeChatMessage({
      id: "temp-1",
      localId: "local-1",
      conversationId: CONV,
      createdAt: "2024-01-01T00:00:01.000Z",
      quotedMessageId: "quoted-1",
      quotedMessage: undefined,
    });
    const incoming = socketPayload(
      makeChatMessage({
        id: "msg-1",
        localId: "local-1",
        conversationId: CONV,
        createdAt: "2024-01-01T00:00:01.000Z",
        quotedMessageId: "quoted-1",
        quotedMessage: quoted({ moderationReason: "spam" }),
      })
    );
    const state = reducer(withState([optimistic]), upsertMessage(incoming));

    const stored = state.messages[CONV].items[0] as Record<string, any>;
    expect(state.messages[CONV].items).toHaveLength(1);
    for (const f of FIELDS) {
      expect(stored[f]).toBeNull();
      expect(stored.quotedMessage[f]).toBeNull();
    }
  });

  it("a socket copy quoting a different message than the held copy gets null on its quotedMessage", () => {
    const rest = makeChatMessage({
      id: "msg-1",
      conversationId: CONV,
      createdAt: "2024-01-01T00:00:01.000Z",
      quotedMessageId: "quoted-other",
      quotedMessage: quoted({ id: "quoted-other", moderationReason: "spam", moderatedById: "mod-2", moderatedByType: "client" }),
    });
    const incoming = socketPayload({ ...rest, quotedMessageId: "quoted-1", quotedMessage: quoted() });
    const state = reducer(withState([rest]), upsertMessage(incoming));

    const stored = state.messages[CONV].items[0].quotedMessage as Record<string, any>;
    expect(stored.id).toBe("quoted-1");
    for (const f of FIELDS) expect(stored[f]).toBeNull();
  });

  it("a REST copy that sends them still overwrites the held values", () => {
    const held = makeChatMessage({
      id: "msg-1",
      conversationId: CONV,
      createdAt: "2024-01-01T00:00:01.000Z",
      moderationReason: "off-topic",
    });
    const state = reducer(withState([held]), upsertMessage({ ...held, moderationReason: null }));

    expect(state.messages[CONV].items[0].moderationReason).toBeNull();
  });
});

describe("chatSlice — replaceMessages", () => {
  const CONV = "conversation-1";
  function msg(id: string, createdAt: string, extra: Record<string, unknown> = {}) {
    return makeChatMessage({ id, conversationId: CONV, parentMessageId: null, createdAt, ...extra });
  }

  it("replaces the held messages with the page, keeping optimistic ones and ones newer than the page", () => {
    let state = baseState({
      messages: {
        [CONV]: {
          items: [msg("message-1", "2024-01-01T00:00:01.000Z"), msg("message-2", "2024-01-01T00:00:02.000Z")],
          loading: false,
          hasMore: false,
          oldestMessageId: "message-1",
          newestMessageId: "message-2",
        },
      },
    });
    state = reducer(state, upsertMessage(msg("message-9", "2024-01-01T00:00:09.000Z")));
    state = reducer(
      state,
      addOptimisticMessage(msg("temp-abc", "2024-01-01T00:00:10.000Z", { localId: "abc" })),
    );

    state = reducer(
      state,
      replaceMessages({
        conversationId: CONV,
        messages: [msg("message-5", "2024-01-01T00:00:05.000Z"), msg("message-6", "2024-01-01T00:00:06.000Z")],
        hasMore: true,
      }),
    );

    const bucket = state.messages[CONV];
    expect(bucket.items.map((m) => m.id)).toEqual(["message-5", "message-6", "message-9", "temp-abc"]);
    expect(bucket.hasMore).toBe(true);
    expect(bucket.oldestMessageId).toBe("message-5");
    expect(bucket.newestMessageId).toBe("message-9");
  });

  it("keeps the held files and grants of a message the page brings again without them", () => {
    const files = [{ id: "file-1" }] as any;
    const grants = { total: 2 } as any;
    const plain = (id: string, at: string) => {
      const { files: _f, grants: _g, ...rest } = msg(id, at) as any;
      return rest;
    };
    let state = baseState({
      messages: {
        [CONV]: {
          items: [msg("message-1", "2024-01-01T00:00:01.000Z", { files, grants })],
          loading: false,
          hasMore: false,
          oldestMessageId: "message-1",
          newestMessageId: "message-1",
        },
      },
    });
    state = reducer(
      state,
      replaceMessages({
        conversationId: CONV,
        messages: [plain("message-1", "2024-01-01T00:00:01.000Z"), plain("message-2", "2024-01-01T00:00:02.000Z")],
        hasMore: false,
      }),
    );
    const [first, second] = state.messages[CONV].items;
    expect(first.files).toEqual(files);
    expect(first.grants).toEqual(grants);
    expect("files" in second).toBe(false);

    // A page that carries the field wins.
    state = reducer(
      state,
      replaceMessages({
        conversationId: CONV,
        messages: [msg("message-1", "2024-01-01T00:00:01.000Z", { files: [] })],
        hasMore: false,
      }),
    );
    expect(state.messages[CONV].items[0].files).toEqual([]);
  });

  describe("a deleted or removed message keeps only the held files and grants the server would show", () => {
    const files = [{ id: "file-1" }] as any;
    const grants = { total: 2 } as any;
    const held = () =>
      baseState({
        messages: {
          [CONV]: {
            items: [msg("message-1", "2024-01-01T00:00:01.000Z", { files, grants })],
            loading: false,
            hasMore: false,
            oldestMessageId: "message-1",
            newestMessageId: "message-1",
          },
        },
      });
    // The placeholder copy, fetched without `include` (no files / grants keys).
    const placeholder = (extra: Record<string, unknown>) => {
      const { files: _f, grants: _g, ...rest } = msg("message-1", "2024-01-01T00:00:01.000Z", {
        content: null,
        ...extra,
      }) as any;
      return rest;
    };
    // What the server blanks: files on a deleted message and on a removed one
    // shown to someone other than its author (sender blanked); grants on any
    // removed or deleted message. The author sees their own removed message
    // whole, but not its grants.
    const cases: Array<[string, Record<string, unknown>, { files: boolean; grants: boolean }]> = [
      ["deleted", { userDeletedAt: "2024-01-02T00:00:00.000Z" }, { files: false, grants: false }],
      ["removed, seen by others", { moderationStatus: "removed", userId: null, user: null }, { files: false, grants: false }],
      ["removed, seen by its author", { moderationStatus: "removed" }, { files: true, grants: false }],
    ];

    const check = (m: any, keeps: { files: boolean; grants: boolean }) => {
      if (keeps.files) expect(m.files).toEqual(files);
      else expect(m.files).toBeUndefined();
      if (keeps.grants) expect(m.grants).toEqual(grants);
      else expect(m.grants).toBeUndefined();
    };

    for (const [label, extra, keeps] of cases) {
      it(`replaceMessages: ${label}`, () => {
        const state = reducer(
          held(),
          replaceMessages({ conversationId: CONV, messages: [placeholder(extra)], hasMore: false }),
        );
        check(state.messages[CONV].items[0], keeps);
      });

      it(`upsertMessage (open / catch-up merge): ${label}`, () => {
        const state = reducer(held(), upsertMessage(placeholder(extra)));
        check(state.messages[CONV].items[0], keeps);
      });
    }

    it("a plain re-delivery without include still keeps them (merge)", () => {
      const { files: _f, grants: _g, ...plain } = msg("message-1", "2024-01-01T00:00:01.000Z") as any;
      const state = reducer(held(), upsertMessage(plain));
      expect(state.messages[CONV].items[0].files).toEqual(files);
    });
  });
});

describe("chatSlice — deleted and removed placeholders (S#227)", () => {
  function stateWith(userId: string) {
    return baseState({
      messages: {
        "conversation-1": {
          items: [
            makeChatMessage({
              id: "message-1",
              userId,
              content: "hi",
              grants: { total: 5, count: 1, viewerTotal: 0 },
            }),
          ],
          loading: false,
          hasMore: false,
          oldestMessageId: "message-1",
          newestMessageId: "message-1",
        },
      },
    });
  }
  const first = (state: ChatState) => state.messages["conversation-1"].items[0];

  it("markMessageRemoved zeroes the grants summary, for the author too", () => {
    for (const currentUserId of ["user-1", "user-2"]) {
      const state = reducer(
        stateWith("user-1"),
        markMessageRemoved({ conversationId: "conversation-1", messageId: "message-1", currentUserId }),
      );
      expect(first(state).grants).toEqual({ total: 0, count: 0, viewerTotal: 0 });
    }
  });

  it("applyOwnDelete with no known user leaves the deleted placeholder, sender kept", () => {
    const state = reducer(
      stateWith("user-1"),
      applyOwnDelete({
        conversationId: "conversation-1",
        messageId: "message-1",
        currentUserId: null,
        deletedAt: "2024-01-02T00:00:00.000Z",
      }),
    );
    expect(first(state)).toMatchObject({
      userDeletedAt: "2024-01-02T00:00:00.000Z",
      userId: "user-1",
      content: null,
    });
    expect(first(state).moderationStatus).not.toBe("removed");
  });

  it("applyOwnDelete keeps a userDeletedAt the server already set", () => {
    const state0 = stateWith("user-1");
    state0.messages["conversation-1"].items[0].userDeletedAt = "2024-01-01T00:00:00.000Z";
    const state = reducer(
      state0,
      applyOwnDelete({
        conversationId: "conversation-1",
        messageId: "message-1",
        currentUserId: "user-1",
        deletedAt: "2024-01-02T00:00:00.000Z",
      }),
    );
    expect(first(state).userDeletedAt).toBe("2024-01-01T00:00:00.000Z");
  });

  it("message:deleted's server timestamp replaces a client-clock one", () => {
    const state0 = stateWith("user-1");
    state0.messages["conversation-1"].items[0].userDeletedAt = "2024-01-02T00:00:00.000Z";
    const state = reducer(
      state0,
      markMessageDeleted({
        conversationId: "conversation-1",
        messageId: "message-1",
        userDeletedAt: "2024-01-01T00:00:00.000Z",
      }),
    );
    expect(first(state).userDeletedAt).toBe("2024-01-01T00:00:00.000Z");
  });

  it("message:deleted zeroes a held grants summary, as the server does (S#548)", () => {
    const state0 = stateWith("user-1");
    (state0.messages["conversation-1"].items[0] as any).grants = { total: 5, count: 1, viewerTotal: 0 };
    const state = reducer(
      state0,
      markMessageDeleted({
        conversationId: "conversation-1",
        messageId: "message-1",
        userDeletedAt: "2024-01-01T00:00:00.000Z",
      }),
    );
    expect((first(state) as any).grants).toEqual({ total: 0, count: 0, viewerTotal: 0 });
  });
});

describe("chatSlice — a conversation preview's last message (S#227)", () => {
  function stateWithPreview(userId: string) {
    return baseState({
      conversationList: {
        items: [
          makeConversationPreview({
            id: "conversation-1",
            lastMessage: makePreviewLastMessage({
              id: "message-1",
              userId,
              content: "last words",
              files: [{ id: "file-1" } as never],
            }),
          }),
        ],
        loading: false,
        hasMore: false,
      } as never,
    });
  }
  const last = (state: ChatState) => state.conversationList.items[0].lastMessage!;

  it("becomes the deleted placeholder, sender kept", () => {
    const state = reducer(
      stateWithPreview("user-1"),
      markMessageDeleted({ conversationId: "conversation-1", messageId: "message-1", userDeletedAt: "2024-01-02T00:00:00.000Z" }),
    );
    expect(last(state)).toMatchObject({ content: null, userId: "user-1", userDeletedAt: "2024-01-02T00:00:00.000Z" });
    // A placeholder preview carries no files, but keeps the preview's shape.
    expect(last(state).files).toEqual([]);
    expect(last(state)).not.toHaveProperty("mentions");
    expect(last(state)).not.toHaveProperty("metadata");
  });

  it("becomes the removed placeholder, sender blanked, unless it's the viewer's own", () => {
    const others = reducer(
      stateWithPreview("user-1"),
      markMessageRemoved({ conversationId: "conversation-1", messageId: "message-1", currentUserId: "user-2" }),
    );
    expect(last(others)).toMatchObject({ moderationStatus: "removed", content: null, userId: null, user: null });

    const own = reducer(
      stateWithPreview("user-1"),
      markMessageRemoved({ conversationId: "conversation-1", messageId: "message-1", currentUserId: "user-1" }),
    );
    expect(last(own)).toMatchObject({ moderationStatus: "removed", content: "last words", userId: "user-1" });
  });
});

describe("chatSlice — an edit reaches every copy (S#227)", () => {
  it("patchMessage updates a preview's last message and a quoted copy", () => {
    const original = makeChatMessage({ id: "message-1", content: "before" });
    const state0 = baseState({
      conversationList: {
        items: [
          makeConversationPreview({
            id: "conversation-1",
            lastMessage: makePreviewLastMessage({ id: "message-1", content: "before" }),
          }),
        ],
        loading: false,
        hasMore: false,
      } as never,
      messages: {
        "conversation-1": {
          items: [makeChatMessage({ id: "message-2", quotedMessageId: "message-1", quotedMessage: original })],
          loading: false,
          hasMore: false,
          oldestMessageId: "message-2",
          newestMessageId: "message-2",
        },
      } as never,
    });
    const state = reducer(
      state0,
      patchMessage({ conversationId: "conversation-1", messageId: "message-1", patch: { content: "after" } }),
    );
    expect(state.conversationList.items[0].lastMessage!.content).toBe("after");
    expect(state.messages["conversation-1"].items[0].quotedMessage!.content).toBe("after");
  });

  it("patchMessage gives a preview's last message only its own fields, content cut to 100", () => {
    const state0 = baseState({
      conversationList: {
        items: [
          makeConversationPreview({
            id: "conversation-1",
            lastMessage: makePreviewLastMessage({ id: "message-1", content: "before" }),
          }),
        ],
        loading: false,
        hasMore: false,
      } as never,
    });
    const state = reducer(
      state0,
      patchMessage({
        conversationId: "conversation-1",
        messageId: "message-1",
        patch: { content: "x".repeat(150), mentions: [], metadata: {}, editedAt: "2024-01-02T00:00:00.000Z" },
      }),
    );
    const last = state.conversationList.items[0].lastMessage!;
    expect(last.content).toBe("x".repeat(100));
    expect(last).not.toHaveProperty("mentions");
    expect(last).not.toHaveProperty("metadata");
    expect(last).not.toHaveProperty("editedAt");
  });
});

describe("chatSlice — conversation writes merge into what's held", () => {
  const member = makeConversationMember({ id: "member-me", userId: "user-me", role: "admin" });

  it("setConversation keeps the loaded currentMember and memberCount", () => {
    const state0 = baseState({
      conversations: {
        "conversation-1": {
          data: makeConversation({ id: "conversation-1", currentMember: member, memberCount: 4 }),
          loading: false,
          error: null,
        },
      },
    });
    const state = reducer(
      state0,
      setConversation(makeConversation({ id: "conversation-1", name: "Renamed" })),
    );
    const data = state.conversations["conversation-1"].data!;
    expect(data.name).toBe("Renamed");
    expect(data.currentMember).toEqual(member);
    expect(data.memberCount).toBe(4);
  });

  it("setConversation still applies a field the incoming copy carries", () => {
    const state0 = baseState({
      conversations: {
        "conversation-1": {
          data: makeConversation({ id: "conversation-1", currentMember: member }),
          loading: false,
          error: null,
        },
      },
    });
    const state = reducer(
      state0,
      setConversation(makeConversation({ id: "conversation-1", currentMember: null })),
    );
    expect(state.conversations["conversation-1"].data!.currentMember).toBeNull();
  });

  it("insertConversationPreview keeps the loaded conversation's currentMember", () => {
    const state0 = baseState({
      conversations: {
        "conversation-1": {
          data: makeConversation({ id: "conversation-1", currentMember: member, memberCount: 4 }),
          loading: false,
          error: null,
        },
      },
    });
    const state = reducer(
      state0,
      insertConversationPreview(makeConversationPreview({ id: "conversation-1", memberCount: 5 })),
    );
    const data = state.conversations["conversation-1"].data!;
    expect(data.currentMember).toEqual(member);
    expect(data.memberCount).toBe(5);
  });

  it("setConversation drops a held avatarFile that is no longer the avatar, and keeps one that still is", () => {
    const file = { id: "file-1" } as any;
    const held = () =>
      baseState({
        conversations: {
          "conversation-1": {
            data: makeConversation({ id: "conversation-1", avatarFileId: "file-1", avatarFile: file }),
            loading: false,
            error: null,
          },
        },
      });
    // A refetch (no `avatarFile` key) after the avatar was replaced or removed.
    for (const avatarFileId of ["file-2", null]) {
      const state = reducer(held(), setConversation(makeConversation({ id: "conversation-1", avatarFileId })));
      expect("avatarFile" in state.conversations["conversation-1"].data!).toBe(false);
    }
    // A refetch while the avatar is the same.
    const same = reducer(held(), setConversation(makeConversation({ id: "conversation-1", avatarFileId: "file-1" })));
    expect(same.conversations["conversation-1"].data!.avatarFile).toEqual(file);
    // A preview naming another avatar.
    const viaPreview = reducer(
      held(),
      insertConversationPreview(makeConversationPreview({ id: "conversation-1", avatarFileId: "file-2" })),
    );
    expect("avatarFile" in viaPreview.conversations["conversation-1"].data!).toBe(false);
  });

  it("forgetCurrentMember removes the held currentMember key", () => {
    const state0 = baseState({
      conversations: {
        "conversation-1": {
          data: makeConversation({ id: "conversation-1", currentMember: member }),
          loading: false,
          error: null,
        },
      },
    });
    const state = reducer(state0, forgetCurrentMember("conversation-1"));
    expect("currentMember" in state.conversations["conversation-1"].data!).toBe(false);
  });
});

describe("chatSlice — applyOwnMute", () => {
  it("updates the inbox row's mute state and the loaded currentMember", () => {
    const member = makeConversationMember({ id: "member-me", userId: "user-me", mutedUntil: null, mutedForever: false });
    const state0 = baseState({
      conversationList: {
        items: [makeConversationPreview({ id: "conversation-1" })],
        loading: false,
        hasMore: false,
        cursor: null,
      },
      conversations: {
        "conversation-1": {
          data: makeConversation({ id: "conversation-1", currentMember: member }),
          loading: false,
          error: null,
        },
      },
    });
    const state = reducer(
      state0,
      applyOwnMute({
        conversationId: "conversation-1",
        currentMember: { ...member, mutedUntil: null, mutedForever: true },
      }),
    );
    expect(state.conversationList.items[0]).toMatchObject({ mutedUntil: null, mutedForever: true });
    expect(state.conversations["conversation-1"].data!.currentMember).toMatchObject({
      id: "member-me",
      mutedForever: true,
    });
  });
});

describe("chatSlice — held avatars survive copies without files (S#451)", () => {
  const CONV = "conversation-1";
  const avatar = { id: "avatar-1", originalPath: "https://x/a1" } as any;
  const newAvatar = { id: "avatar-2", originalPath: "https://x/a2" } as any;
  const withAvatar = makeUserSummary({ id: "user-1", avatarFileId: "avatar-1", avatarFile: avatar });
  // The same person as a response without `files` sends them: no `avatarFile` key.
  const noKey = (overrides: Record<string, unknown> = {}) => {
    const { avatarFile: _a, ...rest } = makeUserSummary({ id: "user-1", avatarFileId: "avatar-1" });
    return { ...rest, ...overrides } as any;
  };
  function held(extra: Record<string, unknown> = {}) {
    return makeChatMessage({ id: "message-1", conversationId: CONV, user: withAvatar, ...extra });
  }
  function stateWith(message: ReturnType<typeof makeChatMessage>) {
    return baseState({
      messages: {
        [CONV]: {
          items: [message],
          loading: false,
          hasMore: false,
          oldestMessageId: message.id,
          newestMessageId: message.id,
        },
      },
    });
  }
  const userOf = (state: ChatState) => state.messages[CONV].items[0].user;

  it("keeps the avatar when a send/edit copy without files arrives after the socket copy", () => {
    let state = stateWith(held());
    state = reducer(
      state,
      upsertMessage(makeChatMessage({ id: "message-1", conversationId: CONV, content: "edited", user: noKey() })),
    );
    expect(state.messages[CONV].items[0].content).toBe("edited");
    expect(userOf(state)?.avatarFile).toEqual(avatar);
  });

  it("drops the held avatar when the incoming copy has another avatarFileId and no avatarFile", () => {
    let state = stateWith(held());
    state = reducer(
      state,
      upsertMessage(makeChatMessage({ id: "message-1", conversationId: CONV, user: noKey({ avatarFileId: "avatar-2" }) })),
    );
    expect(userOf(state)?.avatarFileId).toBe("avatar-2");
    expect(userOf(state)).not.toHaveProperty("avatarFile");
  });

  it("takes the incoming avatarFile when the copy has the key: a new File, or null once removed", () => {
    let state = stateWith(held());
    state = reducer(
      state,
      upsertMessage(
        makeChatMessage({
          id: "message-1",
          conversationId: CONV,
          user: makeUserSummary({ id: "user-1", avatarFileId: "avatar-2", avatarFile: newAvatar }),
        }),
      ),
    );
    expect(userOf(state)?.avatarFile).toEqual(newAvatar);

    state = reducer(
      state,
      upsertMessage(
        makeChatMessage({
          id: "message-1",
          conversationId: CONV,
          user: makeUserSummary({ id: "user-1", avatarFileId: null, avatarFile: null }),
        }),
      ),
    );
    expect(userOf(state)?.avatarFile).toBeNull();
  });

  it("doesn't bring an avatar back onto a removed message's null user", () => {
    let state = stateWith(held());
    state = reducer(
      state,
      upsertMessage(
        makeChatMessage({ id: "message-1", conversationId: CONV, userId: null, user: null, moderationStatus: "removed" }),
      ),
    );
    expect(userOf(state)).toBeNull();
  });

  it("keeps the quoted message's sender avatar and files when the copy has neither", () => {
    const quoteFiles = [{ id: "qfile-1" }] as any;
    const quoted = {
      ...makeChatMessage({ id: "message-0", conversationId: CONV, user: withAvatar }),
      files: quoteFiles,
    } as any;
    let state = stateWith(held({ quotedMessage: quoted, quotedMessageId: "message-0" }));
    const { files: _f, ...quotedNoFiles } = quoted;
    state = reducer(
      state,
      upsertMessage(
        makeChatMessage({
          id: "message-1",
          conversationId: CONV,
          user: noKey(),
          quotedMessageId: "message-0",
          quotedMessage: { ...quotedNoFiles, user: noKey() },
        }),
      ),
    );
    const quote = state.messages[CONV].items[0].quotedMessage as any;
    expect(quote.user.avatarFile).toEqual(avatar);
    expect(quote.files).toEqual(quoteFiles);
  });

  it("keeps held avatars when a page is refetched without files", () => {
    let state = stateWith(held());
    state = reducer(
      state,
      replaceMessages({
        conversationId: CONV,
        messages: [makeChatMessage({ id: "message-1", conversationId: CONV, user: noKey() })],
        hasMore: false,
      }),
    );
    expect(userOf(state)?.avatarFile).toEqual(avatar);
  });

  it("drops held avatars on a refetched page whose sender changed their avatar", () => {
    let state = stateWith(held());
    state = reducer(
      state,
      replaceMessages({
        conversationId: CONV,
        messages: [makeChatMessage({ id: "message-1", conversationId: CONV, user: noKey({ avatarFileId: "avatar-2" }) })],
        hasMore: false,
      }),
    );
    expect(userOf(state)).not.toHaveProperty("avatarFile");
  });
});
