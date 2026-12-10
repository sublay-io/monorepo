import { describe, it, expect, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeAuthUser, makeEntity } from "../../test-utils";
import useFetchEntityReactions from "./useFetchEntityReactions";
import useFetchCommentReactions from "./useFetchCommentReactions";
import useFetchEntityReactionsWrapper from "./useFetchEntityReactionsWrapper";
import useFetchCommentReactionsWrapper from "./useFetchCommentReactionsWrapper";
import useAddReaction from "./useAddReaction";
import useRemoveReaction from "./useRemoveReaction";

afterEach(() => {
  resetAxiosMocks();
});

const page = { data: [], pagination: { page: 1, pageSize: 20, totalPages: 0, totalItems: 0, hasMore: false } };

describe("reaction hooks send `include`", () => {
  it("useFetchEntityReactions / useFetchCommentReactions: query param; absent when not given", async () => {
    const entity = renderHookWithAxios(() => useFetchEntityReactions());
    entity.axiosPrivate.mockResponse("get", page);
    entity.axiosPrivate.mockResponse("get", page);
    await act(async () => {
      await entity.result.current({ entityId: "entity-1", include: ["files"] });
      await entity.result.current({ entityId: "entity-1" });
    });
    const [e1, e2] = entity.axiosPrivate.calls("get");
    expect(e1.config?.params?.include).toBe("files");
    expect(e2.config?.params).not.toHaveProperty("include");
    resetAxiosMocks();

    const comment = renderHookWithAxios(() => useFetchCommentReactions());
    comment.axiosPrivate.mockResponse("get", page);
    await act(async () => {
      await comment.result.current({ commentId: "comment-1", include: "files" });
    });
    expect(comment.axiosPrivate.calls("get")[0].config?.params?.include).toBe("files");
  });

  it("the reaction wrappers pass `include` to every page", async () => {
    const entity = renderHookWithAxios(() =>
      useFetchEntityReactionsWrapper({ entityId: "entity-1", include: "files", autoFetch: true })
    );
    entity.axiosPrivate.mockResponse("get", page);
    await waitFor(() => expect(entity.axiosPrivate.calls("get")).toHaveLength(1));
    expect(entity.axiosPrivate.calls("get")[0].config?.params?.include).toBe("files");
    resetAxiosMocks();

    const comment = renderHookWithAxios(() =>
      useFetchCommentReactionsWrapper({ commentId: "comment-1", include: "files", autoFetch: true })
    );
    comment.axiosPrivate.mockResponse("get", page);
    await waitFor(() => expect(comment.axiosPrivate.calls("get")).toHaveLength(1));
    expect(comment.axiosPrivate.calls("get")[0].config?.params?.include).toBe("files");
  });

  it("useAddReaction: in the body; left out when not given", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useAddReaction(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("post", makeEntity());
    axiosPrivate.mockResponse("post", makeEntity());
    await act(async () => {
      await result.current({ targetType: "entity", targetId: "entity-1", reactionType: "upvote", include: "files" });
      await result.current({ targetType: "comment", targetId: "comment-1", reactionType: "upvote" });
    });
    const [withInclude, without] = axiosPrivate.calls("post");
    expect(withInclude.body).toEqual({ reactionType: "upvote", include: "files" });
    expect(without.body).toEqual({ reactionType: "upvote" });
  });

  it("useRemoveReaction: query param on the DELETE", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useRemoveReaction(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("delete", makeEntity());
    axiosPrivate.mockResponse("delete", makeEntity());
    await act(async () => {
      await result.current({ targetType: "entity", targetId: "entity-1", include: ["files"] });
      await result.current({ targetType: "entity", targetId: "entity-1" });
    });
    const [withInclude, without] = axiosPrivate.calls("delete");
    expect(withInclude.config?.params?.include).toBe("files");
    expect(without.config?.params?.include).toBeUndefined();
  });
});
