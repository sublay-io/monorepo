import { Comment } from "../interfaces/models/Comment";
import { CursorPaginatedResponse } from "../interfaces/PaginatedResponse";
import { keepHeldAvatar } from "../utils/heldAvatar";

/**
 * The comment section's internal store (plan §5.3, D16, D20).
 *
 * Every comment is stored once, keyed by id. A node's children are ordered,
 * de-duplicated ids (`childIds`) rather than copies, so an update to a comment
 * is seen everywhere it's rendered. Alongside the nodes, `rootIds` is the
 * ordered top-level list under the same rules. Detached subtree roots (a reply
 * whose parent isn't in the store) are kept as nodes but are not in `rootIds`.
 *
 * Every function here is pure: it takes a store and returns a new one (or the
 * same one when nothing changed).
 */
export interface CommentNode {
  /** The comment, with any nested `replies` stripped. */
  comment: Comment;
  /** Ordered, de-duplicated ids of this comment's loaded replies. */
  childIds: string[];
  /** Posted by the viewer during this session. */
  new: boolean;
  /** Where "load more replies" continues. */
  repliesCursor: string | null;
  /** `false` = this comment's replies were never fetched. */
  repliesLoaded: boolean;
  /** Meaningful once `repliesLoaded`; see `nodeRepliesHasMore`. */
  repliesHasMore: boolean;
}

export interface CommentStore {
  nodes: Record<string, CommentNode>;
  rootIds: string[];
}

export const emptyCommentStore = (): CommentStore => ({ nodes: {}, rootIds: [] });

/** The comment without its nested `replies` envelope. */
export function stripNestedReplies(comment: Comment): Comment {
  if (!("replies" in comment)) return comment;
  const { replies: _replies, ...rest } = comment;
  return rest as Comment;
}

interface UpsertOptions {
  newlyAdded?: boolean;
}

/**
 * A store being built by one `insertComments` batch. `nodes` is a copy made
 * once for the batch and written in place; the root list and each parent's
 * child list are copied the first time the batch adds to them, with a Set
 * beside each for de-duplication. The store the batch started from is never
 * written to.
 */
interface StoreDraft {
  nodes: Record<string, CommentNode>;
  rootIds: string[];
  /** Set once `rootIds` is this batch's own copy. */
  rootIdSet: Set<string> | null;
  /** Parents whose `childIds` array is this batch's own copy. */
  childIdSets: Map<string, Set<string>>;
}

/**
 * Insert or refresh one comment in the draft (no recursion into `replies` —
 * the caller flattens). Rules:
 * - a re-arriving comment refreshes `comment` only; its replies cursor,
 *   loaded flag and hasMore never move backwards. Exception: a node whose
 *   replies were never loaded adopts the incoming nested cursor/hasMore.
 * - a re-arriving copy read without `files` keeps its author's held
 *   `avatarFile` while the author's `avatarFileId` is unchanged
 *   (`keepHeldAvatar`).
 * - `new` is sticky: an own new comment stays new when a fetch returns it.
 * - the comment is linked under its parent when the parent is in the store
 *   (or added to `rootIds` when it's top-level); otherwise it's a detached
 *   subtree root.
 */
function upsertOne(
  draft: StoreDraft,
  incoming: Comment,
  options: UpsertOptions,
): void {
  const nested = incoming.replies;
  const comment = stripNestedReplies(incoming);
  const existing = draft.nodes[comment.id];

  let node: CommentNode;
  if (existing) {
    node = {
      ...existing,
      comment:
        comment.user !== undefined
          ? { ...comment, user: keepHeldAvatar(comment.user, existing.comment.user) ?? null }
          : comment,
      new: existing.new || !!options.newlyAdded,
    };
    if (!existing.repliesLoaded && nested) {
      node.repliesLoaded = true;
      node.repliesCursor = nested.pagination.nextCursor;
      node.repliesHasMore = nested.pagination.hasMore;
    }
  } else {
    node = {
      comment,
      childIds: [],
      new: !!options.newlyAdded,
      repliesLoaded: !!nested,
      repliesCursor: nested ? nested.pagination.nextCursor : null,
      repliesHasMore: nested ? nested.pagination.hasMore : false,
    };
  }
  draft.nodes[comment.id] = node;
  // A refreshed node keeps the child list (and its Set) the batch already
  // copied for it, so nothing to do for `childIdSets` here.

  if (comment.parentCommentId) {
    const parent = draft.nodes[comment.parentCommentId];
    if (!parent) return;
    let childIdSet = draft.childIdSets.get(comment.parentCommentId);
    if (!childIdSet) {
      if (parent.childIds.includes(comment.id)) return;
      // First addition under this parent in the batch: copy its list once.
      const childIds = [...parent.childIds];
      childIdSet = new Set(childIds);
      draft.childIdSets.set(comment.parentCommentId, childIdSet);
      draft.nodes[comment.parentCommentId] = { ...parent, childIds };
    }
    if (childIdSet.has(comment.id)) return;
    childIdSet.add(comment.id);
    draft.nodes[comment.parentCommentId].childIds.push(comment.id);
  } else {
    if (!draft.rootIdSet) {
      if (draft.rootIds.includes(comment.id)) return;
      draft.rootIds = [...draft.rootIds];
      draft.rootIdSet = new Set(draft.rootIds);
    }
    if (draft.rootIdSet.has(comment.id)) return;
    draft.rootIdSet.add(comment.id);
    draft.rootIds.push(comment.id);
  }
}

/**
 * Insert comments in order, flattening each one's nested `replies`
 * parent-first (so every nested reply finds its parent already stored). The
 * store is copied once for the whole batch, not once per comment.
 */
export function insertComments(
  store: CommentStore,
  comments: Comment[] | undefined,
  options: UpsertOptions = {},
): CommentStore {
  if (!comments || comments.length === 0) return store;
  const draft: StoreDraft = {
    nodes: { ...store.nodes },
    rootIds: store.rootIds,
    rootIdSet: null,
    childIdSets: new Map(),
  };
  const walk = (list: Comment[]) => {
    for (const comment of list) {
      upsertOne(draft, comment, options);
      if (comment.replies?.data?.length) walk(comment.replies.data);
    }
  };
  walk(comments);
  return { nodes: draft.nodes, rootIds: draft.rootIds };
}

/**
 * Store a page of a comment's direct replies (a `parentCommentId` fetch): insert them
 * under the parent and move the parent's replies cursor forward. Unlike a
 * re-arrival, this is the parent's own "load more", so its cursor/hasMore are
 * replaced and it's marked loaded.
 */
export function applyRepliesPage(
  store: CommentStore,
  parentId: string,
  page: CursorPaginatedResponse<Comment>,
): CommentStore {
  // Replies whose parent isn't stored still go in (detached), but there's no
  // node to move forward.
  let next = insertComments(store, page.data);
  const parent = next.nodes[parentId];
  if (!parent) return next;
  next = {
    ...next,
    nodes: {
      ...next.nodes,
      [parentId]: {
        ...parent,
        repliesLoaded: true,
        repliesCursor: page.pagination.nextCursor,
        repliesHasMore: page.pagination.hasMore,
      },
    },
  };
  return next;
}

/**
 * Carry over what a top-level refetch should keep, from `previous` (the store
 * before) into `next` (the fresh store with the new first page in it):
 *
 * - the reply pages loaded under a comment that is still listed: its loaded
 *   replies (and everything under them), cursor and `hasMore`, when the new
 *   page didn't bring its replies itself;
 * - the viewer's own new comments, at any level, wherever their parent is
 *   still in the store (or at the top level), with everything under them,
 *   linked under that parent again.
 *
 * Comments `next` already holds keep `next`'s copy.
 */
export function carryOverOnRefetch(
  previous: CommentStore,
  next: CommentStore,
): CommentStore {
  const nodes: Record<string, CommentNode> = { ...next.nodes };
  const rootIds = [...next.rootIds];
  const copySubtree = (rootId: string) => {
    const stack = [rootId];
    while (stack.length) {
      const id = stack.pop()!;
      const node = previous.nodes[id];
      if (!node || nodes[id]) continue;
      nodes[id] = node;
      stack.push(...node.childIds);
    }
  };
  const link = (parentId: string, childId: string) => {
    const parent = nodes[parentId];
    if (parent && !parent.childIds.includes(childId)) {
      nodes[parentId] = { ...parent, childIds: [...parent.childIds, childId] };
    }
  };

  // Reply pages loaded under comments that are still listed.
  for (const id of Object.keys(next.nodes)) {
    const before = previous.nodes[id];
    const now = nodes[id];
    if (!before?.repliesLoaded || now.repliesLoaded) continue;
    nodes[id] = {
      ...now,
      repliesLoaded: true,
      repliesCursor: before.repliesCursor,
      repliesHasMore: before.repliesHasMore,
    };
    for (const childId of before.childIds) {
      copySubtree(childId);
      link(id, childId);
    }
  }

  // The viewer's new comments whose parent is still there. Repeated until
  // nothing changes, so a new reply under another carried comment finds it.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, node] of Object.entries(previous.nodes)) {
      if (!node.new || nodes[id]) continue;
      const parentId = node.comment.parentCommentId;
      if (parentId && !nodes[parentId]) continue;
      copySubtree(id);
      if (parentId) link(parentId, id);
      else if (!rootIds.includes(id)) rootIds.push(id);
      changed = true;
    }
  }
  // A new comment already carried (inside a subtree) is linked to its parent.
  for (const [id, node] of Object.entries(nodes)) {
    const parentId = node.comment.parentCommentId;
    if (node.new && parentId && nodes[parentId]) link(parentId, id);
    else if (node.new && !parentId && !rootIds.includes(id)) rootIds.push(id);
  }

  return { nodes, rootIds };
}

/**
 * Store a comment's first page of replies again (a refetch): the replies
 * loaded before are unlinked from the parent and dropped from the store with
 * everything under them — except the viewer's own new replies and the
 * `pinned` ids (the highlighted comment and its parent) — and the page is
 * applied as by `applyRepliesPage`. A kept new reply whose parent the page
 * brought again is linked under it again.
 */
export function replaceRepliesPage(
  store: CommentStore,
  parentId: string,
  page: CursorPaginatedResponse<Comment>,
  pinned: ReadonlySet<string> = new Set(),
): CommentStore {
  const parent = store.nodes[parentId];
  if (!parent) return applyRepliesPage(store, parentId, page);
  const keep = (id: string) => !!store.nodes[id]?.new || pinned.has(id);
  const nodes = {
    ...store.nodes,
    [parentId]: { ...parent, childIds: parent.childIds.filter(keep) },
  };
  const stack = parent.childIds.filter((id) => !keep(id));
  while (stack.length) {
    const id = stack.pop()!;
    const node = nodes[id];
    if (!node || keep(id)) continue;
    delete nodes[id];
    stack.push(...node.childIds);
  }
  const next = applyRepliesPage({ ...store, nodes }, parentId, page);
  // A kept new reply under a reply the page brought again (a fresh node,
  // with only the page's own children) is linked under it once more.
  let relinked: Record<string, CommentNode> | null = null;
  for (const [id, node] of Object.entries(next.nodes)) {
    const parentOf = node.comment.parentCommentId;
    if (!node.new || !parentOf) continue;
    const current = (relinked ?? next.nodes)[parentOf];
    if (!current || current.childIds.includes(id)) continue;
    relinked = relinked ?? { ...next.nodes };
    relinked[parentOf] = { ...current, childIds: [...current.childIds, id] };
  }
  return relinked ? { ...next, nodes: relinked } : next;
}

/**
 * Insert a deep-linked comment: the parent first, then the target. The parent
 * lists the target as a child and — unless its replies were already loaded —
 * stays "not loaded", so it has more to load exactly when its `repliesCount`
 * exceeds what it already shows (see `nodeRepliesHasMore`); its first "load
 * replies" fetches normally and de-duplication keeps the target from
 * appearing twice.
 */
export function insertHighlightedComment(
  store: CommentStore,
  target: Comment,
  parent: Comment | null,
): CommentStore {
  let next = store;
  if (parent) next = insertComments(next, [stripNestedReplies(parent)]);
  next = insertComments(next, [stripNestedReplies(target)]);
  return next;
}

/** Remove a comment and its whole subtree. Safe on missing ids. */
export function removeComment(store: CommentStore, commentId: string): CommentStore {
  const node = store.nodes[commentId];
  if (!node) return store;

  const nodes = { ...store.nodes };
  const stack = [commentId];
  while (stack.length) {
    const id = stack.pop()!;
    const current = nodes[id];
    if (!current) continue;
    stack.push(...current.childIds);
    delete nodes[id];
  }

  const parentId = node.comment.parentCommentId;
  if (parentId && nodes[parentId]) {
    nodes[parentId] = {
      ...nodes[parentId],
      childIds: nodes[parentId].childIds.filter((id) => id !== commentId),
    };
  }

  return {
    nodes,
    rootIds: store.rootIds.includes(commentId)
      ? store.rootIds.filter((id) => id !== commentId)
      : store.rootIds,
  };
}

/** Apply `update` to one stored comment. No-op on a missing id. */
export function patchComment(
  store: CommentStore,
  commentId: string,
  update: (comment: Comment) => Comment,
): CommentStore {
  const node = store.nodes[commentId];
  if (!node) return store;
  return {
    ...store,
    nodes: {
      ...store.nodes,
      [commentId]: { ...node, comment: stripNestedReplies(update(node.comment)) },
    },
  };
}

/**
 * Optimistic user-delete: the comment stays as a placeholder (its replies stay
 * intact) with the same fields blanked as the server's placeholder (§3.7).
 */
export function markCommentDeleted(
  store: CommentStore,
  commentId: string,
  deletedAt: string = new Date().toISOString(),
): CommentStore {
  return patchComment(store, commentId, (comment) => ({
    ...comment,
    userDeletedAt: deletedAt,
    // A deleted comment's grants are hidden from everyone (the server's zero).
    ...(comment.grants ? { grants: { total: 0, count: 0, viewerTotal: 0 } } : {}),
    userId: null,
    user: null,
    content: null,
    gif: null,
    metadata: null,
    mentions: [],
    attachments: [],
  }));
}

/** The fields `markCommentDeleted` blanks, as they were before. */
export type DeletedCommentFields = Pick<
  Comment,
  "userDeletedAt" | "grants" | "userId" | "user" | "content" | "gif" | "metadata" | "mentions" | "attachments"
> &
  // An edit that landed while the delete was out, put back with the rest.
  Partial<Pick<Comment, "updatedAt">>;

/** A comment's fields that `markCommentDeleted` blanks. */
export function pickDeletedCommentFields(comment: Comment): DeletedCommentFields {
  return {
    userDeletedAt: comment.userDeletedAt,
    grants: comment.grants,
    userId: comment.userId,
    user: comment.user,
    content: comment.content,
    gif: comment.gif,
    metadata: comment.metadata,
    mentions: comment.mentions,
    attachments: comment.attachments,
  };
}

/**
 * Undoes an optimistic `markCommentDeleted` whose delete failed: only while
 * the comment still carries the `userDeletedAt` stamp that call wrote (a
 * refetch that re-delivered it, or a newer delete, wins), and only the
 * blanked fields, so counts and other changes made meanwhile stay.
 */
export function restoreDeletedComment(
  store: CommentStore,
  commentId: string,
  fields: DeletedCommentFields,
  deletedAt: string,
): CommentStore {
  const node = store.nodes[commentId];
  if (!node || node.comment.userDeletedAt !== deletedAt) return store;
  const { grants, ...rest } = fields;
  return patchComment(store, commentId, (comment) => ({
    ...comment,
    ...rest,
    // `markCommentDeleted` zeroes grants only when the comment had them.
    ...(grants !== undefined ? { grants } : {}),
  }));
}

/**
 * A comment a moderator removed, as the server returns it: its author gets it
 * in full, marked removed; everyone else gets the placeholder, with the same
 * fields blanked as a deleted comment (§3.7).
 */
export function markCommentRemoved(
  store: CommentStore,
  commentId: string,
  viewerId: string | null | undefined,
): CommentStore {
  return patchComment(store, commentId, (comment) => {
    // A removed comment's grants are hidden from everyone, its author included.
    const grants = comment.grants ? { grants: { total: 0, count: 0, viewerTotal: 0 } } : {};
    if (viewerId && comment.userId === viewerId) {
      return { ...comment, ...grants, moderationStatus: "removed" };
    }
    return {
      ...comment,
      ...grants,
      moderationStatus: "removed",
      userId: null,
      user: null,
      content: null,
      gif: null,
      metadata: null,
      mentions: [],
      attachments: [],
    };
  });
}

/** Replies already shown under a comment whose replies were never fetched. */
function shownChildCount(store: CommentStore, node: CommentNode): number {
  return node.childIds.filter((id) => store.nodes[id]).length;
}

/**
 * Whether "load more replies" has anything to fetch. A comment whose replies
 * were never fetched has more when `repliesCount` exceeds the replies it
 * already shows — the viewer's own new replies and, for a highlighted
 * comment's parent, the highlighted reply (so a comment whose only reply is
 * your own, or the highlighted one, doesn't show "View replies").
 */
export function nodeRepliesHasMore(store: CommentStore, commentId: string): boolean {
  const node = store.nodes[commentId];
  if (!node) return false;
  if (node.repliesLoaded) return node.repliesHasMore;
  return (node.comment.repliesCount ?? 0) > shownChildCount(store, node);
}

const byCreatedAtDesc = (a: Comment, b: Comment) =>
  new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

/** Top-level comments: fetched ones in order, and the viewer's new ones newest-first. */
export function selectRootComments(store: CommentStore): {
  comments: Comment[];
  newComments: Comment[];
} {
  const comments: Comment[] = [];
  const newComments: Comment[] = [];
  for (const id of store.rootIds) {
    const node = store.nodes[id];
    if (!node) continue;
    (node.new ? newComments : comments).push(node.comment);
  }
  newComments.sort(byCreatedAtDesc);
  return { comments, newComments };
}

const byCreatedAtAsc = (a: Comment, b: Comment) => byCreatedAtDesc(b, a);

/**
 * A comment's loaded replies, split like the top level. The viewer's new
 * replies are newest first, or oldest first with `newRepliesOrder: "asc"`
 * (when they go after the loaded replies, see `useReplies`).
 */
export function selectReplies(
  store: CommentStore,
  commentId: string,
  newRepliesOrder: "asc" | "desc" = "desc",
): { replies: Comment[]; newReplies: Comment[] } {
  const node = store.nodes[commentId];
  if (!node) return { replies: [], newReplies: [] };
  const replies: Comment[] = [];
  const newReplies: Comment[] = [];
  for (const id of node.childIds) {
    const child = store.nodes[id];
    if (!child) continue;
    (child.new ? newReplies : replies).push(child.comment);
  }
  newReplies.sort(newRepliesOrder === "asc" ? byCreatedAtAsc : byCreatedAtDesc);
  return { replies, newReplies };
}
