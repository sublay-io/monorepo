import type {
  ChatMessage,
  QuotedChatMessage,
  SentChatMessage,
} from "../interfaces/models/ChatMessage";
import type { ReputationGrant } from "../interfaces/models/ReputationGrant";
import type {
  Conversation,
  ConversationPreview,
} from "../interfaces/models/Conversation";
import type { ConversationMember } from "../interfaces/models/ConversationMember";

// ─── Server → Client events ────────────────────────────────────────────────

type ModerationDetailKey = "moderationReason" | "moderatedById" | "moderatedByType";

/**
 * A message as `message:created` sends it: the sent message (no reaction data
 * or grant summary) without the moderation details (`moderationReason`,
 * `moderatedById`, `moderatedByType`), on the message or its `quotedMessage`.
 * Read them over REST. `localId` is echoed when the sender passed one.
 *
 * Live updates have no `include`: the message always carries its `files`
 * (`[]` without the files-images bundle), and its sender and the quoted
 * message's sender always carry `avatarFile` (`null` when there is none or
 * without the bundle), as do the quoted message's `files`.
 */
export type SocketChatMessage = Omit<
  SentChatMessage,
  ModerationDetailKey | "quotedMessage"
> & {
  localId?: string;
  quotedMessage: Omit<QuotedChatMessage, ModerationDetailKey> | null;
};

/**
 * A member as `member:joined` sends it: the row without the personal mute
 * state (the new member is never the viewer's own row), with its `user` as a
 * user summary carrying `avatarFile` (`null` when there is none or without
 * the files-images bundle); `user` is `null` when the user is gone.
 */
export type SocketConversationMember = Omit<
  ConversationMember,
  "mutedUntil" | "mutedForever"
>;

/**
 * A conversation update, as `conversation:updated` sends it: the
 * conversation's id and each field the update set. `avatarFile` comes with
 * `avatarFileId` whenever the avatar changed: the new File, or `null` once the
 * avatar is removed.
 */
export type SocketConversationPatch = { conversationId: string } & Partial<
  Pick<
    Conversation,
    "name" | "description" | "avatarFileId" | "avatarFile" | "postingPermission"
  >
>;

// This is a hand-maintained mirror of the server's own copy (server
// src/types/socket.ts) — nothing typechecks the two against each other, so a
// field declared here that the server never sends compiles cleanly and fails
// silently at runtime. Message-scoped events all carry `conversationId`;
// handlers tolerate its absence so an SDK ahead of its server still works.
export interface ServerToClientEvents {
  "message:created": (message: SocketChatMessage) => void;
  "message:updated": (payload: {
    messageId: string;
    conversationId: string;
    content: string | null;
    gif: ChatMessage["gif"];
    mentions: ChatMessage["mentions"];
    metadata: Record<string, any>;
    editedAt: string | null;
  }) => void;
  "message:deleted": (payload: {
    messageId: string;
    conversationId: string;
    userDeletedAt: string;
  }) => void;
  "message:removed": (payload: {
    messageId: string;
    conversationId: string;
  }) => void;
  "message:reaction": (payload: {
    messageId: string;
    conversationId: string;
    emoji: string;
    userId: string;
    delta: 1 | -1;
    reactionCounts: Record<string, number>;
  }) => void;
  // A reputation grant landed on a message in this conversation. `grant` is the
  // full created row (its `senderId` is null for an app mint); `summary` is the
  // message's recomputed positive-grant totals.
  //
  // `summary` carries NO `viewerTotal`, unlike the HTTP read surfaces: this is a
  // room broadcast and that figure is per-viewer, so one number would be wrong
  // for every recipient but one. Clients derive their own from `grant.senderId`
  // + `grant.amount`, exactly as they do from `message:reaction`'s `delta`.
  "message:grant": (payload: {
    messageId: string;
    conversationId: string;
    grant: ReputationGrant & { targetType: "message" };
    summary: { total: number; count: number };
  }) => void;
  "thread:reply_count": (payload: {
    messageId: string;
    conversationId: string;
    threadReplyCount: number;
  }) => void;
  "typing:start": (payload: {
    userId: string;
    conversationId: string;
  }) => void;
  "typing:stop": (payload: {
    userId: string;
    conversationId: string;
  }) => void;
  "member:joined": (payload: {
    conversationId: string;
    member: SocketConversationMember;
  }) => void;
  "member:left": (payload: {
    conversationId: string;
    userId: string;
  }) => void;
  "conversation:updated": (patch: SocketConversationPatch) => void;
  "conversation:deleted": (payload: { conversationId: string }) => void;
  // Fired to a recipient when they're added to a brand-new conversation (DM
  // target, group initial members, newly added group member). Carries that
  // recipient's full ConversationPreview so the inbox inserts the row live,
  // always with its files: the conversation's, members' and last-message
  // sender's `avatarFile` and the last message's `files`.
  "conversation:created": (preview: ConversationPreview) => void;
}

// ─── Client → Server events ────────────────────────────────────────────────

export interface ClientToServerEvents {
  "join:conversation": (payload: { conversationId: string }) => void;
  "leave:conversation": (payload: { conversationId: string }) => void;
  "typing:start": (payload: { conversationId: string }) => void;
  "typing:stop": (payload: { conversationId: string }) => void;
}
