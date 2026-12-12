import { describe, it, expect } from "vitest";

import { makeComment } from "../test-utils";
import type { Comment } from "../interfaces/models/Comment";
import {
  replaceRepliesPage,
  applyRepliesPage,
  emptyCommentStore,
  insertComments,
  insertHighlightedComment,
  markCommentDeleted,
  markCommentRemoved,
  nodeRepliesHasMore,
  patchComment,
  removeComment,
  selectReplies,
  selectRootComments,
} from "./commentStore";

const page = (data: Comment[], nextCursor: string | null) => ({
  data,
  pagination: { nextCursor, hasMore: nextCursor !== null },
});

describe("commentStore", () => {
  it("stores each comment once and lists roots in arrival order", () => {
    const a = makeComment({ id: "a" });
    const b = makeComment({ id: "b" });
    let store = insertComments(emptyCommentStore(), [a, b]);
    // A vote-ranked page overlapping the previous one re-delivers `a`.
    store = insertComments(store, [makeComment({ id: "a", content: "edited" }), makeComment({ id: "c" })]);

    expect(store.rootIds).toEqual(["a", "b", "c"]);
    expect(Object.keys(store.nodes)).toHaveLength(3);
    expect(store.nodes.a.comment.content).toBe("edited");
  });

  it("flattens nested replies parent-first and strips the nested copies", () => {
    const r1a = makeComment({ id: "r1a", parentCommentId: "r1" });
    const r1 = makeComment({ id: "r1", parentCommentId: "c1", replies: page([r1a], null) });
    const c1 = makeComment({ id: "c1", repliesCount: 7, replies: page([r1], "cur-c1") });

    const store = insertComments(emptyCommentStore(), [c1]);

    expect(store.rootIds).toEqual(["c1"]);
    expect(store.nodes.c1.childIds).toEqual(["r1"]);
    expect(store.nodes.r1.childIds).toEqual(["r1a"]);
    expect(store.nodes.c1.comment).not.toHaveProperty("replies");
    expect(store.nodes.r1.comment).not.toHaveProperty("replies");
    expect(store.nodes.c1).toMatchObject({
      repliesLoaded: true,
      repliesCursor: "cur-c1",
      repliesHasMore: true,
    });
    // r1a sits at the depth boundary: never fetched.
    expect(store.nodes.r1a.repliesLoaded).toBe(false);
  });

  it("a re-arriving comment refreshes its data but never moves its replies state backwards", () => {
    const c1 = makeComment({ id: "c1", repliesCount: 40 });
    let store = insertComments(emptyCommentStore(), [c1]);
    store = applyRepliesPage(store, "c1", page([makeComment({ id: "r1", parentCommentId: "c1" })], "cur-30"));

    // A later page re-delivers c1 with a fresh (earlier) nested preview.
    store = insertComments(store, [
      makeComment({
        id: "c1",
        repliesCount: 41,
        replies: page([makeComment({ id: "r1", parentCommentId: "c1" })], "cur-1"),
      }),
    ]);

    expect(store.nodes.c1.comment.repliesCount).toBe(41);
    expect(store.nodes.c1.repliesCursor).toBe("cur-30");
    expect(store.nodes.c1.childIds).toEqual(["r1"]);
  });

  it("a never-loaded node adopts the cursor of an incoming nested copy", () => {
    let store = insertComments(emptyCommentStore(), [makeComment({ id: "c1", repliesCount: 5 })]);
    expect(store.nodes.c1.repliesLoaded).toBe(false);

    store = insertComments(store, [
      makeComment({ id: "c1", repliesCount: 5, replies: page([makeComment({ id: "r1", parentCommentId: "c1" })], "cur") }),
    ]);

    expect(store.nodes.c1).toMatchObject({
      repliesLoaded: true,
      repliesCursor: "cur",
      repliesHasMore: true,
      childIds: ["r1"],
    });
  });

  it("childIds never hold an id twice; a re-arriving child keeps its position", () => {
    let store = insertComments(emptyCommentStore(), [makeComment({ id: "c1" })]);
    store = applyRepliesPage(store, "c1", page([
      makeComment({ id: "r1", parentCommentId: "c1" }),
      makeComment({ id: "r2", parentCommentId: "c1" }),
    ], "x"));
    store = applyRepliesPage(store, "c1", page([
      makeComment({ id: "r2", parentCommentId: "c1" }),
      makeComment({ id: "r3", parentCommentId: "c1" }),
    ], null));

    expect(store.nodes.c1.childIds).toEqual(["r1", "r2", "r3"]);
    expect(store.nodes.c1.repliesHasMore).toBe(false);
  });

  it("own new replies stay in newReplies when a fetch returns them", () => {
    let store = insertComments(emptyCommentStore(), [makeComment({ id: "c1", repliesCount: 2 })]);
    store = insertComments(store, [makeComment({ id: "mine", parentCommentId: "c1" })], { newlyAdded: true });
    store = applyRepliesPage(store, "c1", page([
      makeComment({ id: "mine", parentCommentId: "c1" }),
      makeComment({ id: "other", parentCommentId: "c1" }),
    ], null));

    const { replies, newReplies } = selectReplies(store, "c1");
    expect(newReplies.map((c) => c.id)).toEqual(["mine"]);
    expect(replies.map((c) => c.id)).toEqual(["other"]);
  });

  it("orders the viewer's new replies newest first, or oldest first on request", () => {
    let store = insertComments(emptyCommentStore(), [makeComment({ id: "c1" })]);
    store = insertComments(
      store,
      [
        makeComment({ id: "x", parentCommentId: "c1", createdAt: "2026-01-01T00:00:01.000Z" } as any),
        makeComment({ id: "y", parentCommentId: "c1", createdAt: "2026-01-01T00:00:02.000Z" } as any),
      ],
      { newlyAdded: true },
    );
    expect(selectReplies(store, "c1").newReplies.map((c) => c.id)).toEqual(["y", "x"]);
    expect(selectReplies(store, "c1", "asc").newReplies.map((c) => c.id)).toEqual(["x", "y"]);
  });

  it("initial hasMore discounts the viewer's own new replies", () => {
    let store = insertComments(emptyCommentStore(), [makeComment({ id: "c1", repliesCount: 0 })]);
    expect(nodeRepliesHasMore(store, "c1")).toBe(false);

    // Optimistic +1 for the viewer's own reply (D24).
    store = patchComment(store, "c1", (c) => ({ ...c, repliesCount: 1 }));
    store = insertComments(store, [makeComment({ id: "mine", parentCommentId: "c1" })], { newlyAdded: true });
    expect(nodeRepliesHasMore(store, "c1")).toBe(false);

    store = patchComment(store, "c1", (c) => ({ ...c, repliesCount: 2 }));
    expect(nodeRepliesHasMore(store, "c1")).toBe(true);
  });

  it("keeps a reply whose parent isn't stored as a detached subtree root", () => {
    const store = insertComments(emptyCommentStore(), [
      makeComment({ id: "orphan", parentCommentId: "missing" }),
    ]);
    expect(store.nodes.orphan).toBeDefined();
    expect(store.rootIds).toEqual([]);
    expect(selectRootComments(store).comments).toEqual([]);
  });

  it("inserts a highlighted comment parent-first, keeping the parent unloaded with more to load", () => {
    const parent = makeComment({ id: "p", repliesCount: 4 });
    const target = makeComment({ id: "t", parentCommentId: "p" });
    let store = insertHighlightedComment(emptyCommentStore(), target, parent);

    expect(store.nodes.p.childIds).toEqual(["t"]);
    expect(store.nodes.p.repliesLoaded).toBe(false);
    expect(nodeRepliesHasMore(store, "p")).toBe(true);

    // The parent's first normal load re-delivers the target: no duplicate.
    store = applyRepliesPage(store, "p", page([
      makeComment({ id: "x", parentCommentId: "p" }),
      makeComment({ id: "t", parentCommentId: "p" }),
    ], null));
    expect(store.nodes.p.childIds).toEqual(["t", "x"]);
  });

  it("a highlighted parent whose only reply is the target has nothing more to load", () => {
    const parent = makeComment({ id: "p", repliesCount: 1 });
    const target = makeComment({ id: "t", parentCommentId: "p" });
    let store = insertHighlightedComment(emptyCommentStore(), target, parent);
    expect(nodeRepliesHasMore(store, "p")).toBe(false);

    // The viewer's own new reply (+1, D24) is already shown too.
    store = patchComment(store, "p", (c) => ({ ...c, repliesCount: 2 }));
    store = insertComments(store, [makeComment({ id: "mine", parentCommentId: "p" })], { newlyAdded: true });
    expect(nodeRepliesHasMore(store, "p")).toBe(false);

    store = patchComment(store, "p", (c) => ({ ...c, repliesCount: 3 }));
    expect(nodeRepliesHasMore(store, "p")).toBe(true);
  });

  it("a highlighted comment whose parent sits deeper is kept even though the parent is detached", () => {
    const parent = makeComment({ id: "p", parentCommentId: "grandparent" });
    const target = makeComment({ id: "t", parentCommentId: "p" });
    const store = insertHighlightedComment(emptyCommentStore(), target, parent);
    expect(store.nodes.p.childIds).toEqual(["t"]);
    expect(store.rootIds).toEqual([]);
  });

  it("removal walks the whole subtree and is safe on missing ids", () => {
    let store = insertComments(emptyCommentStore(), [
      makeComment({
        id: "c1",
        replies: page([
          makeComment({ id: "r1", parentCommentId: "c1", replies: page([makeComment({ id: "r1a", parentCommentId: "r1" })], null) }),
        ], null),
      }),
    ]);
    store = removeComment(store, "r1");
    expect(store.nodes.r1).toBeUndefined();
    expect(store.nodes.r1a).toBeUndefined();
    expect(store.nodes.c1.childIds).toEqual([]);

    expect(removeComment(store, "nope")).toBe(store);
    store = removeComment(store, "c1");
    expect(store.rootIds).toEqual([]);
    expect(store.nodes).toEqual({});
  });

  it("an optimistic delete blanks the same fields as the server placeholder", () => {
    let store = insertComments(emptyCommentStore(), [
      makeComment({
        id: "c1",
        content: "hi",
        metadata: { a: 1 },
        attachments: [{ url: "x" }],
        mentions: [{ type: "user", id: "u", username: "u" } as never],
      }),
    ]);
    store = markCommentDeleted(store, "c1");
    expect(store.nodes.c1.comment).toMatchObject({
      userId: null,
      user: null,
      content: null,
      gif: null,
      metadata: null,
      mentions: [],
      attachments: [],
    });
    expect(store.nodes.c1.comment.userDeletedAt).not.toBeNull();
    expect(markCommentDeleted(store, "missing")).toBe(store);
  });

  it("zeroes a held grants summary on a deleted or removed comment (S#548)", () => {
    const grants = { total: 5, count: 1, viewerTotal: 2 };
    const zero = { total: 0, count: 0, viewerTotal: 0 };
    let store = insertComments(emptyCommentStore(), [makeComment({ id: "c1", userId: "u1", grants } as never)]);
    expect((markCommentDeleted(store, "c1").nodes.c1.comment as any).grants).toEqual(zero);
    expect((markCommentRemoved(store, "c1", "u1").nodes.c1.comment as any).grants).toEqual(zero);
    expect((markCommentRemoved(store, "c1", "other").nodes.c1.comment as any).grants).toEqual(zero);
    // No grants held (fetched without include=grants): nothing is added.
    store = insertComments(emptyCommentStore(), [makeComment({ id: "c2" })]);
    expect((markCommentDeleted(store, "c2").nodes.c2.comment as any).grants).toBeUndefined();
  });

  it("new top-level comments are listed newest-first, apart from fetched ones", () => {
    let store = insertComments(emptyCommentStore(), [makeComment({ id: "old" })]);
    store = insertComments(store, [makeComment({ id: "n1", createdAt: "2024-01-01T00:00:00.000Z" })], { newlyAdded: true });
    store = insertComments(store, [makeComment({ id: "n2", createdAt: "2024-02-01T00:00:00.000Z" })], { newlyAdded: true });
    const { comments, newComments } = selectRootComments(store);
    expect(comments.map((c) => c.id)).toEqual(["old"]);
    expect(newComments.map((c) => c.id)).toEqual(["n2", "n1"]);
  });
});

describe("commentStore — insert cost (one copy per batch, not per comment)", () => {
  // A nested page at the server's row budget: 4 top-level comments, each with
  // 2 levels of replies (4 + 4*10 + 4*10*11 ≈ 484 rows; padded to 494).
  const nestedPage = (prefix: string): { comments: Comment[]; rows: number } => {
    let rows = 0;
    const level = (parentCommentId: string | null, depth: number, width: number): Comment[] =>
      Array.from({ length: width }, (_, i) => {
        const id = `${parentCommentId ?? prefix}-${i}`;
        rows += 1;
        const children = depth > 0 ? level(id, depth - 1, depth === 2 ? 10 : 11) : [];
        return makeComment({
          id,
          parentCommentId,
          ...(depth > 0 ? { replies: page(children, null) } : {}),
        });
      });
    const comments = level(null, 2, 4);
    for (let i = 0; rows < 494; i++) {
      comments.push(makeComment({ id: `${prefix}-pad-${i}` }));
      rows += 1;
    }
    return { comments, rows };
  };

  it("inserting a 494-row nested page into a 5,000-comment store takes well under 50 ms", () => {
    const existing = Array.from({ length: 5000 }, (_, i) => makeComment({ id: `old-${i}` }));
    const base = insertComments(emptyCommentStore(), existing);
    const { comments, rows } = nestedPage("new");
    expect(rows).toBe(494);

    // Best of a few runs, so a GC pause or a cold JIT doesn't fail the guard.
    let best = Infinity;
    let result = base;
    for (let run = 0; run < 5; run++) {
      const start = performance.now();
      result = insertComments(base, comments);
      best = Math.min(best, performance.now() - start);
    }
    expect(best).toBeLessThan(50);

    expect(Object.keys(result.nodes)).toHaveLength(5494);
    expect(result.rootIds).toHaveLength(5000 + comments.length);
    expect(result.nodes["new-0"].childIds).toHaveLength(10);
    expect(result.nodes["new-0-0"].childIds).toHaveLength(11);
  });

  it("never mutates the store it was given, and leaves untouched nodes identical", () => {
    const parent = makeComment({ id: "p" });
    const other = makeComment({ id: "o" });
    const base = insertComments(emptyCommentStore(), [parent, other]);
    const frozenRoots = [...base.rootIds];
    const parentNode = base.nodes.p;
    const parentChildIds = parentNode.childIds;

    const next = insertComments(base, [
      makeComment({ id: "r1", parentCommentId: "p" }),
      makeComment({ id: "r2", parentCommentId: "p" }),
      makeComment({ id: "r1", parentCommentId: "p", content: "again" }),
      makeComment({ id: "n" }),
    ]);

    expect(base.rootIds).toEqual(frozenRoots);
    expect(base.nodes.p).toBe(parentNode);
    expect(base.nodes.p.childIds).toBe(parentChildIds);
    expect(parentChildIds).toEqual([]);
    expect(Object.keys(base.nodes)).toEqual(["p", "o"]);

    expect(next).not.toBe(base);
    expect(next.nodes.o).toBe(base.nodes.o);
    expect(next.nodes.p.childIds).toEqual(["r1", "r2"]);
    expect(next.nodes.r1.comment.content).toBe("again");
    expect(next.rootIds).toEqual(["p", "o", "n"]);

    // A second batch must copy the child list again rather than reuse the
    // previous batch's array.
    const third = insertComments(next, [makeComment({ id: "r3", parentCommentId: "p" })]);
    expect(next.nodes.p.childIds).toEqual(["r1", "r2"]);
    expect(third.nodes.p.childIds).toEqual(["r1", "r2", "r3"]);
    // Only replies arrived: the root list is the same array.
    expect(third.rootIds).toBe(next.rootIds);
  });
});

describe("replaceRepliesPage", () => {
  it("drops the replaced replies and what's under them, keeping new and pinned ones", () => {
    const parent = makeComment({ id: "p", parentCommentId: null });
    const old = makeComment({ id: "old", parentCommentId: "p" });
    const oldChild = makeComment({ id: "old-child", parentCommentId: "old" });
    const pinned = makeComment({ id: "pinned", parentCommentId: "p" });
    const mine = makeComment({ id: "mine", parentCommentId: "p" });
    let store = insertComments(emptyCommentStore(), [parent]);
    store = applyRepliesPage(store, "p", page([old, pinned], "c2"));
    store = insertComments(store, [oldChild]);
    store = insertComments(store, [mine], { newlyAdded: true });

    const next = replaceRepliesPage(store, "p", page([makeComment({ id: "fresh", parentCommentId: "p" })], null), new Set(["pinned"]));
    expect(next.nodes.old).toBeUndefined();
    expect(next.nodes["old-child"]).toBeUndefined();
    expect(next.nodes.pinned).toBeDefined();
    expect(next.nodes.mine).toBeDefined();
    expect(next.nodes.p.childIds).toEqual(["pinned", "mine", "fresh"]);
    expect(next.nodes.p.repliesCursor).toBeNull();
  });

  it("relinks the viewer's new reply-to-a-reply under the reply the page brings again", () => {
    const p = makeComment({ id: "p", parentCommentId: null });
    const r = makeComment({ id: "r", parentCommentId: "p" });
    const n = makeComment({ id: "n", parentCommentId: "r" });
    let store = insertComments(emptyCommentStore(), [p]);
    store = applyRepliesPage(store, "p", page([r], null));
    store = insertComments(store, [n], { newlyAdded: true });
    expect(selectReplies(store, "r").newReplies.map((c) => c.id)).toEqual(["n"]);

    // The page brings r again with a nested page of its own, without n.
    const rAgain = {
      ...makeComment({ id: "r", parentCommentId: "p" }),
      replies: page([makeComment({ id: "s", parentCommentId: "r" })], null),
    } as Comment;
    const next = replaceRepliesPage(store, "p", page([rAgain], null));
    expect(selectReplies(next, "r").replies.map((c) => c.id)).toEqual(["s"]);
    expect(selectReplies(next, "r").newReplies.map((c) => c.id)).toEqual(["n"]);
  });
});

describe("commentStore — held author avatars (S#451)", () => {
  const avatar = { id: "avatar-1" } as any;
  const author = (extra: Record<string, unknown> = {}) =>
    ({ id: "user-1", name: "Ada", username: "ada", avatar: null, avatarFileId: "avatar-1", reputation: 0, metadata: {}, foreignId: null, role: "visitor", ...extra }) as any;

  it("keeps the author's avatar when the comment re-arrives without files", () => {
    let store = insertComments(emptyCommentStore(), [
      makeComment({ id: "a", user: author({ avatarFile: avatar }) }),
    ]);
    store = insertComments(store, [makeComment({ id: "a", content: "edited", user: author() })]);
    expect(store.nodes.a.comment.content).toBe("edited");
    expect(store.nodes.a.comment.user?.avatarFile).toBe(avatar);
  });

  it("drops it when the author's avatar changed, and takes a removal", () => {
    let store = insertComments(emptyCommentStore(), [
      makeComment({ id: "a", user: author({ avatarFile: avatar }) }),
    ]);
    store = insertComments(store, [makeComment({ id: "a", user: author({ avatarFileId: "avatar-2" }) })]);
    expect(store.nodes.a.comment.user).not.toHaveProperty("avatarFile");

    store = insertComments(emptyCommentStore(), [
      makeComment({ id: "b", user: author({ avatarFile: avatar }) }),
    ]);
    store = insertComments(store, [
      makeComment({ id: "b", user: author({ avatarFileId: null, avatarFile: null }) }),
    ]);
    expect(store.nodes.b.comment.user?.avatarFile).toBeNull();
  });

  it("doesn't bring an avatar back onto a placeholder's null user", () => {
    let store = insertComments(emptyCommentStore(), [
      makeComment({ id: "a", user: author({ avatarFile: avatar }) }),
    ]);
    store = insertComments(store, [makeComment({ id: "a", userId: null, user: null })]);
    expect(store.nodes.a.comment.user).toBeNull();
  });
});
