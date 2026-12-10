import { File } from "./File";
import { GrantSummary } from "./ReputationGrant";
import { EntityRecord } from "./Entity";
import { SpaceSummary } from "./Space";
import { Mention } from "./Mention";
import { UserSummary } from "./User";
import { ReactionCounts, ReactionType } from "./Reaction";
import { CursorPaginatedResponse } from "./IPaginatedResponse";

export interface GifData {
  id: string;
  url: string;
  gifUrl: string;
  gifPreviewUrl: string;
  // Server gifSchema requires both as strings (altText required, aspectRatio a string).
  altText: string;
  aspectRatio: string;
}

/**
 * The entity attached to a comment by `include=entity` / `include=space`: the
 * stored entity record, plus its own `files` when the include also contains
 * `"files"`. The other computed and associated fields an entity fetch adds
 * (`commentsCount`, `userReaction`, `nsfwEffective`, `user`, `topComments`,
 * `saved`, `grants`) are not included.
 */
export type CommentEntity = EntityRecord & {
  // Present only when include contains "space": a space summary (its avatar
  // with "files"). `null` when the entity isn't in a space.
  space?: SpaceSummary | null;
  // Present only when include contains "files".
  files?: File[];
};

export interface Comment {
  id: string;
  foreignId: string | null;
  entityId: string;
  spaceId: string | null; // The space of the comment's entity, if any
  // Populated when include contains "entity" or "space". `null` on your own
  // comment on an entity you can't see (its author blocked you).
  entity?: CommentEntity | null;
  userId: string | null; // `null` on placeholders
  user?: UserSummary | null; // A user summary, populated when include contains "user" (its `avatarFile` with "files"); `null` on placeholders
  parentCommentId: string | null;
  // Populated when include contains "parent". `null` when the comment has no
  // parent, or the parent can't be shown to the viewer.
  parentComment?: Comment | null;
  referencedCommentId: string | null; // The comment this one quotes, if any
  content: string | null;
  gif: GifData | null;
  mentions: Mention[];
  attachments: Record<string, any>[]; // `[]` on placeholders
  // The comment's images and files, in upload order, images with their
  // variants. Present only when the request's include contains "files"
  // (`[]` for none and without the files-images bundle). `[]` on placeholders.
  files?: File[];
  upvotes: string[];   // Legacy v6 — v7 uses reactionCounts
  downvotes: string[]; // Legacy v6 — v7 uses reactionCounts
  reactionCounts: ReactionCounts;
  userReaction: ReactionType | null; // The viewer's reaction, or null
  repliesCount: number;
  /**
   * Reputation-grant summary. Opt-in — present exactly when the read requested
   * `include=grants`. Once requested the server always returns the object,
   * zero-filled rather than omitted, on projects with no grants and on projects
   * without the reputation bundle alike.
   */
  grants?: GrantSummary;
  metadata: Record<string, any> | null; // `null` on placeholders
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  parentDeletedAt: string | null; // Legacy v6
  userDeletedAt: string | null;   // v7 user-initiated deletion (Reddit-style placeholder)
  moderationStatus: "approved" | "removed" | null;
  moderatedAt: string | null;
  moderatedById: string | null;
  moderatedByType: "client" | "user" | null;
  moderationReason: string | null;
  /**
   * The viewer blocked this comment's author, and the comment is returned in
   * full. Present on thread, history, single-comment, `topComments` and
   * reaction responses.
   */
  isAuthorBlocked?: boolean;
  /**
   * The comment exists but can't be shown to the viewer (a placeholder). The
   * server refuses replies and reactions on it.
   */
  isUnavailable?: boolean;
  /**
   * Nested replies — present only on thread fetches with `replyDepth > 0`;
   * absent at the depth boundary ("not fetched").
   */
  replies?: CursorPaginatedResponse<Comment>;
}

/** `include` values of a user's comment history and single-comment fetches. */
export type CommentInclude =
  | "user"
  | "entity"
  | "space"
  | "parent"
  | "grants"
  | "files";
export type CommentIncludeArray = CommentInclude[];
export type CommentIncludeParam = CommentInclude | CommentIncludeArray;

/** `include` values the thread endpoint (`GET /comments`) accepts. */
export type CommentThreadInclude = "user" | "grants" | "files";
export type CommentThreadIncludeArray = CommentThreadInclude[];
export type CommentThreadIncludeParam =
  | CommentThreadInclude
  | CommentThreadIncludeArray;

/** Comment sorts. Time order is `"createdAt"` with `sortDir`. */
export type CommentsSortBy = "createdAt" | "top" | "controversial";

/** Sorts for the nested reply levels. */
export type CommentReplySortBy = "createdAt" | "top" | "controversial";
