import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeConversationPreview } from "../../test-utils";
import useMarkConversationAsRead from "./useMarkConversationAsRead";
import { setConversationList } from "../../store/slices/chatSlice";

afterEach(() => {
  resetAxiosMocks();
});

describe("useMarkConversationAsRead", () => {
  it("clears the local unread count immediately and posts the read receipt", async () => {
    const preview = makeConversationPreview({ id: "conversation-1", unreadCount: 5 });

    const { result, store, axiosPrivate } = renderHookWithAxios(() =>
      useMarkConversationAsRead({ conversationId: "conversation-1" }),
    );
    act(() => {
      store.dispatch(setConversationList([preview]));
    });

    axiosPrivate.mockResponse("post", {});

    await act(async () => {
      await result.current({ messageId: "message-1" });
    });

    expect(store.getState().sublay.chat.conversationList.items[0].unreadCount).toBe(0);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/chat/conversations/conversation-1/read");
    expect(call.body).toEqual({ messageId: "message-1" });
  });

  it("rejects when the server request fails, and the local clear stays", async () => {
    const preview = makeConversationPreview({ id: "conversation-1", unreadCount: 5 });

    const { result, store, axiosPrivate } = renderHookWithAxios(() =>
      useMarkConversationAsRead({ conversationId: "conversation-1" }),
    );
    act(() => {
      store.dispatch(setConversationList([preview]));
    });

    axiosPrivate.mockError("post", 500, { message: "Internal error" });

    let caught: unknown;
    await act(async () => {
      caught = await result.current({ messageId: "message-1" }).catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", status: 500 });

    expect(store.getState().sublay.chat.conversationList.items[0].unreadCount).toBe(0);
  });

  it("refuses before clearing anything: no conversation → sdk/not-loaded, no message → sdk/invalid-input, no project → code-less", async () => {
    const preview = makeConversationPreview({ id: "conversation-1", unreadCount: 5 });
    const noConversation = renderHookWithAxios(() =>
      useMarkConversationAsRead({ conversationId: "" }),
    );
    await expect(noConversation.result.current({ messageId: "message-1" })).rejects.toMatchObject({
      code: "sdk/not-loaded",
    });
    expect(noConversation.axiosPrivate.calls("post")).toHaveLength(0);
    resetAxiosMocks();

    const noMessage = renderHookWithAxios(() =>
      useMarkConversationAsRead({ conversationId: "conversation-1" }),
    );
    act(() => {
      noMessage.store.dispatch(setConversationList([preview]));
    });
    await expect(noMessage.result.current({ messageId: "" })).rejects.toMatchObject({
      code: "sdk/invalid-input",
    });
    expect(noMessage.store.getState().sublay.chat.conversationList.items[0].unreadCount).toBe(5);
    resetAxiosMocks();

    const noProject = renderHookWithAxios(
      () => useMarkConversationAsRead({ conversationId: "conversation-1" }),
      { projectId: "" },
    );
    const caught = await noProject.result.current({ messageId: "message-1" }).catch((e: unknown) => e);
    expect(caught).toMatchObject({ name: "SublayError" });
    expect((caught as { code?: string }).code).toBeUndefined();
  });
});
