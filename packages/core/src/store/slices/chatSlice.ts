import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { SocketChatMessage, SocketConversationPatch } from "../../types/socket";
import { resetAccountScopedState } from "../actions";
import { keepHeldAvatar } from "../../utils/heldAvatar";
import type {
  Conversation,
  ConversationPreview,
  ConversationPreviewLastMessage,
} from "../../interfaces/models/Conversation";
import type {
  ChatMessage,
  QuotedChatMessage,
} from "../../interfaces/models/ChatMessage";
import type { ConversationMember } from "../../interfaces/models/ConversationMember";
import type { ReputationGrant } from "../../interfaces/models/ReputationGrant";
import type { SublayState } from "../sublayReducers";

// ─── Sub-state shapes ────────────────────────────────────────────────────────

interface ConversationEntry {
  data: Conversation | null;
  loading: boolean;
  error: string | null;
}

interface MessagesBucket {
  items: ChatMessage[];
  loading: boolean;
  hasMore: boolean;
  // ID of the oldest message currently loaded — cursor for "load older" requests
  oldestMessageId: string | null;
  // ID of the newest message currently loaded — cursor for catch-up on socket reconnect
  newestMessageId: string | null;
}

interface ThreadBucket {
  items: ChatMessage[];
  loading: boolean;
  // Whether the server has newer replies than the fetched run (threads load
  // oldest first, so "more" is at the newest end)
  hasMore: boolean;
  // The newest reply in the unbroken run fetched from the start of the thread:
  // its id is the `after` cursor for loading more and for reconnect catch-up,
  // its createdAt orders it against newer replies. A live reply that lands
  // while `hasMore` is true sits beyond a gap and doesn't advance it; one that
  // lands at the end does.
  cursor: ThreadCursor | null;
}

/** The reply a thread continues from: `after` takes its `id`. */
export interface ThreadCursor {
  id: string;
  createdAt: string;
}

// ─── State ───────────────────────────────────────────────────────────────────

export interface ChatState {
  // Individual conversation detail, keyed by conversationId
  conversations: Record<string, ConversationEntry>;
  // Flat sorted list used for the inbox / conversation-list view
  conversationList: {
    items: ConversationPreview[];
    loading: boolean;
    hasMore: boolean;
    // `pagination.nextCursor` of the last page loaded (opaque; `null` when
    // the server has no more)
    cursor: string | null;
  };
  // Messages keyed by conversationId; stored ASC (oldest first, newest at end)
  messages: Record<string, MessagesBucket>;
  // Thread replies keyed by parentMessageId; stored ASC
  threads: Record<string, ThreadBucket>;
  // userIds currently typing, keyed by conversationId
  typingUsers: Record<string, string[]>;
  socketConnected: boolean;
  // Global unread totals — fetched on ChatProvider mount, kept in sync via socket events.
  // null means not yet fetched (use 0 as display fallback).
  totalUnreadCount: number | null;
  unreadConversationCount: number | null;
}

const initialState: ChatState = {
  conversations: {},
  conversationList: {
    items: [],
    loading: false,
    hasMore: true,
    cursor: null,
  },
  messages: {},
  threads: {},
  typingUsers: {},
  socketConnected: false,
  totalUnreadCount: null,
  unreadConversationCount: null,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Sort previews by lastMessageAt DESC, placing null values last. */
function sortPreviews(items: ConversationPreview[]): void {
  items.sort((a, b) => {
    if (!a.lastMessageAt && !b.lastMessageAt) return 0;
    if (!a.lastMessageAt) return 1;
    if (!b.lastMessageAt) return -1;
    return (
      new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  });
}

/** Return a fresh MessagesBucket with safe defaults. */
function emptyBucket(): MessagesBucket {
  return {
    items: [],
    loading: false,
    hasMore: true,
    oldestMessageId: null,
    newestMessageId: null,
  };
}

/**
 * Recompute oldestMessageId / newestMessageId cursors from the current items.
 * Temp IDs (prefixed "temp-") are excluded from cursor tracking because they
 * cannot be used as valid server-side pagination cursors.
 */
function refreshCursors(bucket: MessagesBucket): void {
  const realItems = bucket.items.filter((m) => !m.id.startsWith("temp-"));
  bucket.oldestMessageId = realItems.length > 0 ? realItems[0].id : null;
  bucket.newestMessageId =
    realItems.length > 0 ? realItems[realItems.length - 1].id : null;
}

/**
 * Every loaded copy of one message, across both buckets it can live in.
 *
 * The main stream (`state.messages[conversationId]`) holds top-level messages
 * only, matching the server's message list (which filters
 * `parentMessageId: null`); thread replies live only in their thread bucket
 * (`state.threads[parentMessageId]`), so a message is loaded in at most one
 * place. It returns a list so callers patch whatever is loaded without caring
 * which bucket holds it.
 *
 * `threads` is keyed by parentMessageId, which message-scoped socket payloads
 * don't carry, so the thread side is a scan. It is bounded by the number of
 * threads opened this session (buckets are kept after a thread closes). `conversationId` is optional so a
 * payload from a server that omits it still reaches thread replies.
 */
function findLoadedMessages(
  state: ChatState,
  conversationId: string | undefined,
  messageId: string
): ChatMessage[] {
  const found: ChatMessage[] = [];

  const inConversation = conversationId
    ? state.messages[conversationId]?.items.find((m) => m.id === messageId)
    : undefined;
  if (inConversation) found.push(inConversation);

  for (const bucket of Object.values(state.threads)) {
    const reply = bucket.items.find((m) => m.id === messageId);
    if (reply) found.push(reply);
  }

  return found;
}

/**
 * One loaded copy of a message: the message itself, the `quotedMessage`
 * embedded in a message that quotes it, or a conversation preview's
 * `lastMessage` (a preview subset: no mentions, metadata or grants).
 */
type LoadedCopy = ChatMessage | QuotedChatMessage | ConversationPreviewLastMessage;

/**
 * Whether a copy is a conversation preview's `lastMessage`. Not a type
 * predicate: a full message is also assignable to the preview shape, so a
 * predicate would narrow the other branch to `never`.
 */
function isPreviewCopy(message: LoadedCopy): boolean {
  return !("mentions" in message);
}

/**
 * Every loaded copy of a message: `findLoadedMessages`, the `quotedMessage`
 * embedded in any loaded message that quotes it, and a conversation
 * preview's `lastMessage` (the inbox list, and its mirror on the loaded
 * conversation), which shows a deleted or removed last message as its
 * placeholder too.
 */
function findLoadedCopies(
  state: ChatState,
  conversationId: string | undefined,
  messageId: string
): LoadedCopy[] {
  const found: LoadedCopy[] = findLoadedMessages(state, conversationId, messageId);
  const buckets = [
    ...Object.values(state.messages),
    ...Object.values(state.threads),
  ];
  for (const bucket of buckets) {
    for (const m of bucket?.items ?? []) {
      if (m.quotedMessage?.id === messageId) found.push(m.quotedMessage);
    }
  }
  for (const preview of state.conversationList.items) {
    if (preview.lastMessage?.id === messageId) found.push(preview.lastMessage);
  }
  for (const entry of Object.values(state.conversations)) {
    const last = (
      entry?.data as { lastMessage?: ConversationPreviewLastMessage | null } | null
    )?.lastMessage;
    if (last?.id === messageId) found.push(last);
  }
  return found;
}

/** Blank a message's content fields, as the server's placeholder does. */
function blankContent(message: LoadedCopy): void {
  message.content = null;
  message.gif = null;
  if (isPreviewCopy(message)) {
    // A preview copy carries `files` only when it was read with them.
    if ("files" in message) message.files = [];
    return;
  }
  const full = message as ChatMessage | QuotedChatMessage;
  full.metadata = null;
  full.mentions = [];
  if ("files" in full) full.files = undefined;
}

/**
 * A deleted message: content cleared, sender kept. An already-set
 * `userDeletedAt` (the server's, from `message:deleted`) is kept.
 */
function toDeletedPlaceholder(message: LoadedCopy, userDeletedAt: string): void {
  message.userDeletedAt = message.userDeletedAt ?? userDeletedAt;
  // A deleted message's grants are hidden from everyone, as a removed one's.
  if ("grants" in message && message.grants) message.grants = { total: 0, count: 0, viewerTotal: 0 };
  blankContent(message);
}

/** A removed message: in full for its author, otherwise content and sender cleared. */
function toRemovedPlaceholder(
  message: LoadedCopy,
  currentUserId: string | null
): void {
  message.moderationStatus = "removed";
  // A removed message's grants are hidden from everyone, its author included.
  if ("grants" in message && message.grants) message.grants = { total: 0, count: 0, viewerTotal: 0 };
  if (message.userId && message.userId === currentUserId) return;
  blankContent(message);
  message.userId = null;
  message.user = null;
}

/**
 * Add or update a message in an ASC-ordered list.
 *
 * Deduplication order:
 *  1. Match by real `id` → merge into the loaded copy (handles socket events after REST)
 *  2. Match by `localId` → merge into the optimistic placeholder
 *  3. Otherwise insert, maintaining chronological ASC order
 *
 * Merging rather than replacing matters because only the list and single-
 * message reads compute `reactionCounts` / `userReactions`: the send and edit
 * responses and the `message:created` payload don't carry them, so replacing
 * would wipe a message's reactions (and break the next reaction update). A
 * newly inserted message without them starts with none.
 *
 * `sendFailed` is client-only state, so a merge would keep it: a server copy
 * (a real id) clears it, since the message was delivered after all.
 *
 * The moderation details (`moderationReason`, `moderatedById`,
 * `moderatedByType`) are left out of the `message:created` payload. A merge
 * keeps the held copy's values — on the message and on its `quotedMessage`,
 * which a merge would otherwise replace wholesale — and an inserted message
 * missing them gets `null`, the value an ordinary member reads.
 */
const MODERATION_DETAIL_FIELDS = [
  "moderationReason",
  "moderatedById",
  "moderatedByType",
] as const;

/** `target` with each moderation detail it lacks taken from `source`. */
function withModerationDetails<T extends Record<string, any>>(
  target: T,
  source: Record<string, any> | null | undefined
): T {
  const result: Record<string, any> = { ...target };
  for (const field of MODERATION_DETAIL_FIELDS) {
    if (result[field] === undefined) result[field] = source?.[field] ?? null;
  }
  return result as T;
}

/**
 * Fields a message carries only when fetched with that `include`. Kept: the
 * chat hooks always ask for `files`, but a `grants` summary comes only with
 * `include: "grants"`, and a page read without either must not wipe what
 * another hook on the conversation loaded.
 */
const INCLUDE_ONLY_FIELDS = ["files", "grants"] as const;

/**
 * What a message copy without `files` / avatars keeps from the held copy of
 * the same message: its sender's held `avatarFile` (`keepHeldAvatar`), and
 * the same for the message it quotes, whose held `files` are kept too when
 * the incoming quote has none (unless the server blanks them,
 * `dropsHeldField`). Returns the incoming copy with those carried over.
 */
function carryHeldFiles<M extends ChatMessage | SocketChatMessage>(
  incoming: M,
  held: ChatMessage | null | undefined
): M {
  if (!held) return incoming;
  const result = { ...incoming } as M;
  if (incoming.user !== undefined) {
    result.user = keepHeldAvatar(incoming.user, held.user) ?? null;
  }
  const quote = incoming.quotedMessage;
  const heldQuote =
    quote && held.quotedMessage?.id === quote.id ? held.quotedMessage : null;
  if (quote && heldQuote) {
    const nextQuote: Record<string, any> = {
      ...quote,
      user: keepHeldAvatar(quote.user, heldQuote.user) ?? null,
    };
    if (!("files" in quote) && "files" in heldQuote && !dropsHeldField(quote, "files")) {
      nextQuote.files = heldQuote.files;
    }
    (result as any).quotedMessage = nextQuote;
  }
  return result;
}

/**
 * Whether a held copy's `files` / `grants` must not be kept on this message,
 * following what the server blanks:
 * - `files`: on a deleted message (for everyone), and on a removed message
 *   shown to someone other than its author (the server blanks its sender,
 *   `userId: null`); the author still sees their own removed message whole.
 * - `grants`: on any removed or deleted message (hidden from everyone, its
 *   author included).
 */
const dropsHeldField = (
  message: Partial<ChatMessage>,
  key: (typeof INCLUDE_ONLY_FIELDS)[number],
): boolean => {
  const removed = message.moderationStatus === "removed";
  if (key === "grants") return removed || !!message.userDeletedAt;
  return !!message.userDeletedAt || (removed && message.userId == null);
};

function upsertInto(
  items: ChatMessage[],
  incoming: ChatMessage | SocketChatMessage
): void {
  // A `message:created` copy has no moderation details. They're filled in
  // below: kept from the held copy on a merge, `null` on an insert.
  const message = incoming as ChatMessage;
  const merge = (existing: ChatMessage): ChatMessage => {
    const carried = carryHeldFiles(message, existing);
    const merged = withModerationDetails({ ...existing, ...carried }, existing);
    if (carried.quotedMessage) {
      const held =
        existing.quotedMessage?.id === carried.quotedMessage.id
          ? existing.quotedMessage
          : null;
      merged.quotedMessage = withModerationDetails(carried.quotedMessage, held);
    }
    if (!message.id.startsWith("temp-")) delete merged.sendFailed;
    // A placeholder fetched without an `include` doesn't keep the held
    // copy's files or grants (see `dropsHeldField`).
    for (const key of INCLUDE_ONLY_FIELDS) {
      if (!(key in message) && dropsHeldField(merged, key)) delete merged[key];
    }
    return merged;
  };

  const byIdIndex = items.findIndex((m) => m.id === message.id);
  if (byIdIndex !== -1) {
    items[byIdIndex] = merge(items[byIdIndex]);
    return;
  }

  if (message.localId) {
    const byClientIndex = items.findIndex((m) => m.localId === message.localId);
    if (byClientIndex !== -1) {
      items[byClientIndex] = merge(items[byClientIndex]);
      return;
    }
  }

  const inserted: ChatMessage = {
    ...withModerationDetails(message, null),
    reactionCounts: message.reactionCounts ?? {},
    userReactions: message.userReactions ?? [],
  };
  if (message.quotedMessage) {
    inserted.quotedMessage = withModerationDetails(message.quotedMessage, null);
  }
  const insertAt = items.findIndex(
    (m) =>
      new Date(m.createdAt).getTime() > new Date(message.createdAt).getTime()
  );
  if (insertAt === -1) {
    items.push(inserted);
  } else {
    items.splice(insertAt, 0, inserted);
  }
}

/**
 * The later of a thread cursor and the newest real reply in `messages`, by
 * `createdAt` and then `id`. The server orders by microsecond `createdAt` then
 * `id`; this compares milliseconds then `id`, so between replies in the same
 * millisecond it can pick one the server puts earlier. That is conservative:
 * paging `after` it can only fetch a reply again (de-duplicated by id), never
 * skip one.
 */
function advanceCursor(
  cursor: ThreadCursor | null,
  messages: ChatMessage[]
): ThreadCursor | null {
  let newest = cursor;
  for (const m of messages) {
    if (m.id.startsWith("temp-")) continue;
    const at = new Date(m.createdAt).getTime();
    const newestAt = newest ? new Date(newest.createdAt).getTime() : 0;
    if (!newest || at > newestAt || (at === newestAt && m.id > newest.id)) {
      newest = { id: m.id, createdAt: m.createdAt };
    }
  }
  return newest;
}

// ─── Slice ───────────────────────────────────────────────────────────────────

/**
 * Drop a held `avatarFile` that is no longer the conversation's avatar: a
 * read without `avatarFile` (Fetch Conversation, a preview) merges over a File
 * held from an earlier update or event, and must not keep a replaced or
 * removed avatar's File next to the new `avatarFileId`.
 */
function dropStaleAvatarFile(target: Partial<Conversation>): void {
  if (target.avatarFile && target.avatarFile.id !== target.avatarFileId) {
    delete target.avatarFile;
  }
}

// Not exported directly — use the actions below and the default reducer export.
// Exporting the slice itself causes TS4023 due to immer's internal WritableNonArrayDraft type.
const chatSlice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    // ── Conversation actions ─────────────────────────────────────────────────

    /**
     * Upsert a single conversation into the conversations map AND patch the
     * matching preview in conversationList.items so both stores stay in sync.
     * Merges into what's held: a response without `currentMember` or
     * `memberCount` (an update, a create) keeps the loaded ones.
     */
    setConversation(state, action: PayloadAction<Conversation>) {
      const conversation = action.payload;
      const { id } = conversation;

      if (!state.conversations[id]) {
        state.conversations[id] = { data: null, loading: false, error: null };
      }
      state.conversations[id].data = {
        ...state.conversations[id].data,
        ...conversation,
      };
      dropStaleAvatarFile(state.conversations[id].data!);
      state.conversations[id].loading = false;
      state.conversations[id].error = null;

      // Patch the matching preview in the list if it exists
      const previewIndex = state.conversationList.items.findIndex(
        (c) => c.id === id
      );
      if (previewIndex !== -1) {
        Object.assign(state.conversationList.items[previewIndex], conversation);
        dropStaleAvatarFile(state.conversationList.items[previewIndex] as Partial<Conversation>);
      }
    },

    setConversationLoading(
      state,
      action: PayloadAction<{ conversationId: string; loading: boolean }>
    ) {
      const { conversationId, loading } = action.payload;
      if (!state.conversations[conversationId]) {
        state.conversations[conversationId] = {
          data: null,
          loading,
          error: null,
        };
      } else {
        state.conversations[conversationId].loading = loading;
      }
    },

    /** Replace the entire conversation list (first-page load or refresh). */
    setConversationList(state, action: PayloadAction<ConversationPreview[]>) {
      state.conversationList.items = action.payload;
    },

    setConversationListLoading(state, action: PayloadAction<boolean>) {
      state.conversationList.loading = action.payload;
    },

    setConversationListHasMore(state, action: PayloadAction<boolean>) {
      state.conversationList.hasMore = action.payload;
    },

    setConversationListCursor(state, action: PayloadAction<string | null>) {
      state.conversationList.cursor = action.payload;
    },

    /**
     * Update lastMessageAt / lastMessage / unreadCount on a preview item, then
     * re-sort the list by lastMessageAt DESC NULLS LAST. Also patches
     * conversations[id].data so a split-screen layout (sidebar + chat view)
     * stays in sync without a separate fetch.
     */
    upsertConversationPreview(
      state,
      action: PayloadAction<{
        conversationId: string;
        patch: Partial<ConversationPreview>;
      }>
    ) {
      const { conversationId, patch } = action.payload;

      const previewIndex = state.conversationList.items.findIndex(
        (c) => c.id === conversationId
      );
      if (previewIndex !== -1) {
        Object.assign(state.conversationList.items[previewIndex], patch);
        sortPreviews(state.conversationList.items);
      }

      // Mirror the patch into the individual conversation entry if loaded
      if (state.conversations[conversationId]?.data) {
        Object.assign(state.conversations[conversationId].data!, patch);
      }
    },

    /**
     * Apply a `conversation:updated` event to the inbox row and to the loaded
     * conversation, whichever are held. `avatarFile` goes only where a File is
     * kept (the loaded conversation, or a row that already holds one); the
     * list's order doesn't change.
     */
    applyConversationUpdate(state, action: PayloadAction<SocketConversationPatch>) {
      const { conversationId, avatarFile, ...fields } = action.payload;
      const targets: Array<Partial<Conversation>> = [];
      const preview = state.conversationList.items.find((c) => c.id === conversationId);
      if (preview) targets.push(preview as Partial<Conversation>);
      const data = state.conversations[conversationId]?.data;
      if (data) targets.push(data);
      for (const target of targets) {
        Object.assign(target, fields);
        if (avatarFile !== undefined && (target === data || "avatarFile" in target)) {
          target.avatarFile = avatarFile;
        }
        dropStaleAvatarFile(target);
      }
    },

    /**
     * Insert a full ConversationPreview into the inbox list. If a preview with
     * the same id already exists, patch it in place (idempotent — no duplicate,
     * no positional change unless lastMessageAt changed). On a fresh insert the
     * list is re-sorted by lastMessageAt DESC NULLS LAST. The mirror on the
     * conversation entry merges, so its `currentMember` is kept.
     *
     * Deliberately does NOT touch totalUnreadCount / unreadConversationCount:
     * those globals are owned by setUnreadSummary / increment / clearUnread, and
     * folding an inserted preview's unreadCount into them is the double-count
     * trap the live-list plan calls out.
     */
    insertConversationPreview(
      state,
      action: PayloadAction<ConversationPreview>
    ) {
      const preview = action.payload;
      const existingIndex = state.conversationList.items.findIndex(
        (c) => c.id === preview.id
      );

      if (existingIndex !== -1) {
        // Patch in place — idempotent on repeat
        Object.assign(state.conversationList.items[existingIndex], preview);
      } else {
        state.conversationList.items.push(preview);
      }
      sortPreviews(state.conversationList.items);

      // Mirror into the individual conversation entry like the existing upsert
      if (!state.conversations[preview.id]) {
        state.conversations[preview.id] = {
          data: null,
          loading: false,
          error: null,
        };
      }
      state.conversations[preview.id].data = {
        ...state.conversations[preview.id].data,
        ...preview,
      };
      dropStaleAvatarFile(state.conversations[preview.id].data!);
    },

    /**
     * Forget the held `currentMember` of a conversation the user was just
     * added to (`conversation:created`): one held from before a removal is
     * stale. `useConversation` refetches it when the key is gone.
     */
    forgetCurrentMember: (state, action: PayloadAction<string>) => {
      const data = state.conversations[action.payload]?.data;
      if (data) delete (data as Partial<Conversation>).currentMember;
    },

    /**
     * Apply the current user's own mute change: the inbox row's
     * `mutedUntil` / `mutedForever`, and the loaded conversation's
     * `currentMember`. Dispatched by `useMuteConversation`.
     */
    applyOwnMute(
      state,
      action: PayloadAction<{
        conversationId: string;
        currentMember: ConversationMember;
      }>
    ) {
      const { conversationId, currentMember } = action.payload;
      const mutedUntil = currentMember.mutedUntil ?? null;
      const mutedForever = currentMember.mutedForever ?? false;

      const preview = state.conversationList.items.find(
        (c) => c.id === conversationId
      );
      if (preview) {
        preview.mutedUntil = mutedUntil;
        preview.mutedForever = mutedForever;
      }

      const data = state.conversations[conversationId]?.data;
      if (data) {
        data.currentMember = { ...data.currentMember, ...currentMember };
        // The entry can hold a preview (inserted from the inbox); keep its
        // mute fields in step too.
        if ("mutedForever" in data) {
          Object.assign(data, { mutedUntil, mutedForever });
        }
      }
    },

    /**
     * Remove a conversation preview from the inbox list.
     *
     * If the removed row was loaded (present in the list) and carried unread
     * messages, adjust the globals exactly as clearUnread would: decrement
     * totalUnreadCount by its unreadCount and unreadConversationCount by 1
     * (clamped at 0). If the conversation was NOT loaded we cannot know its
     * unread count, so we leave the globals to the debounced summary refetch —
     * guessing here is the double-count trap.
     */
    removeConversationPreview(state, action: PayloadAction<string>) {
      const conversationId = action.payload;
      const index = state.conversationList.items.findIndex(
        (c) => c.id === conversationId
      );

      if (index !== -1) {
        const prevCount = state.conversationList.items[index].unreadCount ?? 0;
        state.conversationList.items.splice(index, 1);
        if (prevCount > 0) {
          if (state.totalUnreadCount !== null) {
            state.totalUnreadCount = Math.max(
              0,
              state.totalUnreadCount - prevCount
            );
          }
          if (state.unreadConversationCount !== null) {
            state.unreadConversationCount = Math.max(
              0,
              state.unreadConversationCount - 1
            );
          }
        }
      }

      // Drop any cached detail / message buckets for the removed conversation
      delete state.conversations[conversationId];
      delete state.messages[conversationId];
    },

    incrementUnread(state, action: PayloadAction<string>) {
      const conversationId = action.payload;
      const preview = state.conversationList.items.find(
        (c) => c.id === conversationId
      );
      if (preview) {
        const wasZero = (preview.unreadCount ?? 0) === 0;
        preview.unreadCount = (preview.unreadCount ?? 0) + 1;
        // Only bump conversation count if this conversation just became unread
        if (wasZero && state.unreadConversationCount !== null) {
          state.unreadConversationCount += 1;
        }
      }
      // Always bump total — even if conversation not in the loaded list
      if (state.totalUnreadCount !== null) {
        state.totalUnreadCount += 1;
      }
    },

    clearUnread(state, action: PayloadAction<string>) {
      const conversationId = action.payload;
      const preview = state.conversationList.items.find(
        (c) => c.id === conversationId
      );
      if (preview) {
        const prevCount = preview.unreadCount ?? 0;
        preview.unreadCount = 0;
        if (prevCount > 0) {
          if (state.totalUnreadCount !== null) {
            state.totalUnreadCount = Math.max(0, state.totalUnreadCount - prevCount);
          }
          if (state.unreadConversationCount !== null) {
            state.unreadConversationCount = Math.max(0, state.unreadConversationCount - 1);
          }
        }
      }
    },

    /** Initialize global unread totals from the server on ChatProvider mount. */
    setUnreadSummary(
      state,
      action: PayloadAction<{ totalUnread: number; unreadConversationCount: number }>
    ) {
      state.totalUnreadCount = action.payload.totalUnread;
      state.unreadConversationCount = action.payload.unreadConversationCount;
    },

    // ── Message actions ──────────────────────────────────────────────────────

    setMessagesLoading(
      state,
      action: PayloadAction<{ conversationId: string; loading: boolean }>
    ) {
      const { conversationId, loading } = action.payload;
      if (!state.messages[conversationId]) {
        state.messages[conversationId] = emptyBucket();
      }
      state.messages[conversationId].loading = loading;
    },

    setMessagesHasMore(
      state,
      action: PayloadAction<{ conversationId: string; hasMore: boolean }>
    ) {
      const { conversationId, hasMore } = action.payload;
      if (!state.messages[conversationId]) {
        state.messages[conversationId] = emptyBucket();
      }
      state.messages[conversationId].hasMore = hasMore;
    },

    /**
     * Add or update a message where it belongs: a top-level message in its
     * conversation bucket, a thread reply in its thread bucket. A reply whose
     * thread isn't loaded is dropped — the main stream never holds replies,
     * and the parent's `threadReplyCount` arrives on its own event. See
     * `upsertInto` for deduplication.
     */
    upsertMessage(state, action: PayloadAction<ChatMessage | SocketChatMessage>) {
      // `upsertInto` fills a socket copy's missing moderation details.
      const message = action.payload as ChatMessage;
      const { conversationId, parentMessageId } = message;

      if (parentMessageId) {
        const thread = state.threads[parentMessageId];
        if (!thread) return;
        upsertInto(thread.items, message);
        // A reply at the end of a fully fetched thread extends the run — but
        // only while the socket is up. With it down, others' replies may be
        // missing before this one (your own send still confirms over REST),
        // and reconnect catch-up has to page from before them.
        if (!thread.hasMore && state.socketConnected) {
          thread.cursor = advanceCursor(thread.cursor, [message]);
        }
        return;
      }

      if (!state.messages[conversationId]) {
        state.messages[conversationId] = emptyBucket();
      }
      const bucket = state.messages[conversationId];
      upsertInto(bucket.items, message);
      refreshCursors(bucket);
    },

    /**
     * Replace a conversation's loaded messages with its latest page (given
     * oldest first), as a fresh start: messages loaded before it are dropped,
     * so no gap can sit between them and the page, and `hasMore` is the page's.
     * Kept: optimistic `temp-` messages, and messages newer than the page's
     * newest (live ones that landed while the page was in flight). A message
     * on the page keeps its held `files` / `grants` when the page's copy has
     * none (fetched without that `include`), except where the server blanks
     * them (`dropsHeldField`).
     */
    replaceMessages(
      state,
      action: PayloadAction<{
        conversationId: string;
        messages: ChatMessage[];
        hasMore: boolean;
      }>
    ) {
      const { conversationId, messages, hasMore } = action.payload;
      const previous = state.messages[conversationId];
      const held = previous?.items ?? [];
      let newestAt: number | null = null;
      for (const m of messages) {
        const at = new Date(m.createdAt).getTime();
        if (newestAt === null || at > newestAt) newestAt = at;
      }
      const bucket = emptyBucket();
      bucket.items = held.filter(
        (m) =>
          m.id.startsWith("temp-") ||
          (newestAt !== null && new Date(m.createdAt).getTime() > newestAt)
      );
      // A message the page brings again keeps the opt-in fields (`include`)
      // another hook on this conversation fetched, and its sender's and
      // quote's held avatars and files (`carryHeldFiles`), when the page's
      // copy doesn't carry them.
      const heldById = new Map(held.map((m) => [m.id, m]));
      for (const m of messages) {
        const prev = heldById.get(m.id);
        const kept: Partial<ChatMessage> = {};
        if (prev) {
          for (const key of INCLUDE_ONLY_FIELDS) {
            if (!(key in m) && key in prev && !dropsHeldField(m, key)) {
              (kept as any)[key] = prev[key];
            }
          }
        }
        upsertInto(bucket.items, { ...carryHeldFiles(m, prev), ...kept });
      }
      bucket.hasMore = hasMore;
      bucket.loading = previous?.loading ?? false;
      refreshCursors(bucket);
      state.messages[conversationId] = bucket;
    },

    /**
     * Insert a pending optimistic message with a `temp-{uuid}` id immediately
     * before the POST fires. The message is replaced by upsertMessage when the
     * server response arrives (matched via localId).
     */
    addOptimisticMessage(state, action: PayloadAction<ChatMessage>) {
      const message = action.payload;
      const { conversationId, parentMessageId } = message;

      if (parentMessageId) {
        state.threads[parentMessageId]?.items.push(message);
        return;
      }

      if (!state.messages[conversationId]) {
        state.messages[conversationId] = emptyBucket();
      }
      // Optimistic messages are always the newest — append to end
      state.messages[conversationId].items.push(message);
      // Do NOT update cursor IDs — temp IDs are not valid pagination cursors
    },

    /**
     * Mark a failed optimistic message with sendFailed: true so the UI can
     * show a retry prompt. The message is NOT removed from the list.
     */
    failOptimisticMessage(
      state,
      action: PayloadAction<{ conversationId: string; localId: string }>
    ) {
      const { conversationId, localId } = action.payload;
      const buckets = [
        state.messages[conversationId],
        ...Object.values(state.threads),
      ];
      for (const bucket of buckets) {
        const message = bucket?.items.find((m) => m.localId === localId);
        if (message) {
          message.sendFailed = true;
          return;
        }
      }
    },

    /**
     * Soft-delete a message by marking it with the current time as userDeletedAt
     * and clearing its content. Matches server behavior (Reddit-style placeholder).
     */
    removeMessage(
      state,
      action: PayloadAction<{ conversationId: string; messageId: string }>
    ) {
      const { conversationId, messageId } = action.payload;
      const userDeletedAt = new Date().toISOString();
      for (const message of findLoadedMessages(state, conversationId, messageId)) {
        toDeletedPlaceholder(message, userDeletedAt);
      }
    },

    /**
     * Update the reactionCounts map on every loaded copy of a message (main
     * stream and thread replies, see `findLoadedMessages`). If userId matches
     * the current user, add or remove the emoji from userReactions accordingly.
     * Dispatched by ChatProvider on `message:reaction` socket events and by
     * `useToggleReaction` optimistically.
     */
    updateReactions(
      state,
      action: PayloadAction<{
        conversationId?: string;
        messageId: string;
        reactionCounts: Record<string, number>;
        userId: string;
        emoji: string;
        delta: 1 | -1;
        currentUserId: string;
      }>
    ) {
      const {
        conversationId,
        messageId,
        reactionCounts,
        userId,
        emoji,
        delta,
        currentUserId,
      } = action.payload;

      for (const message of findLoadedMessages(state, conversationId, messageId)) {
        message.reactionCounts = reactionCounts;

        // Keep userReactions in sync for the current user only
        if (userId === currentUserId) {
          if (delta === 1) {
            if (!message.userReactions.includes(emoji)) {
              message.userReactions.push(emoji);
            }
          } else {
            message.userReactions = message.userReactions.filter(
              (e) => e !== emoji
            );
          }
        }
      }
    },

    /**
     * Merge fields into every loaded copy of a message (see
     * `findLoadedCopies`): the main stream, thread replies, copies quoted in
     * other messages, and a conversation preview's last message. Dispatched by
     * ChatProvider for `message:updated` (an edit) and `thread:reply_count`.
     * No-ops when the message isn't loaded.
     */
    patchMessage(
      state,
      action: PayloadAction<{
        conversationId?: string;
        messageId: string;
        patch: Partial<ChatMessage>;
      }>
    ) {
      const { conversationId, messageId, patch } = action.payload;
      for (const message of findLoadedCopies(state, conversationId, messageId)) {
        if (isPreviewCopy(message)) {
          // A preview carries only its subset of fields, content cut to 100.
          if (patch.content !== undefined) {
            message.content =
              patch.content === null ? null : Array.from(patch.content).slice(0, 100).join("");
          }
          if (patch.gif !== undefined) message.gif = patch.gif;
          continue;
        }
        Object.assign(message, patch);
      }
    },

    /**
     * Mark a message deleted by its author, on every loaded copy
     * (conversation and thread buckets, and wherever another message quotes
     * it): a placeholder with its sender kept, as the server returns it.
     *
     * Dispatched by ChatProvider on `message:deleted` socket events.
     */
    markMessageDeleted(
      state,
      action: PayloadAction<{
        conversationId?: string;
        messageId: string;
        userDeletedAt: string;
      }>
    ) {
      const { conversationId, messageId, userDeletedAt } = action.payload;
      for (const message of findLoadedCopies(state, conversationId, messageId)) {
        // The server's timestamp wins over a client-clock one set earlier.
        message.userDeletedAt = userDeletedAt;
        toDeletedPlaceholder(message, userDeletedAt);
      }
    },

    /**
     * Mark a message moderator-removed, on every loaded copy (as above). Its
     * author keeps it in full; for everyone else it becomes a placeholder with
     * the sender blanked, as the server returns it on every read.
     *
     * Dispatched by ChatProvider on `message:removed` socket events.
     */
    markMessageRemoved(
      state,
      action: PayloadAction<{
        conversationId?: string;
        messageId: string;
        currentUserId: string | null;
      }>
    ) {
      const { conversationId, messageId, currentUserId } = action.payload;
      for (const message of findLoadedCopies(state, conversationId, messageId)) {
        toRemovedPlaceholder(message, currentUserId);
      }
    },

    /**
     * Apply the current user's own successful delete: their own message
     * becomes a deleted placeholder; someone else's (a group admin's delete)
     * becomes a removed one — the same two outcomes the server records.
     *
     * Dispatched by `useDeleteMessage`.
     */
    applyOwnDelete(
      state,
      action: PayloadAction<{
        conversationId?: string;
        messageId: string;
        currentUserId: string | null;
        deletedAt: string;
      }>
    ) {
      const { conversationId, messageId, currentUserId, deletedAt } = action.payload;
      for (const message of findLoadedCopies(state, conversationId, messageId)) {
        // With no known current user, assume their own delete: the milder
        // outcome, and `message:removed` corrects it if it was an admin's.
        if (!currentUserId || message.userId === currentUserId) {
          toDeletedPlaceholder(message, deletedAt);
        } else {
          toRemovedPlaceholder(message, currentUserId);
        }
      }
    },

    /**
     * Apply a reputation grant that landed on a message.
     *
     * Dispatched by ChatProvider on `message:grant` socket events. Silently
     * no-ops when the message isn't loaded anywhere.
     *
     * Like `updateReactions`, this looks in the thread buckets as well as the
     * conversation bucket (see `findLoadedMessages`). Thread replies are a
     * grants-rendering surface — `useLiveChatMessages` passes its `include`
     * on the thread fetch path too — so a reducer that only reached
     * `state.messages` would render a reply's grant total on load and then
     * never update it live.
     *
     * `total`/`count` come straight from the server, which recomputes them from
     * the table on every event so a client that missed one still reconciles.
     * `viewerTotal` is NOT in the payload — it is per-viewer and this is a room
     * broadcast — so it is derived here from the grant's own `senderId` and
     * `amount`, exactly as `updateReactions` derives `userReactions` from
     * `userId` + `delta`.
     *
     * ## The seam with the fetched summary
     * A message loaded with `include: "grants"` already carries a summary.
     * The two mechanisms compose because only ONE field is incremental: the
     * absolute `total`/`count` are overwritten (so they can never drift or
     * double-count), and `viewerTotal` accrues on top of the fetched baseline.
     *
     * When the message was fetched WITHOUT "grants" there is no
     * baseline, so `viewerTotal` starts at 0 and reflects only grants seen
     * live. `total`/`count` are exact either way. An app that renders the
     * viewer's own figure should pass `include: "grants"`.
     */
    updateGrants(
      state,
      action: PayloadAction<{
        conversationId: string;
        messageId: string;
        grant: Pick<ReputationGrant, "senderId" | "amount">;
        summary: { total: number; count: number };
        currentUserId: string;
      }>
    ) {
      const { conversationId, messageId, grant, summary, currentUserId } =
        action.payload;

      const messages = findLoadedMessages(state, conversationId, messageId);
      if (messages.length === 0) return;

      // The server only broadcasts positive grants, but the amount guard keeps
      // this honest if that ever changes.
      const viewerDelta =
        currentUserId && grant.senderId === currentUserId && grant.amount > 0
          ? grant.amount
          : 0;

      for (const message of messages) {
        const previousViewerTotal = message.grants?.viewerTotal ?? 0;
        message.grants = {
          total: summary.total,
          count: summary.count,
          viewerTotal: previousViewerTotal + viewerDelta,
        };
      }
    },

    // ── Thread actions ───────────────────────────────────────────────────────

    setThreadReplies(
      state,
      action: PayloadAction<{
        parentMessageId: string;
        messages: ChatMessage[];
        hasMore: boolean;
      }>
    ) {
      const { parentMessageId, messages, hasMore } = action.payload;
      state.threads[parentMessageId] = {
        items: messages,
        loading: false,
        hasMore,
        cursor: advanceCursor(null, messages),
      };
    },

    /**
     * Merge a fetched page of thread replies (oldest first) into the thread:
     * upserts each reply, advances the cursor past the page and records
     * whether the server has more. Merging rather than replacing keeps any
     * live reply that landed while the page was in flight.
     */
    mergeThreadReplies(
      state,
      action: PayloadAction<{
        parentMessageId: string;
        messages: ChatMessage[];
        hasMore: boolean;
      }>
    ) {
      const { parentMessageId, messages, hasMore } = action.payload;
      if (!state.threads[parentMessageId]) {
        state.threads[parentMessageId] = {
          items: [],
          loading: false,
          hasMore,
          cursor: null,
        };
      }
      const thread = state.threads[parentMessageId];
      for (const message of messages) upsertInto(thread.items, message);
      thread.cursor = advanceCursor(thread.cursor, messages);
      thread.hasMore = hasMore;
    },

    /**
     * Start loading a thread from its first reply (the fetch on open): marks it
     * loading and forgets the fetched run. A bucket kept from an earlier open
     * may hold a cursor that moved past replies missed while the thread was
     * closed; resetting before the fetch, not when it lands, keeps a reconnect
     * catch-up or a failed load from resuming after them. Loaded replies stay
     * on screen; the first page and `loadMore` refresh them.
     */
    startThreadLoad(state, action: PayloadAction<{ parentMessageId: string }>) {
      const { parentMessageId } = action.payload;
      const thread = state.threads[parentMessageId];
      state.threads[parentMessageId] = {
        items: thread?.items ?? [],
        loading: true,
        hasMore: true,
        cursor: null,
      };
    },

    setThreadLoading(
      state,
      action: PayloadAction<{ parentMessageId: string; loading: boolean }>
    ) {
      const { parentMessageId, loading } = action.payload;
      if (!state.threads[parentMessageId]) {
        state.threads[parentMessageId] = {
          items: [],
          loading,
          hasMore: true,
          cursor: null,
        };
      } else {
        state.threads[parentMessageId].loading = loading;
      }
    },

    // ── Typing indicator actions ─────────────────────────────────────────────

    /** Replace the full typing-user list for a conversation. */
    setTypingUsers(
      state,
      action: PayloadAction<{ conversationId: string; userIds: string[] }>
    ) {
      const { conversationId, userIds } = action.payload;
      state.typingUsers[conversationId] = userIds;
    },

    // ── Socket connection ────────────────────────────────────────────────────

    setSocketConnected(state, action: PayloadAction<boolean>) {
      state.socketConnected = action.payload;
    },
  },
  extraReducers: (builder) => {
    // Every hand-rolled slice returns to its initial state on an account
    // change. RTK-Query's cache is handled separately by
    // `baseApi.util.resetApiState()`; this covers what that does not.
    builder.addCase(resetAccountScopedState, () => initialState);
  },
});

// ─── Action exports ──────────────────────────────────────────────────────────

export const {
  applyOwnMute,
  setConversation,
  setConversationLoading,
  setConversationList,
  setConversationListLoading,
  setConversationListHasMore,
  setConversationListCursor,
  upsertConversationPreview,
  applyConversationUpdate,
  insertConversationPreview,
  forgetCurrentMember,
  removeConversationPreview,
  incrementUnread,
  clearUnread,
  setUnreadSummary,
  setMessagesLoading,
  setMessagesHasMore,
  replaceMessages,
  upsertMessage,
  addOptimisticMessage,
  failOptimisticMessage,
  removeMessage,
  updateReactions,
  patchMessage,
  markMessageDeleted,
  markMessageRemoved,
  applyOwnDelete,
  updateGrants,
  setThreadReplies,
  mergeThreadReplies,
  startThreadLoad,
  setThreadLoading,
  setTypingUsers,
  setSocketConnected,
} = chatSlice.actions;

export default chatSlice.reducer;

// ─── Selectors ───────────────────────────────────────────────────────────────

export const selectConversation =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.conversations[conversationId]?.data ?? null;

export const selectConversationLoading =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.conversations[conversationId]?.loading ?? false;

export const selectConversationList = (state: { sublay: SublayState }) =>
  state.sublay.chat.conversationList.items;

export const selectConversationListLoading = (state: {
  sublay: SublayState;
}) => state.sublay.chat.conversationList.loading;

export const selectConversationListHasMore = (state: {
  sublay: SublayState;
}) => state.sublay.chat.conversationList.hasMore;

export const selectConversationListCursor = (state: {
  sublay: SublayState;
}) => state.sublay.chat.conversationList.cursor;

export const selectMessages =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.messages[conversationId]?.items ?? [];

export const selectMessagesLoading =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.messages[conversationId]?.loading ?? false;

export const selectMessagesHasMore =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.messages[conversationId]?.hasMore ?? true;

export const selectOldestMessageId =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.messages[conversationId]?.oldestMessageId ?? null;

export const selectNewestMessageId =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.messages[conversationId]?.newestMessageId ?? null;

export const selectThreadReplies =
  (parentMessageId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.threads[parentMessageId]?.items ?? [];

export const selectThreadLoading =
  (parentMessageId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.threads[parentMessageId]?.loading ?? false;

export const selectThreadHasMore =
  (parentMessageId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.threads[parentMessageId]?.hasMore ?? true;

export const selectThreadCursor =
  (parentMessageId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.threads[parentMessageId]?.cursor ?? null;

export const selectTypingUsers =
  (conversationId: string) =>
  (state: { sublay: SublayState }) =>
    state.sublay.chat.typingUsers[conversationId] ?? [];

export const selectSocketConnected = (state: { sublay: SublayState }) =>
  state.sublay.chat.socketConnected;

export const selectTotalUnreadCount = (state: { sublay: SublayState }) =>
  state.sublay.chat.totalUnreadCount;

export const selectUnreadConversationCount = (state: {
  sublay: SublayState;
}) => state.sublay.chat.unreadConversationCount;
