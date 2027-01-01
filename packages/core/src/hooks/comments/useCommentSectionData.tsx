import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Comment,
  CommentInclude,
  CommentThreadIncludeParam,
  GifData,
} from "../../interfaces/models/Comment";

import {
  CommentReplySortByOptions,
  CommentsSortByOptions,
} from "../../interfaces/CommentsSortByOptions";
import { UserSummary } from "../../interfaces/models/User";
import { authUserToSummary } from "../../utils/userSummary";
import useCreateComment from "./useCreateComment";
import { Mention } from "../../interfaces/models/Mention";
import { handleError } from "../../utils/handleError";
import { SUSPENDED_ERROR_CODE, isSuspendedError } from "../../errors/SuspendedError";
import useDeleteComment from "./useDeleteComment";
import useUpdateComment from "./useUpdateComment";
import useAddReaction from "../reactions/useAddReaction";
import { ReactionType } from "../../interfaces/models/Reaction";
import {
  CommentSectionInternals,
  CommentStoreSeed,
  useEntityCommentsInternal,
} from "./useEntityComments";
import {
  insertComments,
  insertHighlightedComment,
  markCommentDeleted,
  markCommentRemoved,
  patchComment,
  pickDeletedCommentFields,
  removeComment,
  restoreDeletedComment,
  type DeletedCommentFields,
} from "../../helpers/commentStore";

import useFetchComment from "./useFetchComment";
import { useUser } from "../user";
import { useSublayDispatch, useSublaySelector } from "../../store/hooks";
import { updateEntityInLists } from "../../store/slices/entityListsSlice";
import { selectUser as selectAuthUser } from "../../store/slices/authSlice";
import { Entity } from "../../interfaces/models/Entity";

import {
  useEntity,
  useFetchEntity,
  useFetchEntityByForeignId,
  useFetchOrCreateEntityByForeignId,
  useFetchEntityByShortId,
} from "../entities";
import { isUUID } from "../../utils/isUUID";
import { useStableObject } from "../useStableObject";
import { SublayError, toSublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";

/** A delete waiting on the server: its stamp and what it blanked. */
interface PendingDelete {
  deletedAt: string;
  fields: DeletedCommentFields;
}

/** The section's default `include`: each author with their avatar, and each comment's files. */
const DEFAULT_SECTION_INCLUDE: CommentThreadIncludeParam = ["user", "files"];

/** Whether an `include` (a value, a comma string or an array) asks for `files`. */
function includesFilesValue(include: string | readonly string[] | undefined): boolean {
  const values = include === undefined ? [] : Array.isArray(include) ? include : [include];
  return values
    .flatMap((value) => value.split(","))
    .some((value) => value.trim().toLowerCase() === "files");
}

/**
 * Whether an entity's id field is the one an id prop names. Compared as
 * strings (a caller may pass a number where the server returns a string);
 * `entityId` is a UUID, so its letter case doesn't matter.
 */
const sameId = (
  value: unknown,
  wanted: unknown,
  { ignoreCase = false }: { ignoreCase?: boolean } = {},
): boolean => {
  if (value === null || value === undefined) return false;
  const a = String(value);
  const b = String(wanted);
  return ignoreCase ? a.toLowerCase() === b.toLowerCase() : a === b;
};

/** Same precedence as the lookup: `entityId`, then `foreignId`, then `shortId`. */
const entityMatchesIds = (
  candidate: Entity,
  ids: {
    entityId?: string | null;
    foreignId?: string | null;
    shortId?: string | null;
  },
): boolean =>
  ids.entityId
    ? sameId(candidate.id, ids.entityId, { ignoreCase: true })
    : ids.foreignId
      ? sameId(candidate.foreignId, ids.foreignId)
      : ids.shortId
        ? sameId(candidate.shortId, ids.shortId)
        : true;

export interface MentionTriggers {
  user?: string;
  space?: string;
}

export interface UseCommentSectionDataProps {
  entity?: Entity | undefined | null;
  entityId?: string | undefined | null;
  foreignId?: string | undefined | null;
  shortId?: string | undefined | null;
  createIfNotFound?: boolean;

  callbacks?: Record<string, (...args: any[]) => void> | undefined;
  /** Top-level comments per page. Defaults to 10. */
  limit?: number;
  /** Runtime-changeable via `setSortBy`. Defaults to `"createdAt"` (newest first). */
  defaultSortBy?: CommentsSortByOptions;
  /** Initial sort direction; applies to every sort. Defaults to `"desc"`. */
  defaultSortDir?: "asc" | "desc";
  /** Initial reaction `top` ranks by (server default `"upvote"`). Runtime-changeable. */
  defaultSortByReaction?: ReactionType;
  /**
   * Sort for replies. Independent of the section sort: left out, replies are
   * oldest first (`createdAt` asc). Not runtime-changeable.
   */
  replySortBy?: CommentReplySortByOptions;
  replySortDir?: "asc" | "desc";
  replySortByReaction?: ReactionType;
  /**
   * Replies use the section's current sort (and change with `setSortBy` /
   * `setSortDir` / `setSortByReaction`), as on Reddit, instead of their own.
   * `replySortBy` / `replySortDir` / `replySortByReaction` are then ignored.
   * Defaults to `false`.
   */
  repliesFollowSort?: boolean;
  /**
   * Levels of replies to bring with every top-level page (0–5). Defaults to
   * 0: replies load on demand through `useReplies`.
   */
  replyDepth?: number;
  /** Replies per comment in the nested levels. Defaults to 3. */
  replyLimit?: number;
  /**
   * Applied at every level. Defaults to `["user", "files"]`: each author with
   * their avatar, and each comment's files.
   */
  include?: CommentThreadIncludeParam;
  highlightedCommentId?: string | null;
  mentionTriggers?: MentionTriggers;
}

export interface CommentSectionCreateCommentProps {
  parentCommentId?: string;
  content?: string;
  /** `null` or left out: no GIF. */
  gif?: GifData | null;
  mentions?: Mention[];
  autoReaction?: ReactionType;
}

/**
 * Why creating a comment failed. `code` and `message` come from the server's
 * error response and `status` is its HTTP status; all three are `undefined`
 * when no response arrived (a network error). `parentCommentId` is the comment that
 * was being replied to, or `null` for a top-level comment.
 */
export interface CommentCreateError {
  code?: string;
  message?: string;
  status?: number;
  parentCommentId: string | null;
}

export interface CommentSectionUpdateCommentProps {
  commentId: string;
  /**
   * The new text. `null` or a blank string clears the text; the server allows
   * that only when the comment keeps a GIF, attachments or files.
   */
  content: string | null;
}

export interface CommentSectionDeleteCommentProps {
  commentId: string;
}

export interface UseCommentSectionDataValues {
  /**
   * The entity the section is on. `undefined` until it is known: while the
   * section looks it up by `entityId` / `foreignId` / `shortId`, and when
   * that lookup failed (see `error`). Its `commentsCount` includes a comment
   * being posted through `createComment`.
   */
  entity: Entity | null | undefined;
  callbacks?: Record<string, (...args: any[]) => void> | undefined;
  comments: Comment[];
  newComments: Comment[];
  highlightedComment: {
    comment: Comment;
    parentComment: Comment | null;
  } | null;
  /**
   * `true` while the comment named by `highlightedCommentId` is being
   * fetched — until it's found, not found, or the fetch fails. `false` when
   * there's no `highlightedCommentId`.
   */
  highlightedCommentLoading: boolean;
  loading: boolean;
  /**
   * The last failure loading the section: the comment list, or the entity
   * itself when the section looks it up (`entityId` / `foreignId` /
   * `shortId`) and it can't be fetched. Cleared when the next load starts.
   * `loadMore()` retries a failed load, including a failed first page and a
   * failed entity lookup.
   */
  error: SublayError | null;
  hasMore: boolean;
  submittingComment: boolean;
  /**
   * The last failure creating a comment through `createComment`. Set when a
   * create fails; cleared when the next create starts. The same details are
   * passed to `callbacks.commentCreateFailedCallback`.
   */
  createError: CommentCreateError | null;
  /**
   * Fetch the next page of top-level comments, or retry the one that failed.
   * When the entity lookup failed, it retries that first; the list then loads
   * on its own. Does nothing while loading or when there's nothing more;
   * never throws (failures land in `error`).
   */
  loadMore: () => Promise<void>;
  /**
   * Reload the top-level comments from the first page with the current sort;
   * what is loaded stays until the new page replaces it. When the entity
   * lookup failed, it retries that instead. Never throws (failures land in
   * `error`).
   */
  refetch: () => Promise<void>;
  sortBy: CommentsSortByOptions;
  setSortBy: (newSortBy: CommentsSortByOptions) => void;
  /** Applies to every sort. */
  sortDir: "asc" | "desc";
  setSortDir: (newSortDir: "asc" | "desc") => void;
  /** The reaction `top` ranks by; only sent with `sortBy: "top"`. */
  sortByReaction: ReactionType | undefined;
  setSortByReaction: (newReaction: ReactionType | undefined) => void;
  /** A loaded comment by id (without nested `replies`). */
  getComment: (commentId: string) => Comment | undefined;
  pushMention: UserSummary | null;
  selectedComment: Comment | null;
  setSelectedComment: (newSelectedComment: Comment | null) => void;
  repliedToComment: Partial<Comment> | null;
  setRepliedToComment: (newRepliedToComment: Comment | null) => void;
  showReplyBanner: boolean;
  setShowReplyBanner: (show: boolean) => void;
  /** Reply under `comment`: it becomes the reply target and the banner shows. */
  handleDeepReply: (comment: Comment) => void;
  /**
   * Reply at the same level as `comment`: the reply target becomes
   * `comment`'s own parent (none for a top-level comment, so the reply is
   * top-level too), and `comment`'s author is pushed as a mention.
   */
  handleShallowReply: (comment: Comment) => void;

  /**
   * Post a comment on the section's entity. The comment shows at once and is
   * counted; resolves with the created comment.
   *
   * Rejects with a `SublayError` when nothing was posted. Refused before
   * sending, in this order: no signed-in user (`"sdk/not-signed-in"`, after
   * `callbacks.loginRequiredCallback`), no username when
   * `callbacks.usernameRequiredCallback` is set (`"sdk/invalid-state"`, after
   * that callback), the entity not loaded yet (`"sdk/not-loaded"`), no GIF
   * and text of one character or less (`"sdk/invalid-input"`, after
   * `callbacks.commentTooShortCallback`), a create already in flight
   * (`"sdk/in-progress"`). When the request fails, the comment and its counts
   * are taken back, `createError` is set and
   * `callbacks.commentCreateFailedCallback` fires before it rejects with the
   * server's error.
   *
   * If the section moved to another entity meanwhile, it still resolves with
   * the comment, which isn't added to the section.
   */
  createComment: (props: CommentSectionCreateCommentProps) => Promise<Comment>;
  /**
   * Edit a comment's text. Resolves with the comment as the section held it
   * when the call started, with the new `content`, `metadata` and
   * `updatedAt` from the server; the section's copy gets the same fields.
   * Use this value to confirm the edit: `getComment` shows it only after the
   * next render. A comment the section hasn't loaded resolves as the
   * server's bare row, without `user` or reactions.
   *
   * Rejects with a `SublayError`: `"sdk/invalid-input"` (before sending) when
   * `commentId` isn't a UUID or `content` is left out, otherwise the server's
   * error, with the section's copy unchanged. If the section moved to
   * another entity meanwhile, it still resolves and writes nothing.
   */
  updateComment: (props: CommentSectionUpdateCommentProps) => Promise<Comment>;
  /**
   * Delete a comment. It becomes a placeholder at once (its replies stay)
   * and resolves when the server confirms. A comment the server reports as
   * already deleted or not found (`comment/already-deleted`,
   * `comment/not-found`) counts as deleted: it resolves and the placeholder
   * stays.
   *
   * Rejects with a `SublayError`: `"sdk/invalid-input"` (before sending) when
   * `commentId` isn't a UUID, otherwise the server's error, after the
   * comment's text, author and files are put back.
   */
  deleteComment: (props: CommentSectionDeleteCommentProps) => Promise<void>;
}

export function useCommentSectionDataInternal(
  props: UseCommentSectionDataProps,
): { values: UseCommentSectionDataValues; internals: CommentSectionInternals } {
  const {
    entity: entityProp,
    entityId,
    foreignId,
    shortId,
    createIfNotFound,

    defaultSortBy = "createdAt" as CommentsSortByOptions,
    defaultSortDir = "desc",
    defaultSortByReaction,
    replySortBy,
    replySortDir,
    replySortByReaction,
    repliesFollowSort,
    replyDepth,
    replyLimit,
    include = DEFAULT_SECTION_INCLUDE,
    limit = 10,
    callbacks: callbacksProp = {},
    highlightedCommentId,
    mentionTriggers: mentionTriggersProp,
  } = props;

  const mentionTriggers = {
    user: mentionTriggersProp?.user ?? "@",
    space: mentionTriggersProp?.space ?? "#",
  };

  // Stabilize callbacks reference to prevent unnecessary re-renders
  const callbacks = useStableObject(callbacksProp);

  const { entity: entityFromContext, setEntity: setContextEntity } =
    useEntity();
  // The entity the id props ask for, as a key (`null` without id props).
  // `createIfNotFound` is part of it: turning it on is a new lookup.
  const wantedEntityKey =
    entityId || foreignId || shortId
      ? `${entityId ?? ""}-${foreignId ?? ""}-${shortId ?? ""}-${createIfNotFound ? "create" : ""}`
      : null;
  // Whether an entity is the one the id props name (any entity, without id
  // props). Same precedence as the lookup: `entityId`, `foreignId`, `shortId`.
  const isWantedEntity = (candidate: Entity) =>
    entityMatchesIds(candidate, { entityId, foreignId, shortId });
  // The entity handed to the section: the `entity` prop, else the one in
  // `EntityProvider`'s context. It's used when it is the entity the section
  // was asked for (no id props, or the id prop names it); otherwise the
  // section fetches its own by `entityId` / `foreignId` / `shortId` (below).
  const suppliedEntity = entityProp ?? entityFromContext;
  const usableSuppliedEntity =
    suppliedEntity && isWantedEntity(suppliedEntity) ? suppliedEntity : undefined;
  // Stable while its content is the same, so an object created again on every
  // render (an inline `entity={{ ... }}`) isn't a change.
  const followedEntity = useStableObject(usableSuppliedEntity);
  // Where the section's entity lives, which is where its optimistic
  // `commentsCount` goes:
  // - `context`: the `EntityProvider` holds this entity, so its copy is
  //   updated (the rest of the page sees the count too). Also the case when
  //   the caller passes that same entity on as the `entity` prop.
  // - `overlay`: the entity is the caller's `entity` prop. That object is
  //   never written to; the section lays the count over what it exposes
  //   (below) until the caller's entity catches up.
  // - neither: the section's own copy (the entity it fetched).
  const entityHome = {
    context:
      !!followedEntity &&
      !!setContextEntity &&
      entityFromContext?.id === followedEntity.id,
    overlay: !!followedEntity && (!!entityProp || !setContextEntity),
  };
  // The section's own copy: the entity it fetched, or the last one it
  // followed (kept if the supplied entity goes away).
  const [ownEntity, setEntity] = useState<Entity | null | undefined>(
    followedEntity,
  );
  const followedEntityRef = useRef(followedEntity);
  // A section that takes its entity from the `EntityProvider` alone (no
  // `entity` prop, no id props) keeps the last one only while the provider
  // has none yet (`undefined`, a load under way). Once the provider says
  // there is nothing (`null`: its load failed, or the entity was deleted),
  // the section lets go of it too, so it never lists or posts to an entity
  // the page no longer shows.
  const contextSaysNothing =
    !entityProp && !wantedEntityKey && entityFromContext === null;
  useEffect(() => {
    followedEntityRef.current = followedEntity;
    if (followedEntity) setEntity(followedEntity);
    else if (contextSaysNothing) setEntity(undefined);
  }, [followedEntity, contextSaysNothing]);
  // A supplied entity is followed as it changes. A new object for the same
  // entity, such as an updated `commentsCount`, only replaces the entity the
  // section exposes: the list, the store and the highlight are keyed on the
  // entity's id, so they reset only when the id changes.
  // The section's own copy counts only while it is the entity the id props
  // name: once they name another one, the section has no entity until that
  // one is fetched (it doesn't keep showing, or posting to, the previous one).
  const baseEntity =
    followedEntity ??
    (ownEntity && !contextSaysNothing && isWantedEntity(ownEntity) ? ownEntity : undefined);
  const baseEntityRef = useRef(baseEntity);
  baseEntityRef.current = baseEntity;
  const overlaysCountRef = useRef(entityHome.overlay);
  overlaysCountRef.current = entityHome.overlay;

  // The optimistic `commentsCount` for an entity supplied as a prop. The
  // caller owns that object, so the count is laid over it in what the section
  // exposes, until the caller supplies an entity whose count has caught up
  // (or another entity). `settled` = the create it came from has finished;
  // `suppliedCount` is the caller's count at that moment. Any later change
  // to the caller's count — up or down — is newer than the overlay, which
  // is then dropped.
  const [countOverlay, setCountOverlay] = useState<{
    entityId: string;
    count: number;
    settled: boolean;
    suppliedCount?: number;
  } | null>(null);
  const overlayIsForEntity =
    !!countOverlay &&
    entityHome.overlay &&
    !!baseEntity &&
    countOverlay.entityId === baseEntity.id;
  const overlayAhead =
    overlayIsForEntity &&
    (baseEntity!.commentsCount ?? 0) < countOverlay!.count &&
    (!countOverlay!.settled ||
      (baseEntity!.commentsCount ?? 0) === countOverlay!.suppliedCount);
  // A finished overlay is dropped for good once the caller's count has
  // caught up or changed at all, or the section is given another entity.
  if (countOverlay && countOverlay.settled && !overlayAhead) {
    setCountOverlay(null);
  }
  const overlaidCount = overlayAhead ? countOverlay!.count : null;
  const entity = useMemo(
    () =>
      baseEntity && overlaidCount !== null
        ? { ...baseEntity, commentsCount: overlaidCount }
        : baseEntity,
    [baseEntity, overlaidCount],
  );

  // Loaded entity lists get the section's count changes too (see
  // `bumpCounts` / `settleCounts`).
  const dispatch = useSublayDispatch();

  const { user } = useUser();

  const { values: entityComments, internals } = useEntityCommentsInternal({
    entityId: entity?.id,
    defaultSortBy,
    defaultSortDir,
    defaultSortByReaction,
    replySortBy,
    replySortDir,
    replySortByReaction,
    repliesFollowSort,
    replyDepth,
    replyLimit,
    limit,
    include,
  });
  const {
    comments,
    newComments,
    loading,
    error,
    hasMore,
    sortBy,
    setSortBy,
    sortDir,
    setSortDir,
    sortByReaction,
    setSortByReaction,
    loadMore,
    refetch,
    getComment,
  } = entityComments;
  const { store, setStore, seedRef } = internals;

  const createComment = useCreateComment();
  const deleteComment = useDeleteComment();
  const updateComment = useUpdateComment();
  const addReaction = useAddReaction();
  const fetchComment = useFetchComment();
  const fetchEntity = useFetchEntity();
  const fetchEntityByForeignId = useFetchEntityByForeignId();
  const fetchOrCreateEntityByForeignId = useFetchOrCreateEntityByForeignId();
  const fetchEntityByShortId = useFetchEntityByShortId();

  const fetchingCommentIdRef = useRef<string | null>(null);

  // A highlight belongs to one highlighted id on one entity. When the id
  // changes, or the section switches to another entity, the epoch moves on:
  // the old highlight stops being shown, stops being seeded into resets, and
  // a late response for it is dropped. Done during render so the section's
  // reset (an effect) already runs without the old seed.
  const currentEntityId = entity?.id ?? null;
  const highlightTrackRef = useRef({
    epoch: 0,
    highlightId: highlightedCommentId ?? null,
    entityId: currentEntityId,
  });
  {
    const track = highlightTrackRef.current;
    const highlightChanged = track.highlightId !== (highlightedCommentId ?? null);
    const entitySwitched =
      track.entityId !== null && track.entityId !== currentEntityId;
    if (highlightChanged || entitySwitched) {
      highlightTrackRef.current = {
        epoch: track.epoch + 1,
        highlightId: highlightedCommentId ?? null,
        entityId: currentEntityId,
      };
      seedRef.current = null;
      fetchingCommentIdRef.current = null;
    } else if (track.entityId === null && currentEntityId !== null) {
      // The entity resolving for the first time isn't a switch.
      track.entityId = currentEntityId;
    }
  }
  const highlightEpoch = highlightTrackRef.current.epoch;
  // The entity the section shows now, for checking a highlight response.
  const sectionEntityIdRef = useRef<string | null>(null);
  sectionEntityIdRef.current = entity?.id ?? entityId ?? null;
  // The entity the section is on right now (`null` while it has none). A
  // create, edit or delete remembers the one it was sent for and compares on
  // settling: the section may have moved to another entity in between.
  const currentEntityIdRef = useRef<string | null>(currentEntityId);
  currentEntityIdRef.current = currentEntityId;

  // What the highlight fetch returned; the rendered copy comes from the store
  // (below), so edits, deletes and refreshes reach it.
  const [highlightSnapshot, setHighlightSnapshot] = useState<{
    epoch: number;
    comment: Comment;
    parentComment: Comment | null;
  } | null>(null);
  // The epoch whose highlight fetch has finished (found, not found or
  // failed). Derived against the current epoch, so a new highlighted id or an
  // entity switch is "loading" again until its own fetch settles.
  const [highlightSettledEpoch, setHighlightSettledEpoch] = useState<
    number | null
  >(null);
  const highlightedCommentLoading =
    !!highlightedCommentId && highlightSettledEpoch !== highlightEpoch;
  // A highlight fetched before the entity was known (the section was given a
  // `foreignId` / `shortId`) couldn't be checked against it then. Once the
  // entity is known, a highlight on another entity is dropped: not shown and
  // not seeded into resets. The seed is cleared here, during render, so the
  // reset the section runs for the newly known entity (an effect) starts from
  // an empty store, without this highlight's nodes.
  const highlightOnOtherEntity =
    !!highlightSnapshot &&
    highlightSnapshot.epoch === highlightEpoch &&
    !!currentEntityId &&
    !!highlightSnapshot.comment.entityId &&
    highlightSnapshot.comment.entityId !== currentEntityId;
  if (highlightOnOtherEntity) seedRef.current = null;
  const highlightedComment = useMemo(() => {
    if (
      !highlightSnapshot ||
      highlightSnapshot.epoch !== highlightEpoch ||
      highlightOnOtherEntity
    ) {
      return null;
    }
    const { comment, parentComment } = highlightSnapshot;
    return {
      comment: store.nodes[comment.id]?.comment ?? comment,
      parentComment: parentComment
        ? (store.nodes[parentComment.id]?.comment ?? parentComment)
        : null,
    };
  }, [highlightSnapshot, highlightEpoch, highlightOnOtherEntity, store]);
  // The highlighted comment is fetched with the section's include plus
  // `parent` (needed to seed the store). Keyed by string so an inline array
  // prop doesn't change identity every render.
  const highlightIncludeKey = Array.from(
    new Set([...(Array.isArray(include) ? include : [include]), "parent"]),
  ).join(",");
  // The entity lookup (id props only). `wanted` is the key the section is
  // on now: a response for any other key is dropped. `requested` is the key
  // of the lookup in flight, so the same one isn't sent twice. `failed` is
  // the key whose lookup failed: it isn't sent again on its own, only by
  // `loadMore()` (the retry) or after the section has been on another key.
  const wantedEntityKeyRef = useRef<string | null>(wantedEntityKey);
  const requestedEntityKeyRef = useRef<string | null>(null);
  const failedEntityKeyRef = useRef<string | null>(null);
  const [entityFetchFailure, setEntityFetchFailure] = useState<{
    key: string;
    error: SublayError;
  } | null>(null);

  const submittingComment = useRef(false);
  const [submittingCommentState, setSubmittingCommentState] = useState(false); // required to trigger rerenders
  const [createError, setCreateError] = useState<CommentCreateError | null>(null);

  const [pushMention, setPushMention] = useState<null | UserSummary>(null);

  const [repliedToComment, setRepliedToComment] =
    useState<Partial<Comment> | null>(null);
  const [showReplyBanner, setShowReplyBanner] = useState(false);
  const [selectedComment, setSelectedComment] = useState<Comment | null>(null);
  // The latest reply target, for a create that settles after it changed.
  const replyTargetRef = useRef(repliedToComment);
  replyTargetRef.current = repliedToComment;

  // The reply target, its banner, the pushed mention, the selected comment
  // and the last create failure all point at comments of one entity. When
  // the section moves to another entity they are cleared, during render, so
  // no render (and no create) carries them over.
  const [stateEntityId, setStateEntityId] = useState(currentEntityId);
  if (stateEntityId !== currentEntityId) {
    setStateEntityId(currentEntityId);
    // The entity resolving for the first time isn't a switch.
    if (stateEntityId !== null) {
      setRepliedToComment(null);
      replyTargetRef.current = null;
      setShowReplyBanner(false);
      setPushMention(null);
      setSelectedComment(null);
      setCreateError(null);
    }
  }

  // For replies that appear as a child of the comment they are replying to.
  const handleDeepReply = useCallback(
    (comment: Comment) => {
      setRepliedToComment!(comment);
      setShowReplyBanner(true);
    },
    [setRepliedToComment],
  );

  // For replies that appear at the same level as the comment they are
  // replying to: the target is that comment's own parent (none when it is
  // top-level), and its author is pushed as a mention (e.g. @username).
  const handleShallowReply = useCallback(
    (comment: Comment) => {
      setRepliedToComment!({ id: comment.parentCommentId ?? undefined });

      if (comment.user) setPushMention(comment.user);
    },
    [setRepliedToComment],
  );

  const handleCreateComment = useCallback(
    async (props: CommentSectionCreateCommentProps) => {
      const { parentCommentId, content, gif, mentions, autoReaction } = props;

      // Refused before anything is sent, in a fixed order: not signed in,
      // no username (when the app requires one), no entity yet, too short,
      // a create already in flight.
      if (!user) {
        callbacks?.loginRequiredCallback?.();
        throw sdkError(
          SDK_ERROR_CODES.notSignedIn,
          "[Sublay] createComment: no signed-in user.",
        );
      }

      if (callbacks?.usernameRequiredCallback && !user.username) {
        callbacks?.usernameRequiredCallback();
        throw sdkError(
          SDK_ERROR_CODES.invalidState,
          "[Sublay] createComment: the signed-in user has no username.",
        );
      }

      if (!entity) {
        throw sdkError(
          SDK_ERROR_CODES.notLoaded,
          "[Sublay] createComment: the section's entity isn't loaded yet.",
        );
      }

      if (!gif && (!content || content.length <= 1)) {
        callbacks?.commentTooShortCallback?.();
        throw sdkError(
          SDK_ERROR_CODES.invalidInput,
          "[Sublay] createComment: the comment is too short.",
        );
      }

      if (submittingComment.current) {
        throw sdkError(
          SDK_ERROR_CODES.inProgress,
          "[Sublay] createComment: a comment is already being posted.",
        );
      }

      submittingComment.current = true;
      setSubmittingCommentState(true);
      setCreateError(null);

      // Filter mentions to include only those whose trigger + identifier appears in the content
      const filteredMentions = content
        ? (mentions || []).filter((mention) => {
            if (mention.type === "space") {
              return content.includes(mentionTriggers.space + mention.slug);
            }
            return content.includes(mentionTriggers.user + mention.username);
          })
        : [];

      const TEMP_ID = Math.random().toString(36).substring(2, 7);

      const tempNewComment: Comment = {
        id: TEMP_ID,
        foreignId: null,
        userId: user.id,
        parentCommentId: parentCommentId ?? repliedToComment?.id ?? null,
        referencedCommentId: null,
        entityId: entity.id,
        spaceId: entity.spaceId ?? null,
        content: content ?? null,
        gif: gif ?? null,
        mentions: filteredMentions,
        // The author as a user summary, from the signed-in user's own record.
        user: authUserToSummary(user),
        upvotes: [],
        downvotes: [],
        userReaction: autoReaction ?? null,
        reactionCounts: {
          upvote: autoReaction === "upvote" ? 1 : 0,
          downvote: autoReaction === "downvote" ? 1 : 0,
          like: autoReaction === "like" ? 1 : 0,
          love: autoReaction === "love" ? 1 : 0,
          wow: autoReaction === "wow" ? 1 : 0,
          sad: autoReaction === "sad" ? 1 : 0,
          angry: autoReaction === "angry" ? 1 : 0,
          funny: autoReaction === "funny" ? 1 : 0,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deletedAt: null,
        parentDeletedAt: null,
        userDeletedAt: null,
        repliesCount: 0,
        attachments: [],
        metadata: {},
        moderationStatus: null,
        moderatedAt: null,
        moderatedById: null,
        moderatedByType: null,
        moderationReason: null,
      };

      // The reply target is cleared while the request is in flight, and put
      // back if it fails (below), so sending again is still a reply to the
      // same comment.
      const replyTargetBefore = repliedToComment;
      const replyBannerBefore = showReplyBanner;
      const pushMentionBefore = pushMention;
      setRepliedToComment(null);
      replyTargetRef.current = null;
      setShowReplyBanner(false);
      setPushMention(null);

      const newParentId = tempNewComment.parentCommentId;
      // The entity this create is for. Everything after the request settles
      // checks the section is still on it (C1): a comment posted to A must
      // not appear in, count towards or leave an error on B.
      const sentEntityId = entity.id;
      const stillOnSentEntity = () => currentEntityIdRef.current === sentEntityId;
      const sentEntityHome = entityHome;
      const countsInOwnCopy = !sentEntityHome.context && !sentEntityHome.overlay;
      // D24: a new comment is counted at once (its parent's repliesCount and
      // the entity's commentsCount). The parent or the entity can be
      // re-delivered while the create is in flight, replacing the bumped
      // count with the server's. So on settle: if the count is still the one
      // we set, a success keeps it and a failure takes it back; if it was
      // re-delivered (from before this comment existed), a success adds the
      // comment and a failure leaves it alone.
      let bumpedRepliesCount: number | null = null;
      let bumpedCommentsCount: number | null = null;
      let bumpedOverlayCount: number | null = null;
      const settleCount = (
        current: number,
        bumped: number | null,
        succeeded: boolean,
      ): number => {
        const stillBumped = current === bumped;
        if (succeeded) return stillBumped ? current : current + 1;
        return stillBumped ? Math.max(0, current - 1) : current;
      };
      // The entity's count lives where the entity does (`entityHome`), and
      // is only ever changed on the entity this create was sent for: an
      // `EntityProvider` or own copy holding another entity is left alone.
      const updateEntityCount = (update: (current: number) => number) => {
        const apply = (prevEntity: Entity | null | undefined) => {
          if (!prevEntity || prevEntity.id !== sentEntityId) return prevEntity;
          const current = prevEntity.commentsCount ?? 0;
          const next = update(current);
          if (next === current) return prevEntity;
          return { ...prevEntity, commentsCount: next };
        };
        if (sentEntityHome.context) setContextEntity?.(apply);
        else if (countsInOwnCopy) setEntity(apply);
      };
      // Loaded entity lists count the comment too: +1 when it is sent, -1
      // if the create fails, nothing on success. An `EntityProvider` given a
      // list's copy follows that copy, so a count kept only in the provider
      // would be replaced by the list's (on the next save or reaction, for
      // example). Relative and dispatched right away, keyed on the sent
      // entity, so it holds whatever the section does meanwhile (unmounts,
      // moves to another entity) and never overwrites a newer list copy with
      // an older number. A list refetched mid-create with the new comment
      // already counted, followed by a failure, ends one low; accepted.
      const moveListCount = (delta: number) => {
        dispatch(
          updateEntityInLists({
            entityId: sentEntityId,
            commentsCountDelta: delta,
          }),
        );
      };
      // For an `entity` prop: the caller's count when the create was sent,
      // and the overlay that was showing (restored if the create fails).
      const propCountAtSend = baseEntity?.commentsCount ?? 0;
      const overlayBefore =
        countOverlay && countOverlay.settled && countOverlay.entityId === sentEntityId
          ? countOverlay
          : null;
      const bumpCounts = () => {
        if (newParentId) {
          setStore((prev) =>
            patchComment(prev, newParentId, (parent) => {
              bumpedRepliesCount = (parent.repliesCount ?? 0) + 1;
              return { ...parent, repliesCount: bumpedRepliesCount };
            }),
          );
        }
        if (sentEntityHome.overlay) {
          bumpedOverlayCount = (entity.commentsCount ?? 0) + 1;
          setCountOverlay({
            entityId: sentEntityId,
            count: bumpedOverlayCount,
            settled: false,
          });
        }
        updateEntityCount((current) => {
          bumpedCommentsCount = current + 1;
          return bumpedCommentsCount;
        });
        moveListCount(1);
      };
      const settleCounts = (succeeded: boolean) => {
        // The parent is a comment of the sent entity: only while the section
        // still shows that entity's comments.
        if (newParentId && stillOnSentEntity()) {
          setStore((prev) => {
            const parent = prev.nodes[newParentId]?.comment;
            if (!parent) return prev;
            const current = parent.repliesCount ?? 0;
            const next = settleCount(current, bumpedRepliesCount, succeeded);
            if (next === current) return prev;
            return patchComment(prev, newParentId, (c) => ({ ...c, repliesCount: next }));
          });
        }
        updateEntityCount((current) =>
          settleCount(current, bumpedCommentsCount, succeeded),
        );
        if (!succeeded) moveListCount(-1);
        if (!sentEntityHome.overlay) return;
        const suppliedNow =
          overlaysCountRef.current && baseEntityRef.current?.id === sentEntityId
            ? baseEntityRef.current
            : null;
        if (!suppliedNow || !succeeded) {
          // Failed, or the caller supplies another entity by now: back to
          // what was showing before this create (for this entity).
          setCountOverlay((prev) =>
            prev && prev.entityId === sentEntityId && !prev.settled
              ? suppliedNow
                ? overlayBefore
                : null
              : prev,
          );
          return;
        }
        // Not re-delivered: the bumped count stands. Re-delivered: the
        // caller's count is the server's — one more if it predates this
        // comment (still below the bumped count).
        const suppliedCount = suppliedNow.commentsCount ?? 0;
        const bumped = bumpedOverlayCount ?? suppliedCount + 1;
        const expected =
          suppliedCount === propCountAtSend
            ? bumped
            : suppliedCount >= bumped
              ? suppliedCount
              : suppliedCount + 1;
        setCountOverlay({
          entityId: sentEntityId,
          count: expected,
          settled: true,
          suppliedCount,
        });
      };

      try {
        setStore((prev) => insertComments(prev, [tempNewComment], { newlyAdded: true }));
        bumpCounts();
        const newCommentData = await createComment({
          entityId: entity.id,
          parentCommentId: parentCommentId ?? repliedToComment?.id ?? null,
          content,
          gif,
          mentions: filteredMentions,
          // The section shows the new comment beside fetched ones, so it
          // comes back with the same files when the section reads them.
          ...(includesFilesValue(include) ? { include: "files" as const } : {}),
        });

        settleCounts(true);
        {
          // The section moved to another entity while this was in flight:
          // the comment exists (and is returned), but it isn't one of the
          // comments the section shows now.
          const showIt = stillOnSentEntity();
          if (showIt) setStore((prev) => removeComment(prev, TEMP_ID));

          if (autoReaction) {
            // Add comment with optimistic reaction data while the API call is in flight
            if (showIt) {
              setStore((prev) =>
                insertComments(
                  prev,
                  [
                    {
                      ...newCommentData,
                      userReaction: autoReaction,
                      reactionCounts: {
                        ...newCommentData.reactionCounts,
                        [autoReaction]:
                          (newCommentData.reactionCounts?.[autoReaction] ?? 0) + 1,
                      },
                    },
                  ],
                  { newlyAdded: true },
                ),
              );
            }
            // Fire-and-forget: update the store with server truth when the reaction API resolves
            addReaction({
              targetType: "comment",
              targetId: newCommentData.id,
              reactionType: autoReaction,
            })
              .then((updatedComment) => {
                // The reaction response isn't a full comment (no `user`), so
                // only the reaction fields are taken from it.
                const reacted = updatedComment as Partial<Comment> | undefined;
                if (!reacted || !stillOnSentEntity()) return;
                setStore((prev) =>
                  patchComment(prev, newCommentData.id, (current) => ({
                    ...current,
                    userReaction:
                      reacted.userReaction !== undefined
                        ? reacted.userReaction
                        : current.userReaction,
                    reactionCounts: reacted.reactionCounts ?? current.reactionCounts,
                  })),
                );
              })
              .catch(() => {});
          } else if (showIt) {
            setStore((prev) =>
              insertComments(prev, [newCommentData], { newlyAdded: true }),
            );
          }
        }
        return newCommentData;
      } catch (err: unknown) {
        // Whether the section is still on the entity this was sent for. If
        // it moved on, the failure belongs to comments it no longer shows:
        // nothing is written into the entity it is on now (no `createError`,
        // no reply target, no placeholder); the callback below still fires.
        const stillHere = stillOnSentEntity();
        if (stillHere) setStore((prev) => removeComment(prev, TEMP_ID));
        settleCounts(false);

        const failed = toSublayError(err);
        // A write refused because the user is suspended arrives as a
        // `SuspendedError` (the response interceptor converts the 403): its
        // details are on the error itself.
        const failure: CommentCreateError = isSuspendedError(err)
          ? {
              code: SUSPENDED_ERROR_CODE,
              message: err.message,
              status: 403,
              parentCommentId: newParentId,
            }
          : {
              code: failed.code,
              message: typeof failed.body?.error === "string" ? failed.body.error : undefined,
              status: failed.status,
              parentCommentId: newParentId,
            };
        // The server refuses a direct reply to a deleted or removed comment.
        // The section's copy of that comment was loaded before it was deleted
        // or removed, so it becomes the placeholder the server would return
        // now.
        if (!stillHere) {
          // Nothing of this entity is on screen any more.
        } else if (newParentId && failure.code === "comment/parent-deleted") {
          setStore((prev) =>
            prev.nodes[newParentId]?.comment.userDeletedAt
              ? prev
              : markCommentDeleted(prev, newParentId),
          );
        } else if (newParentId && failure.code === "comment/parent-removed") {
          setStore((prev) => markCommentRemoved(prev, newParentId, user.id));
        }
        if (stillHere) setCreateError(failure);

        // Put the reply target (and its banner) back, unless another one was
        // picked in the meantime. `pushMention` stays cleared: the mention is
        // already in the text the form still holds, and pushing it again
        // would write it a second time.
        // The banner named the pushed mention when there was one, else the
        // target's author; the restored target carries that same user, and
        // the banner only comes back when there is someone to name.
        if (stillHere && replyTargetBefore && replyTargetRef.current === null) {
          const bannerUser = pushMentionBefore ?? replyTargetBefore.user ?? null;
          setRepliedToComment(
            bannerUser ? { ...replyTargetBefore, user: bannerUser } : replyTargetBefore,
          );
          setShowReplyBanner(replyBannerBefore && !!bannerUser);
        }
        try {
          callbacks?.commentCreateFailedCallback?.(failure);
        } catch (callbackErr) {
          handleError(callbackErr, "commentCreateFailedCallback threw: ");
        }
        throw failed;
      } finally {
        submittingComment.current = false;
        setSubmittingCommentState(false);
      }
    },
    [
      user,
      setStore,
      setContextEntity,
      dispatch,
      entity,
      baseEntity,
      entityHome.context,
      entityHome.overlay,
      countOverlay,
      createComment,
      addReaction,
      repliedToComment,
      showReplyBanner,
      pushMention,
      callbacks,
    ],
  );

  // Deletes still waiting on the server, by comment id: the stamp the delete
  // wrote and the fields it blanked (with any edit that landed meanwhile),
  // so a failed delete can put the comment back. A delete that goes through
  // drops the entry, so an older delete of the same comment that fails later
  // finds none and leaves the placeholder. Written and read inside store
  // updaters (only ever with the same values), so they follow the store's
  // own order.
  const pendingDeletesRef = useRef(new Map<string, PendingDelete>());

  const handleDeleteComment = useCallback(
    async ({ commentId }: CommentSectionDeleteCommentProps): Promise<void> => {
      if (!isUUID(commentId)) {
        throw sdkError(
          SDK_ERROR_CODES.invalidInput,
          "[Sublay] deleteComment: commentId must be a UUID.",
        );
      }
      const sentEntityId = currentEntityIdRef.current;
      const stillOnSentEntity = () => currentEntityIdRef.current === sentEntityId;
      const pending = pendingDeletesRef.current;
      // The stamp this call writes, so a failure can tell whether the
      // placeholder is still the one it made.
      const deletedAt = new Date().toISOString();
      // Keeps the placeholder: a page (or a reset) may have re-delivered the
      // comment as the server still had it while the delete was in flight.
      // The comment is gone on the server, so no pending delete of it may
      // bring it back.
      const settleDeleted = () => {
        setStore((prev) => {
          pending.delete(commentId);
          return prev;
        });
        if (!stillOnSentEntity()) return;
        setStore((prev) => {
          const current = prev.nodes[commentId]?.comment;
          if (!current || current.userDeletedAt) return prev;
          return markCommentDeleted(prev, commentId);
        });
      };
      // Reddit-style: the comment stays as a placeholder (its replies stay
      // intact). Counts don't change: the placeholder is still counted (D24).
      // One that is a placeholder already keeps its stamp, and this call
      // records nothing to put back.
      setStore((prev) => {
        const current = prev.nodes[commentId]?.comment;
        if (!current || current.userDeletedAt) return prev;
        pending.set(commentId, { deletedAt, fields: pickDeletedCommentFields(current) });
        return markCommentDeleted(prev, commentId, deletedAt);
      });
      try {
        await deleteComment({ commentId });
      } catch (err) {
        const failed = toSublayError(err);
        // Already gone on the server: the delete is done.
        if (
          failed.code === "comment/already-deleted" ||
          failed.code === "comment/not-found"
        ) {
          settleDeleted();
          return;
        }
        const isOwn = (entry: PendingDelete | undefined): entry is PendingDelete =>
          entry?.deletedAt === deletedAt;
        if (stillOnSentEntity()) {
          setStore((prev) => {
            const entry = pending.get(commentId);
            return isOwn(entry)
              ? restoreDeletedComment(prev, commentId, entry.fields, deletedAt)
              : prev;
          });
        }
        setStore((prev) => {
          if (isOwn(pending.get(commentId))) pending.delete(commentId);
          return prev;
        });
        throw failed;
      }
      settleDeleted();
    },
    [deleteComment, setStore],
  );

  // The section's comments as last rendered, for the comment `updateComment`
  // returns (read when the call starts, never after the request).
  const sectionStoreRef = useRef(store);
  sectionStoreRef.current = store;

  const handleUpdateComment = useCallback(
    async ({ commentId, content }: CommentSectionUpdateCommentProps): Promise<Comment> => {
      if (!isUUID(commentId)) {
        throw sdkError(
          SDK_ERROR_CODES.invalidInput,
          "[Sublay] updateComment: commentId must be a UUID.",
        );
      }
      if (content === undefined) {
        throw sdkError(
          SDK_ERROR_CODES.invalidInput,
          "[Sublay] updateComment: content is required (null clears the text).",
        );
      }
      const sentEntityId = currentEntityIdRef.current;
      const storedAtStart = sectionStoreRef.current.nodes[commentId]?.comment;

      let updatedComment: Comment;
      try {
        updatedComment = await updateComment({ commentId, content });
      } catch (err) {
        throw toSublayError(err);
      }

      // The update response is the bare comment row (no `user`, no
      // reactions), so only the edited fields are taken from it.
      const editedFields = (current: Comment) => ({
        // A cleared text comes back as `null` and shows as cleared.
        content: "content" in updatedComment ? updatedComment.content : content,
        metadata:
          updatedComment.metadata !== undefined ? updatedComment.metadata : current.metadata,
        updatedAt: updatedComment.updatedAt ?? current.updatedAt,
      });
      const result: Comment = storedAtStart
        ? { ...storedAtStart, ...editedFields(storedAtStart) }
        : updatedComment;

      // The section moved to another entity while this was in flight: the
      // edit happened, but it isn't one of the comments the section shows.
      if (currentEntityIdRef.current !== sentEntityId) return result;

      // A comment deleted or removed while the edit was out stays the
      // placeholder: the edit isn't written onto it. A delete still waiting
      // on the server keeps the edit instead, so the comment comes back
      // edited if that delete fails.
      setStore((prev) => {
        const current = prev.nodes[commentId]?.comment;
        if (!current) return prev;
        if (current.userDeletedAt || current.moderationStatus === "removed") {
          const entry = pendingDeletesRef.current.get(commentId);
          if (entry && current.userDeletedAt === entry.deletedAt) {
            entry.fields = {
              ...entry.fields,
              ...editedFields({ ...current, ...entry.fields } as Comment),
            };
          }
          return prev;
        }
        return patchComment(prev, commentId, (c) => ({ ...c, ...editedFields(c) }));
      });
      return result;
    },
    [updateComment, setStore],
  );

  useEffect(() => {
    const epoch = highlightEpoch;
    const handleFetchSingleComment = async () => {
      if (fetchingCommentIdRef.current === highlightedCommentId) {
        return; // Skip if already fetching for this comment ID
      }

      fetchingCommentIdRef.current = highlightedCommentId!;

      try {
        const targetComment = await fetchComment({
          commentId: highlightedCommentId!,
          include: highlightIncludeKey.split(",") as CommentInclude[],
        });

        // The highlight (or the entity) changed while this was in flight.
        if (highlightTrackRef.current.epoch !== epoch) return;

        if (!targetComment) {
          console.error("Highlighted comment not found");
          return;
        }

        // A comment on another entity isn't this section's to highlight.
        const sectionEntityId = sectionEntityIdRef.current;
        if (
          sectionEntityId &&
          targetComment.entityId &&
          targetComment.entityId !== sectionEntityId
        ) {
          return;
        }

        const parentComment = targetComment.parentComment ?? null;

        setHighlightSnapshot({ epoch, comment: targetComment, parentComment });

        // Parent first, then the target. Kept across sort resets, carrying
        // the latest stored copies (an edit or delete survives the reset).
        const seed: CommentStoreSeed = (empty, previous) =>
          insertHighlightedComment(
            empty,
            previous.nodes[targetComment.id]?.comment ?? targetComment,
            parentComment
              ? (previous.nodes[parentComment.id]?.comment ?? parentComment)
              : null,
          );
        seedRef.current = seed;
        setStore((prev) =>
          insertHighlightedComment(prev, targetComment, parentComment),
        );
      } catch (err) {
        // A missing highlight (deleted, nonexistent, hidden) isn't a section
        // failure: the section loads normally and `error` is untouched.
        handleError(err, "Fetching single comment failed");
      } finally {
        // Only the current highlight's fetch settles the loading state.
        if (highlightTrackRef.current.epoch === epoch) {
          setHighlightSettledEpoch(epoch);
        }
      }
    };

    if (highlightedCommentId) {
      handleFetchSingleComment();
    }
  }, [highlightedCommentId, highlightEpoch, highlightIncludeKey, fetchComment, setStore, seedRef]);

  // The latest id props, for the lookup (stable callback, also the retry).
  const entityLookupRef = useRef({ entityId, foreignId, shortId, createIfNotFound });
  entityLookupRef.current = { entityId, foreignId, shortId, createIfNotFound };

  const requestEntity = useCallback(
    async (key: string) => {
      const lookup = entityLookupRef.current;
      requestedEntityKeyRef.current = key;
      failedEntityKeyRef.current = null;
      setEntityFetchFailure(null);
      try {
        let fetchedEntity: Entity | null = null;
        if (lookup.entityId) {
          fetchedEntity = await fetchEntity({ entityId: lookup.entityId });
        } else if (lookup.foreignId) {
          fetchedEntity = lookup.createIfNotFound
            ? (await fetchOrCreateEntityByForeignId({ foreignId: lookup.foreignId })).entity
            : await fetchEntityByForeignId({ foreignId: lookup.foreignId });
        } else if (lookup.shortId) {
          fetchedEntity = await fetchEntityByShortId({ shortId: lookup.shortId });
        }

        // The section wants another entity by now.
        if (wantedEntityKeyRef.current !== key) return;

        // A supplied entity that arrived while this was in flight is the
        // one the section follows; this (older) copy doesn't replace it.
        if (followedEntityRef.current) return;

        // No entity, or not the one asked for: a failed lookup, not a
        // section left loading.
        if (!fetchedEntity || !entityMatchesIds(fetchedEntity, lookup)) {
          throw new SublayError("Entity not found");
        }

        setEntity(fetchedEntity);
      } catch (err) {
        if (wantedEntityKeyRef.current !== key) return;
        failedEntityKeyRef.current = key;
        setEntityFetchFailure({
          key,
          error: toSublayError(err),
        });
        handleError(err, "Fetching entity failed");
      } finally {
        // Finished (or dropped): the same entity can be asked for again.
        if (requestedEntityKeyRef.current === key) {
          requestedEntityKeyRef.current = null;
        }
      }
    },
    [fetchEntity, fetchEntityByForeignId, fetchOrCreateEntityByForeignId, fetchEntityByShortId],
  );

  const hasEntity = !!entity;
  useEffect(() => {
    // Before any early return, so that going back to an entity the section
    // already has still makes a slower lookup for another one stale.
    wantedEntityKeyRef.current = wantedEntityKey;
    // A failure is remembered only while the section stays on that entity.
    if (failedEntityKeyRef.current !== wantedEntityKey) {
      if (failedEntityKeyRef.current !== null) {
        failedEntityKeyRef.current = null;
        setEntityFetchFailure(null);
      }
    }

    if (!wantedEntityKey) return;
    // The section has the entity the id props name.
    if (hasEntity) return;
    if (requestedEntityKeyRef.current === wantedEntityKey) return;
    // A failed lookup is retried by `loadMore()`, not on its own.
    if (failedEntityKeyRef.current === wantedEntityKey) return;

    requestEntity(wantedEntityKey);
  }, [wantedEntityKey, hasEntity, requestEntity]);

  // The entity carries the signed-in user's own reaction (`userReaction`), so
  // an entity the section fetched itself is fetched again when the user signs
  // in, signs out or switches accounts. A supplied entity is its supplier's to
  // refresh (`EntityProvider` does).
  const userId = useSublaySelector(selectAuthUser)?.id ?? null;
  const entityUserIdRef = useRef(userId);
  useEffect(() => {
    if (entityUserIdRef.current === userId) return;
    entityUserIdRef.current = userId;
    const key = wantedEntityKeyRef.current;
    if (!key || !hasEntity || followedEntityRef.current) return;
    if (requestedEntityKeyRef.current === key) return;
    requestEntity(key);
  }, [userId, hasEntity, requestEntity]);

  // What the section reports while it has no entity to list: a failed
  // lookup is an error with nothing loading (so "Try again" shows); a
  // pending one is the list's own not-loaded-yet state (`loading: true`).
  const entityError =
    !entity && wantedEntityKey !== null && entityFetchFailure?.key === wantedEntityKey
      ? entityFetchFailure.error
      : null;

  const sectionLoadMore = useCallback(async () => {
    const wantedKey = wantedEntityKeyRef.current;
    if (wantedKey !== null && currentEntityIdRef.current === null) {
      // No entity yet: retry a failed lookup (the list follows on its own
      // once the entity is known); a pending one is already on its way.
      if (
        failedEntityKeyRef.current === wantedKey &&
        requestedEntityKeyRef.current !== wantedKey
      ) {
        await requestEntity(wantedKey);
      }
      return;
    }
    await loadMore();
  }, [loadMore, requestEntity]);

  const sectionRefetch = useCallback(async () => {
    const wantedKey = wantedEntityKeyRef.current;
    if (wantedKey !== null && currentEntityIdRef.current === null) {
      // No entity yet: same as loadMore — retry a failed lookup.
      if (
        failedEntityKeyRef.current === wantedKey &&
        requestedEntityKeyRef.current !== wantedKey
      ) {
        await requestEntity(wantedKey);
      }
      return;
    }
    await refetch();
  }, [refetch, requestEntity]);

  const values: UseCommentSectionDataValues = {
    entity,
    callbacks,

    comments,
    newComments,
    highlightedComment,
    highlightedCommentLoading,

    // With no entity because the provider has none, nothing is loading
    // and there is nothing more to load.
    loading: entityError || contextSaysNothing ? false : loading,
    error: entityError ?? error,
    hasMore: contextSaysNothing ? false : hasMore,
    submittingComment: submittingCommentState,
    createError,

    loadMore: sectionLoadMore,
    refetch: sectionRefetch,
    sortBy,
    setSortBy,
    sortDir,
    setSortDir,
    sortByReaction,
    setSortByReaction,
    getComment,
    pushMention,
    selectedComment,
    setSelectedComment,
    repliedToComment,
    setRepliedToComment,
    showReplyBanner,
    setShowReplyBanner,

    handleShallowReply,
    handleDeepReply,

    createComment: handleCreateComment,
    updateComment: handleUpdateComment,
    deleteComment: handleDeleteComment,
  };

  return { values, internals };
}

function useCommentSectionData(
  props: UseCommentSectionDataProps,
): UseCommentSectionDataValues {
  return useCommentSectionDataInternal(props).values;
}

export default useCommentSectionData;
