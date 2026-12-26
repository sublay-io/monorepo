import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeConversationMember, makeUserSummary } from "../../../test-utils";
import useConversationMembers from "./useConversationMembers";

afterEach(() => {
  resetAxiosMocks();
});

describe("useConversationMembers", () => {
  it("fetches members on mount", async () => {
    const member = makeConversationMember();

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [member] }),
      },
    );

    await waitFor(() => expect(result.current.members).toEqual([member]));
    expect(result.current.loading).toBe(false);

    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/chat/conversations/conversation-1/members");
  });

  it("asks for the first page of 50", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [], pagination: { hasMore: false } }),
      },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    const [call] = axiosPrivate.calls("get");
    expect(call.config?.params).toMatchObject({ page: 1, limit: 50 });
    expect(result.current.hasMore).toBe(false);
  });

  it("loadMore appends the next page while hasMore is true, then stops", async () => {
    const first = [makeConversationMember({ userId: "user-1" }), makeConversationMember({ userId: "user-2" })];
    const second = [
      // Already listed (a live update, or an earlier page): merged, not doubled.
      makeConversationMember({ userId: "user-2" }),
      makeConversationMember({ userId: "user-3" }),
    ];

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: first, pagination: { hasMore: true } }),
      },
    );
    await waitFor(() => expect(result.current.members).toHaveLength(2));
    expect(result.current.hasMore).toBe(true);

    axiosPrivate.mockResponse("get", { data: second, pagination: { hasMore: false } });
    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.members.map((m) => m.userId)).toEqual(["user-1", "user-2", "user-3"]);
    expect(result.current.hasMore).toBe(false);
    const calls = axiosPrivate.calls("get");
    expect(calls).toHaveLength(2);
    expect(calls[1]?.config?.params).toMatchObject({ page: 2, limit: 50 });

    // Nothing left: loadMore makes no request.
    await act(async () => {
      await result.current.loadMore();
    });
    expect(axiosPrivate.calls("get")).toHaveLength(2);
  });

  it("a failed first page sets error and keeps hasMore; loadMore retries it as the first page", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockError("get", 500, { error: "boom" }),
      },
    );
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.hasMore).toBe(true);
    expect(result.current.members).toEqual([]);

    const member = makeConversationMember({ userId: "user-1" });
    axiosPrivate.mockResponse("get", { data: [member], pagination: { hasMore: false } });
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.members).toEqual([member]);
    expect(result.current.hasMore).toBe(false);
    expect(axiosPrivate.calls("get")[1]?.config?.params).toMatchObject({ page: 1 });
  });

  it("a failed later page is retried as the same page", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", {
            data: [makeConversationMember({ userId: "user-1" })],
            pagination: { hasMore: true },
          }),
      },
    );
    await waitFor(() => expect(result.current.members).toHaveLength(1));

    axiosPrivate.mockError("get", 500, { error: "boom" });
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.error).not.toBeNull();
    expect(result.current.hasMore).toBe(true);

    axiosPrivate.mockResponse("get", {
      data: [makeConversationMember({ userId: "user-2" })],
      pagination: { hasMore: false },
    });
    await act(async () => {
      await result.current.loadMore();
    });
    const pages = axiosPrivate.calls("get").map((c) => c.config?.params?.page);
    expect(pages).toEqual([1, 2, 2]);
    expect(result.current.members.map((m) => m.userId)).toEqual(["user-1", "user-2"]);
  });

  it("refetch reloads from the first page, replacing the list", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", {
            data: [makeConversationMember({ userId: "user-1" })],
            pagination: { hasMore: true },
          }),
      },
    );
    await waitFor(() => expect(result.current.members).toHaveLength(1));

    const fresh = makeConversationMember({ userId: "user-5" });
    axiosPrivate.mockResponse("get", { data: [fresh], pagination: { hasMore: false } });
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.members).toEqual([fresh]);
    expect(result.current.hasMore).toBe(false);
    expect(axiosPrivate.calls("get")[1]?.config?.params).toMatchObject({ page: 1 });
  });

  it("after a failed refetch, loadMore retries page 1", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", {
            data: [makeConversationMember({ userId: "user-1" })],
            pagination: { hasMore: true },
          }),
      },
    );
    await waitFor(() => expect(result.current.members).toHaveLength(1));
    axiosPrivate.mockResponse("get", {
      data: [makeConversationMember({ userId: "user-2" })],
      pagination: { hasMore: false },
    });
    await act(async () => {
      await result.current.loadMore();
    });

    axiosPrivate.mockError("get", 500, { error: "boom" });
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error).not.toBeNull();
    expect(result.current.hasMore).toBe(true);

    const fresh = makeConversationMember({ userId: "user-7" });
    axiosPrivate.mockResponse("get", { data: [fresh], pagination: { hasMore: false } });
    await act(async () => {
      await result.current.loadMore();
    });
    const pages = axiosPrivate.calls("get").map((c) => c.config?.params?.page);
    expect(pages).toEqual([1, 2, 1, 1]);
    expect(result.current.members).toEqual([fresh]);
    expect(result.current.error).toBeNull();
  });

  it("a loadMore kept from before a conversation change does nothing", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      ({ id }: { id: string }) => useConversationMembers({ conversationId: id }),
      {
        initialProps: { id: "conversation-1" },
        beforeRender: ({ axiosPrivate }: any) =>
          axiosPrivate.mockResponse("get", {
            data: [makeConversationMember({ userId: "user-1" })],
            pagination: { hasMore: true },
          }),
      } as any,
    );
    await waitFor(() => expect(result.current.members).toHaveLength(1));
    const staleLoadMore = result.current.loadMore;

    const other = makeConversationMember({ userId: "user-9", conversationId: "conversation-2" });
    axiosPrivate.mockResponse("get", { data: [other], pagination: { hasMore: false } });
    rerender({ id: "conversation-2" });
    await waitFor(() => expect(result.current.members).toEqual([other]));

    await act(async () => {
      await staleLoadMore();
    });
    expect(axiosPrivate.calls("get")).toHaveLength(2);
    expect(result.current.members).toEqual([other]);
    expect(result.current.hasMore).toBe(false);
  });

  it("drops a page that arrives after the conversation changed", async () => {
    let resolveFirst: (v: unknown) => void = () => {};
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      ({ id }: { id: string }) => useConversationMembers({ conversationId: id }),
      {
        initialProps: { id: "conversation-1" },
        beforeRender: ({ axiosPrivate }: { axiosPrivate: { instance: { get: unknown } } }) => {
          const spy = axiosPrivate.instance.get as any;
          spy.mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)));
        },
      } as any,
    );

    const other = makeConversationMember({ userId: "user-9", conversationId: "conversation-2" });
    axiosPrivate.mockResponse("get", { data: [other], pagination: { hasMore: false } });
    rerender({ id: "conversation-2" });
    await waitFor(() => expect(result.current.members).toEqual([other]));

    await act(async () => {
      resolveFirst({ data: { data: [makeConversationMember({ userId: "user-1" })], pagination: { hasMore: true } } });
    });
    expect(result.current.members).toEqual([other]);
    expect(result.current.hasMore).toBe(false);
  });

  it("adds a member", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { data: [] }),
      },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    const newMember = makeConversationMember({ userId: "user-2" });
    axiosPrivate.mockResponse("post", newMember);

    let returned;
    await act(async () => {
      returned = await result.current.addMember({ userId: "user-2" });
    });

    expect(returned).toEqual(newMember);
    expect(result.current.members).toEqual([newMember]);
    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/chat/conversations/conversation-1/members");
    expect(call.body).toEqual({ userId: "user-2", include: ["files"] });
  });

  it("removes a member", async () => {
    const member = makeConversationMember({ userId: "user-2" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [member] }),
      },
    );
    await waitFor(() => expect(result.current.members).toEqual([member]));

    axiosPrivate.mockResponse("delete", undefined, 204);

    await act(async () => {
      await result.current.removeMember({ userId: "user-2" });
    });

    expect(result.current.members).toEqual([]);
    const [call] = axiosPrivate.calls("delete");
    expect(call.url).toBe("/test-project/chat/conversations/conversation-1/members/user-2");
  });

  it("changes a member's role", async () => {
    const member = makeConversationMember({ userId: "user-2", role: "member" });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [member] }),
      },
    );
    await waitFor(() => expect(result.current.members).toEqual([member]));

    const updated = { ...member, role: "admin" as const };
    axiosPrivate.mockResponse("patch", updated);

    let returned;
    await act(async () => {
      returned = await result.current.changeRole({ userId: "user-2", role: "admin" });
    });

    expect(returned).toEqual(updated);
    expect(result.current.members).toEqual([updated]);
    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/chat/conversations/conversation-1/members/user-2/role");
  });

  it("leaves the conversation", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { data: [] }),
      },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    axiosPrivate.mockResponse("delete", undefined, 204);

    await act(async () => {
      await result.current.leave();
    });

    const [call] = axiosPrivate.calls("delete");
    expect(call.url).toBe("/test-project/chat/conversations/conversation-1/members/me");
  });

  it("upsertMember and removeMemberLocally manage state without an API call", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { data: [] }),
      },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    const member = makeConversationMember({ userId: "user-3" });
    act(() => {
      result.current.upsertMember(member);
    });
    expect(result.current.members).toEqual([member]);

    act(() => {
      result.current.removeMemberLocally({ userId: "user-3" });
    });
    expect(result.current.members).toEqual([]);

    expect(axiosPrivate.calls("post")).toHaveLength(0);
    expect(axiosPrivate.calls("delete")).toHaveLength(0);
  });

  it("keeps a listed member's user when the add, role change or member:joined row has none", async () => {
    const user = makeUserSummary({ id: "user-2", name: "Sam", username: "sam" });
    const listed = makeConversationMember({ userId: "user-2", role: "member", isActive: false, user });

    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [listed] }),
      },
    );
    await waitFor(() => expect(result.current.members).toEqual([listed]));

    const { user: _omit, ...row } = listed;

    axiosPrivate.mockResponse("post", { ...row, isActive: true });
    await act(async () => {
      await result.current.addMember({ userId: "user-2" });
    });
    expect(result.current.members).toEqual([{ ...listed, isActive: true }]);

    axiosPrivate.mockResponse("patch", { ...row, isActive: true, role: "admin" });
    await act(async () => {
      await result.current.changeRole({ userId: "user-2", role: "admin" });
    });
    expect(result.current.members[0]).toMatchObject({ role: "admin", user });

    const { mutedUntil: _m, mutedForever: _f, ...joined } = { ...row, isActive: true, role: "member" as const };
    act(() => {
      result.current.upsertMember(joined);
    });
    expect(result.current.members).toEqual([{ ...listed, isActive: true, role: "member" }]);
  });

  it("keeps the listed spaceReputation when a member:joined user summary has none", async () => {
    const listedUser = makeUserSummary({ id: "user-2", name: "Sam", spaceReputation: 42 });
    const listed = makeConversationMember({ userId: "user-2", isActive: false, user: listedUser });

    const { result } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [listed] }),
      },
    );
    await waitFor(() => expect(result.current.members).toEqual([listed]));

    // The live row's user: a fresh summary (new name, an avatarFile), no reputation.
    const { spaceReputation: _r, ...freshUser } = { ...listedUser, name: "Samuel", avatarFile: null };
    const { mutedUntil: _m, mutedForever: _f, ...joined } = { ...listed, isActive: true, user: freshUser };
    act(() => {
      result.current.upsertMember(joined);
    });
    expect(result.current.members[0].user).toEqual({ ...freshUser, spaceReputation: 42 });
    expect(result.current.members[0].isActive).toBe(true);
  });

  it("takes the incoming spaceReputation when the incoming user has one", async () => {
    const listed = makeConversationMember({
      userId: "user-2",
      user: makeUserSummary({ id: "user-2", spaceReputation: 42 }),
    });
    const { result } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [listed] }),
      },
    );
    await waitFor(() => expect(result.current.members).toEqual([listed]));

    act(() => {
      result.current.upsertMember({
        ...listed,
        user: makeUserSummary({ id: "user-2", spaceReputation: 7 }),
      });
    });
    expect(result.current.members[0].user?.spaceReputation).toBe(7);
  });

  it("rejects and rethrows when adding a member fails", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { data: [] }),
      },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    axiosPrivate.mockError("post", 500, { message: "Internal error" });

    await expect(result.current.addMember({ userId: "user-2" })).rejects.toMatchObject({
      status: 500,
    });
    expect(result.current.members).toEqual([]);
  });

  it("a failed action rejects without logging", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { data: [] }),
      },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    for (const [run, method] of [
      [() => result.current.addMember({ userId: "user-2" }), "post"],
      [() => result.current.removeMember({ userId: "user-2" }), "delete"],
      [() => result.current.leave(), "delete"],
      [() => result.current.changeRole({ userId: "user-2", role: "admin" }), "patch"],
    ] as const) {
      axiosPrivate.mockError(method, 403, { error: "No.", code: "chat/forbidden" });
      await expect(run()).rejects.toMatchObject({ name: "SublayError", code: "chat/forbidden" });
    }
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("guards: no project rejects without a code, no conversation → sdk/not-loaded, no userId → sdk/invalid-input", async () => {
    const noProject = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      { projectId: "" },
    );
    for (const run of [
      () => noProject.result.current.addMember({ userId: "user-2" }),
      () => noProject.result.current.removeMember({ userId: "user-2" }),
      () => noProject.result.current.leave(),
      () => noProject.result.current.changeRole({ userId: "user-2", role: "admin" }),
    ]) {
      const caught = await run().catch((e: unknown) => e);
      expect(caught).toMatchObject({ name: "SublayError" });
      expect((caught as { code?: string }).code).toBeUndefined();
    }
    resetAxiosMocks();

    const noConversation = renderHookWithAxios(() =>
      useConversationMembers({ conversationId: "" }),
    );
    for (const run of [
      () => noConversation.result.current.addMember({ userId: "user-2" }),
      () => noConversation.result.current.removeMember({ userId: "user-2" }),
      () => noConversation.result.current.leave(),
      () => noConversation.result.current.changeRole({ userId: "user-2", role: "admin" }),
    ]) {
      await expect(run()).rejects.toMatchObject({ code: "sdk/not-loaded" });
    }
    resetAxiosMocks();

    const withConversation = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      { beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { data: [] }) },
    );
    await waitFor(() => expect(withConversation.result.current.loading).toBe(false));
    for (const run of [
      () => withConversation.result.current.addMember({ userId: "" }),
      () => withConversation.result.current.removeMember({ userId: "" }),
      () => withConversation.result.current.changeRole({ userId: "", role: "admin" }),
    ]) {
      await expect(run()).rejects.toMatchObject({ code: "sdk/invalid-input" });
    }
    expect(withConversation.axiosPrivate.calls("post")).toHaveLength(0);
    expect(withConversation.axiosPrivate.calls("delete")).toHaveLength(0);
  });
});
