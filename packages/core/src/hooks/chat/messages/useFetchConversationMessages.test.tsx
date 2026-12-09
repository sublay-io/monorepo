import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeChatMessage } from "../../../test-utils";
import useFetchConversationMessages, {
  type FetchConversationMessagesResponse,
} from "./useFetchConversationMessages";

afterEach(() => {
  resetAxiosMocks();
});

function makePage(
  overrides: Partial<FetchConversationMessagesResponse> = {},
): FetchConversationMessagesResponse {
  return {
    data: [makeChatMessage()],
    pagination: { hasMore: false },
    ...overrides,
  };
}

describe("useFetchConversationMessages", () => {
  it("fetches a page of messages with the expected default params", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchConversationMessages());

    const page = makePage();
    axiosPrivate.mockResponse("get", page);

    let returned: FetchConversationMessagesResponse | undefined;
    await act(async () => {
      returned = await result.current({ conversationId: "conversation-1" });
    });

    expect(returned).toEqual(page);

    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/chat/conversations/conversation-1/messages");
    expect(call.config?.params).toMatchObject({ limit: 50 });
    expect(call.config?.params).not.toHaveProperty("parentMessageId");
    expect(call.config?.params).not.toHaveProperty("before");
    expect(call.config?.params).not.toHaveProperty("after");
  });

  it("includes optional params when provided", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchConversationMessages());

    axiosPrivate.mockResponse("get", makePage());

    await act(async () => {
      await result.current({
        conversationId: "conversation-1",
        parentMessageId: "message-1",
        before: "message-0",
        limit: 20,
        sortDir: "asc",
        include: "files",
        filters: { hasReplies: true },
        spaceReputation: { spaceId: "space-1", includeDescendants: true },
      });
    });

    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params).toMatchObject({
      limit: 20,
      sortDir: "asc",
      parentMessageId: "message-1",
      before: "message-0",
      include: "files",
      filters: { hasReplies: true },
      spaceReputationId: "space-1",
      spaceReputationDescendants: true,
    });
  });

  it("sends include=grants for a single value", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchConversationMessages());

    axiosPrivate.mockResponse("get", makePage());

    await act(async () => {
      await result.current({
        conversationId: "conversation-1",
        include: "grants",
      });
    });

    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params.include).toBe("grants");
  });

  it("joins an include array into one comma-separated param", async () => {
    // The endpoint takes a single `include`; the server splits on commas.
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchConversationMessages());

    axiosPrivate.mockResponse("get", makePage());

    await act(async () => {
      await result.current({
        conversationId: "conversation-1",
        include: ["files", "grants"],
      });
    });

    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params.include).toBe("files,grants");
  });

  it("omits include entirely when it isn't given", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchConversationMessages());

    axiosPrivate.mockResponse("get", makePage());

    await act(async () => {
      await result.current({ conversationId: "conversation-1" });
    });

    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params).not.toHaveProperty("include");
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchConversationMessages());

    axiosPrivate.mockError("get", 500, { message: "Internal error" });

    await expect(
      result.current({ conversationId: "conversation-1" }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("throws before making a request when there is no project", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useFetchConversationMessages(),
      { projectId: "" },
    );

    await expect(
      result.current({ conversationId: "conversation-1" }),
    ).rejects.toThrow("No project specified");
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });

  it("throws before making a request when there is no conversationId", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchConversationMessages());

    await expect(
      result.current({ conversationId: "" }),
    ).rejects.toThrow("No conversation specified");
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });
});
