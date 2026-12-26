import { describe, it, expect, afterEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeAuthUser,
  axiosErrorWithStatus,
} from "../../test-utils";
import { axiosPrivate } from "../../config/axios";
import { SublayError } from "../../errors/SublayError";
import useCommentSectionData, {
  type UseCommentSectionDataProps,
} from "./useCommentSectionData";
import { makeComment, makeEntity } from "./testHelpers";
import type { Comment } from "../../interfaces/models/Comment";
import type { Entity } from "../../interfaces/models/Entity";

afterEach(() => {
  resetAxiosMocks();
  vi.restoreAllMocks();
});

const C = "11111111-1111-4111-8111-111111111111";
const R = "22222222-2222-4222-8222-222222222222";
const NEW = "33333333-3333-4333-8333-333333333333";

const ok = (data: unknown, status = 200) =>
  Promise.resolve({ data, status, statusText: "OK", headers: {}, config: {} } as any);
const page = (data: Comment[]) => ({ data, pagination: { nextCursor: null, hasMore: false } });
const deferred = <T = unknown,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const author = makeAuthUser({ id: "user-2", username: "bob" });
const viewer = makeAuthUser({ id: "user-1", username: "alice" });

function storedComment(overrides: Partial<Comment> = {}): Comment {
  return makeComment({
    id: C,
    entityId: "entity-1",
    parentCommentId: null,
    userId: "user-2",
    user: author as any,
    content: "before",
    metadata: { tag: "x" },
    mentions: [{ type: "user", id: "user-3", username: "carol" } as any],
    attachments: [{ id: "file-1" } as any],
    userReaction: "like",
    reactionCounts: { upvote: 0, downvote: 0, like: 4, love: 0, wow: 0, sad: 0, angry: 0, funny: 0 },
    repliesCount: 1,
    ...overrides,
  });
}

/** The PATCH response: the bare row, with no `user` and no reactions. */
function bareRow(overrides: Partial<Comment>): Partial<Comment> {
  const { user: _u, userReaction: _r, reactionCounts: _c, ...row } = storedComment(overrides);
  return row;
}

function render(
  comments: Comment[],
  {
    entity = makeEntity({ id: "entity-1", commentsCount: 3 }),
    user = viewer,
    callbacks,
  }: {
    entity?: Entity;
    user?: typeof viewer | null;
    callbacks?: UseCommentSectionDataProps["callbacks"];
  } = {},
) {
  vi.spyOn(axiosPrivate, "get").mockImplementation((() => ok(page(comments))) as any);
  return renderHookWithAxios(
    (props: { entity: Entity }) => useCommentSectionData({ entity: props.entity, callbacks }),
    { user, initialProps: { entity } },
  );
}

describe("updateComment returns the edited comment", () => {
  it("resolves with the stored comment and the new fields, right after the await", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    vi.spyOn(axiosPrivate, "patch").mockImplementation((() =>
      ok(bareRow({ content: "after", metadata: { tag: "y" }, updatedAt: "2030-01-01T00:00:00.000Z" }))) as any);

    let updated!: Comment;
    await act(async () => {
      updated = await result.current.updateComment({ commentId: C, content: "after" });
      // Read at once, before anything re-renders.
      expect(updated.content).toBe("after");
    });

    expect(updated).toMatchObject({
      id: C,
      content: "after",
      metadata: { tag: "y" },
      updatedAt: "2030-01-01T00:00:00.000Z",
      user: { id: "user-2", username: "bob" },
      userReaction: "like",
      reactionCounts: { like: 4 },
    });
    expect(result.current.getComment(C)).toMatchObject({
      content: "after",
      metadata: { tag: "y" },
      userReaction: "like",
    });
  });

  it("a comment the section hasn't loaded resolves as the server's bare row", async () => {
    const { result } = render([]);
    await waitFor(() => expect(result.current.loading).toBe(false));

    const row = bareRow({ id: R, content: "elsewhere" });
    vi.spyOn(axiosPrivate, "patch").mockImplementation((() => ok(row)) as any);

    let updated!: Comment;
    await act(async () => {
      updated = await result.current.updateComment({ commentId: R, content: "elsewhere" });
    });
    expect(updated).toEqual(row);
    expect(updated.user).toBeUndefined();
    expect(result.current.getComment(R)).toBeUndefined();
  });

  it("a reply posted while the edit is in flight keeps its repliesCount bump", async () => {
    const { result } = render([storedComment({ repliesCount: 1 })]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const pendingPatch = deferred();
    vi.spyOn(axiosPrivate, "patch").mockImplementation((() => pendingPatch.promise) as any);
    vi.spyOn(axiosPrivate, "post").mockImplementation((() =>
      ok(makeComment({ id: NEW, entityId: "entity-1", parentCommentId: C }), 201)) as any);

    let editing!: Promise<Comment>;
    act(() => {
      editing = result.current.updateComment({ commentId: C, content: "after" });
    });
    await act(async () => {
      await result.current.createComment({ parentCommentId: C, content: "a reply" });
    });
    expect(result.current.getComment(C)?.repliesCount).toBe(2);

    await act(async () => {
      pendingPatch.resolve({ data: bareRow({ content: "after" }), status: 200 });
      await editing;
    });
    expect(result.current.getComment(C)).toMatchObject({ content: "after", repliesCount: 2 });
  });

  it("a comment deleted while the edit is in flight stays the placeholder", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const pendingPatch = deferred();
    vi.spyOn(axiosPrivate, "patch").mockImplementation((() => pendingPatch.promise) as any);
    vi.spyOn(axiosPrivate, "delete").mockImplementation((() => ok(undefined, 204)) as any);

    let editing!: Promise<Comment>;
    act(() => {
      editing = result.current.updateComment({ commentId: C, content: "after" });
    });
    await act(async () => {
      await result.current.deleteComment({ commentId: C });
    });
    expect(result.current.getComment(C)?.userDeletedAt).toBeTruthy();

    let updated!: Comment;
    await act(async () => {
      pendingPatch.resolve({ data: bareRow({ content: "after" }), status: 200 });
      updated = await editing;
    });
    expect(updated.content).toBe("after");
    expect(result.current.getComment(C)).toMatchObject({ content: null, user: null });
    expect(result.current.getComment(C)?.userDeletedAt).toBeTruthy();
  });

  it("a comment removed by a moderator while the edit is in flight keeps its removed copy", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const pendingPatch = deferred();
    vi.spyOn(axiosPrivate, "patch").mockImplementation((() => pendingPatch.promise) as any);
    let editing!: Promise<Comment>;
    act(() => {
      editing = result.current.updateComment({ commentId: C, content: "after" });
    });

    // A refetch brings the comment back removed, as other viewers get it.
    vi.spyOn(axiosPrivate, "get").mockImplementation((() =>
      ok(page([storedComment({ moderationStatus: "removed", content: null, user: null, userId: null })]))) as any);
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.getComment(C)?.moderationStatus).toBe("removed");

    await act(async () => {
      pendingPatch.resolve({ data: bareRow({ content: "after" }), status: 200 });
      await editing;
    });
    expect(result.current.getComment(C)).toMatchObject({ moderationStatus: "removed", content: null });
  });

  it("rejects with the server's error and leaves the comment as it was", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    vi.spyOn(axiosPrivate, "patch").mockImplementation((() =>
      Promise.reject(axiosErrorWithStatus(403, { error: "Not yours.", code: "comment/forbidden" }))) as any);

    let caught: unknown;
    await act(async () => {
      caught = await result.current
        .updateComment({ commentId: C, content: "after" })
        .catch((e: unknown) => e);
    });
    expect(caught).toBeInstanceOf(SublayError);
    expect(caught).toMatchObject({ code: "comment/forbidden", status: 403, message: "Not yours." });
    expect(result.current.getComment(C)?.content).toBe("before");
  });

  it("refuses a commentId that isn't a UUID, and left-out content, before sending", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));
    const patch = vi.spyOn(axiosPrivate, "patch");

    await expect(
      result.current.updateComment({ commentId: "comment-1", content: "x" }),
    ).rejects.toMatchObject({ name: "SublayError", code: "sdk/invalid-input" });
    await expect(
      result.current.updateComment({ commentId: C } as any),
    ).rejects.toMatchObject({ name: "SublayError", code: "sdk/invalid-input" });
    expect(patch).not.toHaveBeenCalled();
  });

  it("after a switch to another entity it still resolves, and writes nothing into the new one", async () => {
    const entityA = makeEntity({ id: "entity-1" });
    const entityB = makeEntity({ id: "entity-2" });
    vi.spyOn(axiosPrivate, "get").mockImplementation(((_url: string, config?: any) =>
      ok(
        page(
          config?.params?.entityId === "entity-2"
            ? [storedComment({ entityId: "entity-2", content: "B's copy" })]
            : [storedComment()],
        ),
      )) as any);
    const { result, rerender } = renderHookWithAxios(
      (props: { entity: Entity }) => useCommentSectionData({ entity: props.entity }),
      { user: viewer, initialProps: { entity: entityA } },
    );
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const pendingPatch = deferred();
    vi.spyOn(axiosPrivate, "patch").mockImplementation((() => pendingPatch.promise) as any);
    let editing!: Promise<Comment>;
    act(() => {
      editing = result.current.updateComment({ commentId: C, content: "after" });
    });

    rerender({ entity: entityB });
    await waitFor(() => expect(result.current.getComment(C)?.content).toBe("B's copy"));

    let updated!: Comment;
    await act(async () => {
      pendingPatch.resolve({ data: bareRow({ content: "after" }), status: 200 });
      updated = await editing;
    });
    expect(updated).toMatchObject({ id: C, content: "after", user: { id: "user-2" } });
    expect(result.current.getComment(C)?.content).toBe("B's copy");
  });
});

describe("deleteComment rejects and puts the comment back", () => {
  it("restores the blanked fields and rejects on a server failure", async () => {
    const original = storedComment({ grants: { total: 3, count: 1, viewerTotal: 0 } as any });
    const { result } = render([original]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    vi.spyOn(axiosPrivate, "delete").mockImplementation((() =>
      Promise.reject(axiosErrorWithStatus(500, { error: "boom" }))) as any);

    let caught: unknown;
    await act(async () => {
      caught = await result.current.deleteComment({ commentId: C }).catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", status: 500 });
    expect(result.current.getComment(C)).toEqual(original);
  });

  it("a reply count changed while the delete was in flight survives the restore", async () => {
    const { result } = render([storedComment({ repliesCount: 1 })]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const pendingDelete = deferred();
    vi.spyOn(axiosPrivate, "delete").mockImplementation((() => pendingDelete.promise) as any);
    vi.spyOn(axiosPrivate, "post").mockImplementation((() =>
      ok(makeComment({ id: NEW, entityId: "entity-1", parentCommentId: C }), 201)) as any);

    let deleting!: Promise<void>;
    act(() => {
      deleting = result.current.deleteComment({ commentId: C });
    });
    expect(result.current.getComment(C)?.content).toBeNull();
    await act(async () => {
      await result.current.createComment({ parentCommentId: C, content: "a reply" });
    });
    expect(result.current.getComment(C)?.repliesCount).toBe(2);

    let caught: unknown;
    await act(async () => {
      pendingDelete.reject(axiosErrorWithStatus(500, {}));
      caught = await deleting.catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ status: 500 });
    expect(result.current.getComment(C)).toMatchObject({
      content: "before",
      user: { id: "user-2" },
      userId: "user-2",
      metadata: { tag: "x" },
      attachments: [{ id: "file-1" }],
      userDeletedAt: null,
      repliesCount: 2,
    });
  });

  it("a copy re-delivered while the delete was in flight isn't overwritten by the restore", async () => {
    let comments = [storedComment()];
    vi.spyOn(axiosPrivate, "get").mockImplementation((() => ok(page(comments))) as any);
    const { result } = renderHookWithAxios(
      () => useCommentSectionData({ entity: makeEntity({ id: "entity-1" }) }),
      { user: viewer },
    );
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const pendingDelete = deferred();
    vi.spyOn(axiosPrivate, "delete").mockImplementation((() => pendingDelete.promise) as any);
    let deleting!: Promise<void>;
    act(() => {
      deleting = result.current.deleteComment({ commentId: C });
    });

    // A refetch brings the comment back with newer text.
    comments = [storedComment({ content: "edited elsewhere" })];
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.getComment(C)?.content).toBe("edited elsewhere");

    await act(async () => {
      pendingDelete.reject(axiosErrorWithStatus(500, {}));
      await deleting.catch(() => {});
    });
    expect(result.current.getComment(C)?.content).toBe("edited elsewhere");
  });

  it("an edit that lands while a failing delete is out comes back with the comment", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const pendingPatch = deferred();
    const pendingDelete = deferred();
    vi.spyOn(axiosPrivate, "patch").mockImplementation((() => pendingPatch.promise) as any);
    vi.spyOn(axiosPrivate, "delete").mockImplementation((() => pendingDelete.promise) as any);

    let editing!: Promise<Comment>;
    let deleting!: Promise<void>;
    act(() => {
      editing = result.current.updateComment({ commentId: C, content: "after" });
    });
    act(() => {
      deleting = result.current.deleteComment({ commentId: C });
    });
    expect(result.current.getComment(C)?.content).toBeNull();

    await act(async () => {
      pendingPatch.resolve({
        data: bareRow({ content: "after", updatedAt: "2030-01-01T00:00:00.000Z" }),
        status: 200,
      });
      await editing;
    });
    // Still the placeholder while the delete is out.
    expect(result.current.getComment(C)?.content).toBeNull();

    await act(async () => {
      pendingDelete.reject(axiosErrorWithStatus(500, {}));
      await deleting.catch(() => {});
    });
    expect(result.current.getComment(C)).toMatchObject({
      content: "after",
      updatedAt: "2030-01-01T00:00:00.000Z",
      user: { id: "user-2" },
      userDeletedAt: null,
    });
  });

  it("an older delete that fails after a newer one went through leaves the placeholder", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));

    const first = deferred();
    const second = deferred();
    vi.spyOn(axiosPrivate, "delete")
      .mockImplementationOnce((() => first.promise) as any)
      .mockImplementationOnce((() => second.promise) as any);

    let d1!: Promise<void>;
    let d2!: Promise<void>;
    act(() => {
      d1 = result.current.deleteComment({ commentId: C });
    });
    act(() => {
      d2 = result.current.deleteComment({ commentId: C });
    });

    await act(async () => {
      second.resolve({ data: undefined, status: 204 });
      await d2;
    });
    let caught: unknown;
    await act(async () => {
      first.reject(axiosErrorWithStatus(500, {}));
      caught = await d1.catch((e: unknown) => e);
    });

    expect(caught).toMatchObject({ status: 500 });
    expect(result.current.getComment(C)).toMatchObject({ content: null, user: null });
    expect(result.current.getComment(C)?.userDeletedAt).toBeTruthy();
  });

  for (const code of ["comment/already-deleted", "comment/not-found"]) {
    it(`${code} counts as deleted: it resolves and the placeholder stays`, async () => {
      const { result } = render([storedComment()]);
      await waitFor(() => expect(result.current.comments).toHaveLength(1));

      vi.spyOn(axiosPrivate, "delete").mockImplementation((() =>
        Promise.reject(axiosErrorWithStatus(code === "comment/not-found" ? 404 : 409, { code }))) as any);

      await act(async () => {
        await result.current.deleteComment({ commentId: C });
      });
      expect(result.current.getComment(C)).toMatchObject({ content: null, user: null });
      expect(result.current.getComment(C)?.userDeletedAt).toBeTruthy();
    });
  }

  it("refuses a commentId that isn't a UUID before sending", async () => {
    const { result } = render([storedComment()]);
    await waitFor(() => expect(result.current.comments).toHaveLength(1));
    const del = vi.spyOn(axiosPrivate, "delete");

    await expect(result.current.deleteComment({ commentId: "comment-1" })).rejects.toMatchObject({
      name: "SublayError",
      code: "sdk/invalid-input",
    });
    expect(del).not.toHaveBeenCalled();
    expect(result.current.getComment(C)?.content).toBe("before");
  });
});

describe("createComment's refusals before sending", () => {
  it("no username, when the app requires one: sdk/invalid-state, after the callback", async () => {
    const usernameRequiredCallback = vi.fn();
    const { result } = render([], {
      user: makeAuthUser({ id: "user-1", username: null as any }),
      callbacks: { usernameRequiredCallback },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const post = vi.spyOn(axiosPrivate, "post");

    await expect(result.current.createComment({ content: "hello" })).rejects.toMatchObject({
      name: "SublayError",
      code: "sdk/invalid-state",
    });
    expect(usernameRequiredCallback).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  });

  it("no username and no usernameRequiredCallback: the comment is posted", async () => {
    const { result } = render([], { user: makeAuthUser({ id: "user-1", username: null as any }) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.spyOn(axiosPrivate, "post").mockImplementation((() =>
      ok(makeComment({ id: NEW, entityId: "entity-1" }), 201)) as any);

    let created!: Comment;
    await act(async () => {
      created = await result.current.createComment({ content: "hello" });
    });
    expect(created.id).toBe(NEW);
  });

  it("a create already in flight: sdk/in-progress", async () => {
    const { result } = render([]);
    await waitFor(() => expect(result.current.loading).toBe(false));
    const pendingPost = deferred();
    const post = vi
      .spyOn(axiosPrivate, "post")
      .mockImplementation((() => pendingPost.promise) as any);

    let first!: Promise<Comment>;
    act(() => {
      first = result.current.createComment({ content: "first" });
    });
    await expect(result.current.createComment({ content: "second" })).rejects.toMatchObject({
      name: "SublayError",
      code: "sdk/in-progress",
    });
    expect(post).toHaveBeenCalledTimes(1);

    await act(async () => {
      pendingPost.resolve({ data: makeComment({ id: NEW, entityId: "entity-1" }), status: 201 });
      await first;
    });
  });

  it("not signed in wins over every other refusal", async () => {
    const loginRequiredCallback = vi.fn();
    const commentTooShortCallback = vi.fn();
    const { result } = render([], {
      user: null,
      callbacks: { loginRequiredCallback, commentTooShortCallback },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await expect(result.current.createComment({ content: "" })).rejects.toMatchObject({
      code: "sdk/not-signed-in",
    });
    expect(loginRequiredCallback).toHaveBeenCalledTimes(1);
    expect(commentTooShortCallback).not.toHaveBeenCalled();
  });

  it("after a switch to another entity a successful create still resolves with the comment", async () => {
    const entityA = makeEntity({ id: "entity-1" });
    const entityB = makeEntity({ id: "entity-2" });
    vi.spyOn(axiosPrivate, "get").mockImplementation((() => ok(page([]))) as any);
    const { result, rerender } = renderHookWithAxios(
      (props: { entity: Entity }) => useCommentSectionData({ entity: props.entity }),
      { user: viewer, initialProps: { entity: entityA } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    const pendingPost = deferred();
    vi.spyOn(axiosPrivate, "post").mockImplementation((() => pendingPost.promise) as any);
    let creating!: Promise<Comment>;
    act(() => {
      creating = result.current.createComment({ content: "for A" });
    });
    rerender({ entity: entityB });
    await waitFor(() => expect(result.current.entity?.id).toBe("entity-2"));

    let created!: Comment;
    await act(async () => {
      pendingPost.resolve({ data: makeComment({ id: NEW, entityId: "entity-1" }), status: 201 });
      created = await creating;
    });
    expect(created.id).toBe(NEW);
    expect(result.current.getComment(NEW)).toBeUndefined();
  });
});
