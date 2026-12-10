import { EntityRecord } from "./Entity";
import { Comment } from "./Comment";
import { ChatMessage } from "./ChatMessage";
import { SpaceSummary } from "./Space";
import { UserSummary } from "./User";
import { File } from "./File";

export type ReportTargetType = "entity" | "comment" | "message";

/**
 * The reasons the API accepts on a report. Server-enforced — anything outside
 * this set is rejected with `report/invalid-body`. Use `other` plus `details`
 * for anything the taxonomy doesn't cover.
 */
export type ReportReason =
  | "spam"
  | "inappropriateContent"
  | "harassment"
  | "misinformation"
  | "hateSpeech"
  | "violence"
  | "illegalActivity"
  | "selfHarm"
  | "other";
export type ReportStatus =
  | "pending"
  | "on-hold"
  | "escalated"
  | "dismissed"
  | "actioned"
  // Closed by the system with no moderator decision; the reason is in
  // actionTaken (e.g. the content was deleted by its author).
  | "auto-closed";

export interface UserReport {
  id: string;
  reportId: string;
  userId: string;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * A reported entity as the moderation queue returns it: the stored record and
 * its author (a user summary). With include "files": its own `files` and the
 * author's `avatarFile`.
 */
export type ReportEntityTarget = EntityRecord & {
  user: UserSummary | null;
  files?: File[];
};

/**
 * A reported comment as the moderation queue returns it: the stored record and
 * its author (a user summary). With include "files": its own `files` and the
 * author's `avatarFile`.
 */
export type ReportCommentTarget = Omit<
  Comment,
  | "entity"
  | "user"
  | "parentComment"
  | "userReaction"
  | "repliesCount"
  | "grants"
  | "isAuthorBlocked"
  | "isUnavailable"
  | "replies"
  | "metadata"
> & {
  metadata: Record<string, any>;
  user: UserSummary | null;
};

/**
 * A reported chat message as the moderation queue returns it: the stored
 * record and its sender (a user summary). With include "files": its own
 * `files` and the sender's `avatarFile`.
 */
export type ReportMessageTarget = Omit<
  ChatMessage,
  | "reactionCounts"
  | "userReactions"
  | "grants"
  | "quotedMessage"
  | "user"
  | "metadata"
> & {
  metadata: Record<string, any>;
  user: UserSummary | null;
};

/**
 * The space a report was filed in, as the moderation queue returns it: a
 * space summary (its `avatarFile` with include "files").
 */
export type ReportSpace = SpaceSummary;

interface ReportBase {
  id: string;
  spaceId: string | null;
  targetId: string;
  status: ReportStatus;
  reporterCount: number;
  actionTaken: string | null; // What the moderator (or the system, on auto-close) did
  createdAt: string;
  updatedAt: string;
  userReports: UserReport[];
  space: ReportSpace | null; // The space the report was filed in
}

/**
 * A report in the moderation queue. `target` is the reported content, typed by
 * `targetType`; `null` when it can no longer be found.
 */
export type Report =
  | (ReportBase & { targetType: "entity"; target: ReportEntityTarget | null })
  | (ReportBase & { targetType: "comment"; target: ReportCommentTarget | null })
  | (ReportBase & { targetType: "message"; target: ReportMessageTarget | null });

/**
 * What `POST /reports` returns: the caller's own report of the target (201 when
 * this call made it, 200 when the caller already has an open report of that
 * target). `id` is the caller's report record, not the shared report that
 * moderators see.
 */
export interface CreateReportResponse {
  id: string;
  targetId: string;
  targetType: ReportTargetType;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
}
