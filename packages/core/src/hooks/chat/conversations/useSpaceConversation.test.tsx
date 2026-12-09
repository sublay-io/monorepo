import { describe, it, expect, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeConversation,
  makeAuthUser,
} from "../../../test-utils";
import { setUser } from "../../../store/slices/authSlice";
import { resetAccountScopedState } from "../../../store/actions";
import useSpaceConversation from "./useSpaceConversation";
import {
  applyConversationUpdate,
  selectConversation,
} from "../../../store/slices/chatSlice";

afterEach(() => {
  resetAxiosMocks();
});

describe("useSpaceConversation", () => {
  it("fetches a space's conversation on mount and stores it in the chat slice", async () => {
    const conversation = makeConversation({ type: "space", spaceId: "space-1" });

    const { result, store, axiosPrivate } = renderHookWithAxios(
      () => useSpaceConversation({ spaceId: "space-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", conversation),
      },
    );

    await waitFor(() => expect(result.current.conversation).toEqual(conversation));
    expect(result.current.loading).toBe(false);
    expect(selectConversation(conversation.id)(store.getState())).toEqual(conversation);

    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/spaces/space-1/conversation");
  });

  it("reflects later store updates to the conversation (live updates)", async () => {
    const conversation = makeConversation({ type: "space", spaceId: "space-1", name: "Old" });

    const { result, store } = renderHookWithAxios(
      () => useSpaceConversation({ spaceId: "space-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", conversation),
      },
    );

    await waitFor(() => expect(result.current.conversation?.name).toBe("Old"));

    act(() => {
      store.dispatch(applyConversationUpdate({ conversationId: conversation.id, name: "New" }));
    });

    expect(result.current.conversation?.name).toBe("New");
  });

  it("does not show the previous space's conversation after spaceId changes", async () => {
    const first = makeConversation({ type: "space", spaceId: "space-1" });
    const second = makeConversation({ type: "space", spaceId: "space-2" });

    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      ({ spaceId }: { spaceId: string }) => useSpaceConversation({ spaceId }),
      {
        initialProps: { spaceId: "space-1" },
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", first),
      },
    );

    await waitFor(() => expect(result.current.conversation?.id).toBe(first.id));

    axiosPrivate.mockResponse("get", second);
    rerender({ spaceId: "space-2" });

    expect(result.current.conversation).toBeNull();
    await waitFor(() => expect(result.current.conversation?.id).toBe(second.id));
  });

  it("loads it again after the signed-in user changes (the chat store is cleared)", async () => {
    const asA = makeConversation({ id: "conv-1", type: "space", spaceId: "space-1", name: "A" });
    const asB = makeConversation({ id: "conv-1", type: "space", spaceId: "space-1", name: "B" });
    const { result, store, axiosPrivate } = renderHookWithAxios(
      () => useSpaceConversation({ spaceId: "space-1" }),
      {
        user: makeAuthUser({ id: "user-a" }),
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", asA),
      },
    );
    await waitFor(() => expect(result.current.conversation?.name).toBe("A"));

    axiosPrivate.mockResponse("get", asB);
    act(() => {
      store.dispatch(resetAccountScopedState());
      store.dispatch(setUser(makeAuthUser({ id: "user-b" })));
    });
    await waitFor(() => expect(result.current.conversation?.name).toBe("B"));
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("does not throw and leaves conversation unset when the fetch fails", async () => {
    const { result } = renderHookWithAxios(
      () => useSpaceConversation({ spaceId: "space-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockError("get", 500, { message: "Internal error" }),
      },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.conversation).toBeNull();
  });

  it("does not fetch when there is no space ID", () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useSpaceConversation({ spaceId: "" }),
    );

    expect(result.current.loading).toBe(false);
    expect(axiosPrivate.calls("get")).toHaveLength(0);
  });
});
