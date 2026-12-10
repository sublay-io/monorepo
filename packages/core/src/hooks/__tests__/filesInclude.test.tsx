import { useContext } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeAuthUser,
  makeComment,
  makeConversation,
  makeConversationMember,
  makeEntity,
  makeSpaceDetailed,
  makeChatMessage,
} from "../../test-utils";
import { makeProvidersWrapper } from "../../context/testHelpers";
import { SpaceProvider, SpaceContext } from "../../context/space-context";
import { selectConversation } from "../../store/slices/chatSlice";
import useSendMessage from "../chat/messages/useSendMessage";
import useEditMessage from "../chat/messages/useEditMessage";
import useFetchConversation from "../chat/conversations/useFetchConversation";
import useFetchConversationPreview from "../chat/conversations/useFetchConversationPreview";
import useCreateDirectConversation from "../chat/conversations/useCreateDirectConversation";
import useConversation from "../chat/conversations/useConversation";
import useConversationMembers from "../chat/conversations/useConversationMembers";
import useCreateComment from "../comments/useCreateComment";
import useUpdateComment from "../comments/useUpdateComment";
import useCreateEntity from "../entities/useCreateEntity";
import usePublishDraft from "../entities/usePublishDraft";
import useFetchModeratedReports from "../reports/useFetchModeratedReports";
import useUpdateSpace, { mergeSpaceUpdate } from "../spaces/useUpdateSpace";
import { authUserToSummary } from "../../utils/userSummary";

afterEach(() => {
  resetAxiosMocks();
});

const png = () => new File(["x"], "a.png", { type: "image/png" });

describe("chat hooks always ask for files (S#451)", () => {
  it("sendMessage sends include files, in JSON and as a multipart field", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useSendMessage({ conversationId: "conversation-1" }),
      { user: makeAuthUser() },
    );
    axiosPrivate.mockResponse("post", makeChatMessage());
    axiosPrivate.mockResponse("post", makeChatMessage({ id: "message-2" }));

    await act(async () => {
      await result.current({ content: "hi" });
    });
    await act(async () => {
      await result.current({
        content: "pic",
        images: { files: [png()], options: { mode: "original" } } as never,
      });
    });

    const [json, multipart] = axiosPrivate.calls("post");
    expect((json.body as Record<string, unknown>).include).toEqual(["files"]);
    expect((multipart.body as FormData).get("include")).toBe("files");
  });

  it("the optimistic sender is the signed-in user as a user summary", () => {
    const authUser = makeAuthUser({ avatarFile: { id: "avatar-1" } as never });
    const sender = authUserToSummary(authUser);
    expect(sender).toMatchObject({
      id: authUser.id,
      avatarFileId: "avatar-1",
      avatarFile: { id: "avatar-1" },
    });
    expect(sender).not.toHaveProperty("bio");
    expect(sender).not.toHaveProperty("email");
  });

  it("editMessage sends include files", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useEditMessage());
    axiosPrivate.mockResponse("patch", makeChatMessage());
    await act(async () => {
      await result.current({ conversationId: "conversation-1", messageId: "message-1", content: "x" });
    });
    expect(axiosPrivate.calls("patch")[0].body).toEqual({
      content: "x",
      gif: undefined,
      mentions: undefined,
      metadata: undefined,
      include: ["files"],
    });
  });

  it("conversation reads and the direct create ask for files", async () => {
    const fetchConv = renderHookWithAxios(() => useFetchConversation());
    fetchConv.axiosPrivate.mockResponse("get", makeConversation());
    await act(async () => {
      await fetchConv.result.current({ conversationId: "conversation-1" });
    });
    expect(fetchConv.axiosPrivate.calls("get")[0].config?.params).toEqual({ include: "files" });

    const preview = renderHookWithAxios(() => useFetchConversationPreview());
    preview.axiosPrivate.mockResponse("get", {});
    await act(async () => {
      await preview.result.current({ conversationId: "conversation-1" });
    });
    expect(preview.axiosPrivate.calls("get")[0].config?.params).toEqual({ include: "files" });

    const direct = renderHookWithAxios(() => useCreateDirectConversation());
    direct.axiosPrivate.mockResponse("post", makeConversation(), 201);
    await act(async () => {
      await direct.result.current({ userId: "user-2" });
    });
    expect(direct.axiosPrivate.calls("post")[0].body).toEqual({ userId: "user-2", include: ["files"] });
  });

  it("the members list asks for files on every page, and role changes too", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(
      () => useConversationMembers({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) =>
          axiosPrivate.mockResponse("get", { data: [], pagination: { hasMore: false } }),
      },
    );
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));
    expect(axiosPrivate.calls("get")[0].config?.params.include).toBe("files");

    axiosPrivate.mockResponse("patch", makeConversationMember({ userId: "user-2" }));
    await act(async () => {
      await result.current.changeRole({ userId: "user-2", role: "admin" });
    });
    expect(axiosPrivate.calls("patch")[0].body).toEqual({ role: "admin", include: ["files"] });
  });

  it("removing a conversation's avatar leaves no stale avatarFile on the held conversation", async () => {
    const held = makeConversation({
      id: "conversation-1",
      avatarFileId: "avatar-1",
      avatarFile: { id: "avatar-1" } as never,
      currentMember: null,
    });
    const { result, axiosPrivate, store } = renderHookWithAxios(
      () => useConversation({ conversationId: "conversation-1" }),
      {
        beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", held),
      },
    );
    await waitFor(() =>
      expect(selectConversation("conversation-1")(store.getState())?.avatarFile).toEqual({ id: "avatar-1" }),
    );

    // The update asked for files, so the removed avatar comes back as null.
    axiosPrivate.mockResponse("patch", { ...held, avatarFileId: null, avatarFile: null });
    await act(async () => {
      await result.current.update({ removeFileIds: ["avatar-1"] });
    });
    expect(axiosPrivate.calls("patch")[0].body).toEqual({ removeFileIds: ["avatar-1"], include: ["files"] });
    const after = selectConversation("conversation-1")(store.getState());
    expect(after?.avatarFileId).toBeNull();
    expect(after?.avatarFile).toBeNull();
  });
});

describe("create and update hooks send include (S#451)", () => {
  it("createComment sends a given include, and adds files when it uploads", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateComment(), {
      user: makeAuthUser(),
    });
    axiosPrivate.mockResponse("post", makeComment());
    axiosPrivate.mockResponse("post", makeComment());
    axiosPrivate.mockResponse("post", makeComment());

    await act(async () => {
      await result.current({ entityId: "entity-1", content: "plain" });
    });
    await act(async () => {
      await result.current({ entityId: "entity-1", content: "asked", include: "files" });
    });
    await act(async () => {
      await result.current({
        entityId: "entity-1",
        content: "upload",
        images: { files: [png()], options: { mode: "original" } } as never,
      });
    });

    const [plain, asked, upload] = axiosPrivate.calls("post");
    expect(plain.body).not.toHaveProperty("include");
    expect((asked.body as Record<string, unknown>).include).toBe("files");
    expect((upload.body as FormData).get("include")).toBe("files");
  });

  it("updateComment sends include in its body", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateComment());
    axiosPrivate.mockResponse("patch", makeComment());
    await act(async () => {
      await result.current({ commentId: "comment-1", content: "x", include: "files" });
    });
    expect(axiosPrivate.calls("patch")[0].body).toEqual({ content: "x", include: "files" });
  });

  it("createEntity sends a given include, and adds files when it uploads", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useCreateEntity());
    axiosPrivate.mockResponse("post", makeEntity());
    axiosPrivate.mockResponse("post", makeEntity());
    axiosPrivate.mockResponse("post", makeEntity());

    await act(async () => {
      await result.current({ title: "plain" });
    });
    await act(async () => {
      await result.current({ title: "asked", include: ["files"] });
    });
    await act(async () => {
      await result.current({
        title: "upload",
        files: { files: [png()] } as never,
      });
    });

    const [plain, asked, upload] = axiosPrivate.calls("post");
    expect(plain.body).not.toHaveProperty("include");
    expect((asked.body as Record<string, unknown>).include).toEqual(["files"]);
    expect((upload.body as FormData).get("include")).toBe("files");
  });

  it("publishDraft sends include in its body", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => usePublishDraft());
    axiosPrivate.mockResponse("post", makeEntity());
    axiosPrivate.mockResponse("post", makeEntity());
    await act(async () => {
      await result.current({ entityId: "entity-1" });
    });
    await act(async () => {
      await result.current({ entityId: "entity-1", include: "files" });
    });
    const [plain, asked] = axiosPrivate.calls("post");
    expect(plain.body).toEqual({});
    expect(asked.body).toEqual({ include: "files" });
  });

  it("the moderation queue always asks for files", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchModeratedReports());
    axiosPrivate.mockResponse("get", { data: [], pagination: {} });
    await act(async () => {
      await result.current({ spaceId: "space-1" });
    });
    expect(axiosPrivate.calls("get")[0].config?.params).toEqual({ spaceId: "space-1", include: "files" });
  });
});

describe("space updates keep no stale image (S#451)", () => {
  it("removing the avatar leaves no stale avatarFile in the SpaceProvider", async () => {
    const space = makeSpaceDetailed({
      id: "space-1",
      avatarFileId: "avatar-1",
      avatarFile: { id: "avatar-1" } as never,
    });
    const { Wrapper, axiosPrivate } = makeProvidersWrapper({
      beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { breadcrumb: [] }),
    });
    const { result } = renderHook(
      () => ({ updateSpace: useUpdateSpace(), context: useContext(SpaceContext) }),
      {
        wrapper: ({ children }) => (
          <Wrapper>
            <SpaceProvider space={space}>{children}</SpaceProvider>
          </Wrapper>
        ),
      },
    );
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    const { parentSpace: _p, childSpaces: _c, ...base } = space;
    axiosPrivate.mockResponse("patch", { ...base, avatarFileId: null, avatarFile: null, bannerFile: null });
    await act(async () => {
      await result.current.updateSpace({ spaceId: "space-1", removeFileIds: ["avatar-1"] });
    });

    expect(axiosPrivate.calls("patch")[0].body).toEqual({ removeFileIds: ["avatar-1"], include: "files" });
    expect(result.current.context.space?.avatarFileId).toBeNull();
    expect(result.current.context.space?.avatarFile).toBeNull();
  });

  it("mergeSpaceUpdate keeps a held image only while it is still the space's", () => {
    const held = makeSpaceDetailed({
      avatarFileId: "avatar-1",
      avatarFile: { id: "avatar-1" } as never,
      bannerFileId: "banner-1",
      bannerFile: { id: "banner-1" } as never,
    });
    const { avatarFile: _a, bannerFile: _b, ...noFiles } = held;
    const merged = mergeSpaceUpdate(held, { ...noFiles, avatarFileId: "avatar-2" });
    expect(merged).not.toHaveProperty("avatarFile");
    expect(merged.bannerFile).toEqual({ id: "banner-1" });
  });
});
