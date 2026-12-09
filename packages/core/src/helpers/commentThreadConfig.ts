import {
  CommentReplySortByOptions,
  CommentsSortByOptions,
} from "../interfaces/CommentsSortByOptions";
import { ReactionType } from "../interfaces/models/Reaction";

declare const process: { env: Record<string, string | undefined> };

/**
 * Mirrors of the server's thread limits (plan §3.2, D11). The worst-case
 * budget is the one real limit; `replyDepth` has its own cap only because each
 * level is one more query.
 */
export const COMMENT_REPLY_BUDGET = 500;
export const MAX_COMMENT_REPLY_DEPTH = 5;
export const MAX_COMMENT_LIMIT = 100;
export const DEFAULT_COMMENT_REPLY_LIMIT = 3;

/**
 * The most comments a thread request can return — the server's formula,
 * `limit × (1 + replyLimit + … + replyLimit^replyDepth)`, on the values
 * **after** the server clamps `limit` / `replyLimit` to 100.
 */
export function commentWorstCaseRows(
  limit: number,
  replyDepth: number,
  replyLimit: number,
): number {
  const clampedLimit = Math.min(limit, MAX_COMMENT_LIMIT);
  const clampedReplyLimit = Math.min(replyLimit, MAX_COMMENT_LIMIT);
  let perComment = 0;
  let levelSize = 1;
  for (let level = 0; level <= replyDepth; level++) {
    perComment += levelSize;
    levelSize *= clampedReplyLimit;
  }
  return clampedLimit * perComment;
}

/**
 * The deepest `replyDepth` (≤ `depth`) whose request fits the budget. Depth 0
 * always fits (`limit` alone is capped at 100).
 */
export function fitReplyDepthToBudget(
  limit: number,
  depth: number,
  replyLimit: number,
): number {
  let fitted = Math.min(depth, MAX_COMMENT_REPLY_DEPTH);
  while (fitted > 0 && commentWorstCaseRows(limit, fitted, replyLimit) > COMMENT_REPLY_BUDGET) {
    fitted--;
  }
  return fitted;
}

export interface CommentSortTrio {
  sortBy: CommentsSortByOptions;
  sortDir: "asc" | "desc";
  /** Set only when `sortBy` is `"top"`. */
  sortByReaction: ReactionType | undefined;
}

/**
 * The sort of the nested levels and of a page of direct replies, resolved
 * exactly the way the server resolves it. Replies don't follow the section's
 * sort: `replySortBy` defaults to `createdAt`, and `replySortDir` to oldest
 * first for `createdAt` and most first otherwise. The reaction applies only to
 * `top` (server default upvote). `controversial` ranks one way only, so its
 * direction is always `desc`.
 */
export function resolveReplySort(reply: {
  replySortBy?: CommentReplySortByOptions;
  replySortDir?: "asc" | "desc";
  replySortByReaction?: ReactionType;
}): CommentSortTrio {
  const sortBy = reply.replySortBy ?? "createdAt";
  const sortDir =
    sortBy === "controversial"
      ? "desc"
      : (reply.replySortDir ?? (sortBy === "createdAt" ? "asc" : "desc"));
  const sortByReaction = sortBy === "top" ? reply.replySortByReaction : undefined;
  return { sortBy, sortDir, sortByReaction };
}

/**
 * `replySortByReaction` as it may be sent: the server only accepts it with
 * `replySortBy=top`, and rejects the request otherwise.
 */
export function sendableReplySortByReaction(
  replySortBy: CommentReplySortByOptions | undefined,
  replySortByReaction: ReactionType | undefined,
): ReactionType | undefined {
  return replySortBy === "top" ? replySortByReaction : undefined;
}
