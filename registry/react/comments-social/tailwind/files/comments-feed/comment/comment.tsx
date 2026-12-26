import React, { useState } from "react";
import {
  Comment as CommentType,
  UserMention,
  useReactionToggle,
  getUserName,
  useUser,
  useCommentSection,
} from "@sublay/react-js";

import UserAvatar from "~shared/react/user-avatar";
import FromNow from "~shared/react/from-now";
import { resetButton, resetDiv, resetP } from "~shared/react/reset-styles";
import EllipsisIcon from "~shared/react/ellipsis-icon";
import { parseContentWithMentions } from "~shared/react/parse-content-with-mentions";

import { cn } from "~shared/react/cn";
import Replies from "./replies";
import HeartButton from "./heart-button";
import useUIState from "../../../hooks/use-ui-state";
import strings from "../../../utils/strings";

const Comment = React.memo(
  ({
    comment,
    extraLeftPadding = 0,
    parentClosed = false,
  }: {
    comment: CommentType;
    extraLeftPadding?: number;
    // True on a reply whose top-level comment is deleted or removed. Reply on
    // a reply goes to that top-level comment, which the server refuses.
    parentClosed?: boolean;
  }) => {
    const { user } = useUser();
    const {
      openCommentMenuModal,
      openCommentMenuModalOwner
    } = useUIState();
    const {
      handleShallowReply,
      handleDeepReply,
      callbacks,
      highlightedComment,
    } = useCommentSection();

    const [hovered, setHovered] = useState(false); // State to track hover

    const { currentReaction, reactionCounts, toggleReaction } = useReactionToggle({
      targetType: "comment",
      targetId: comment.id,
      initialReaction: comment.userReaction,
      initialReactionCounts: comment.reactionCounts,
    });

    const handleUpvoteComment = () => {
      if (!user) {
        callbacks?.loginRequiredCallback?.();
        return;
      }

      if (!user.username && callbacks?.usernameRequiredCallback) {
        callbacks.usernameRequiredCallback();
        return;
      }

      // A failed toggle puts the reaction back on its own.

      toggleReaction({ reactionType: "like" }).catch(() => {});
    };

    const handleRemoveCommentUpvote = () => {
      if (!user) {
        callbacks?.loginRequiredCallback?.();
        return;
      }

      // A failed toggle puts the reaction back on its own.

      toggleReaction({ reactionType: "like" }).catch(() => {});
    };

    const userUpvotedComment = currentReaction === "like";

    // The API sends aspectRatio as a string (e.g. "1.5"), so coerce before doing
    // math with it. Falls back to 1 (square) if it's missing or unparsable.
    const gifAspectRatio = Number(comment.gif?.aspectRatio) || 1;

    const [showBlockedComment, setShowBlockedComment] = useState(false);

    // isUnavailable wins over every other marker (the author blocked the
    // viewer): a neutral row with no reply/react — only removing the viewer's
    // own reaction stays possible. A comment by someone the viewer blocked
    // starts collapsed, and can be shown (then replied to / reacted to).
    const isUnavailable = !!comment.isUnavailable;
    const isBlockedCollapsed =
      !isUnavailable && !!comment.isAuthorBlocked && !showBlockedComment;
    const isPlaceholderRow = isUnavailable || isBlockedCollapsed;
    // Reddit-style tombstone, after isUnavailable: a user-deleted comment, or a
    // moderator-removed one served as a placeholder (its author gets it in
    // full, with content, and sees it normally). Replies stay visible.
    const tombstone = isUnavailable
      ? null
      : comment.userDeletedAt
        ? strings.deleted
        : comment.moderationStatus === "removed" && !comment.userId
          ? strings.removed
          : null;

    // The viewer's own moderator-removed comment comes back in full (only its
    // author sees it, with a note saying so). The server refuses reactions on
    // it and direct replies to it, so there's no reaction control or Reply;
    // delete stays.
    const isOwnRemoved =
      !tombstone && comment.moderationStatus === "removed" && !!comment.userId;
    const ownRemovedLabel = strings.removedByModerator(comment.moderationReason);
    const canReply = !isOwnRemoved && !parentClosed;

    return (
      <div
        className={cn(
          "w-full py-2",
          highlightedComment?.comment.id === comment.id &&
          "bg-blue-100 dark:bg-[#333333]"
        )}
      >
        {isPlaceholderRow ? (
          <div
            className="pe-4 flex flex-row items-center gap-3"
            style={{ paddingInlineStart: 16 + extraLeftPadding }}
          >
            <div className="w-8 h-8 rounded-full shrink-0 bg-gray-200 dark:bg-neutral-700" />
            <span className="text-[13px] italic text-gray-500 dark:text-neutral-400">
              {isUnavailable
                ? strings.unavailable
                : strings.blockedAuthor}
            </span>
            {isUnavailable ? (
              currentReaction && (
                <button
                  onClick={() => toggleReaction({ reactionType: currentReaction }).catch(() => {})}
                  style={resetButton}
                  className="text-xs font-semibold text-gray-500 dark:text-neutral-400"
                >
                  {strings.removeYourReaction}
                </button>
              )
            ) : (
              <button
                onClick={() => setShowBlockedComment(true)}
                style={resetButton}
                className="text-xs font-semibold text-gray-900 dark:text-neutral-50"
              >
                {strings.showAnyway}
              </button>
            )}
          </div>
        ) : (
        <div
          className="pe-4"
          style={{
            paddingInlineStart: 16 + extraLeftPadding,
          }}
          onMouseEnter={() => setHovered(true)} // Set hovered true
          onMouseLeave={() => setHovered(false)} // Set hovered false
        >
          <div
            className="flex flex-row items-start gap-3"
          >
            {tombstone ? (
              <div className="w-8 h-8 rounded-full shrink-0 bg-gray-200 dark:bg-neutral-700" />
            ) : (
            <div
              onClick={() => {
                if (comment.user?.id === user?.id) {
                  callbacks?.currentUserClickCallback?.();
                } else {
                  callbacks?.otherUserClickCallback?.(
                    comment.user?.id ?? "",
                    comment.user?.foreignId
                  );
                }
              }}
            >
              {/* 🎨 CUSTOMIZATION: Avatar size (Default: 32px) */}
              <UserAvatar
                user={comment.user ?? {}}
                borderRadius={32}
                size={32}
              />
            </div>
            )}
            <div
              className="flex-1 flex flex-col gap-2"
            >
              <div
                className="flex flex-row items-baseline gap-1 mt-0.5"
              >
                {tombstone ? (
                  <span className="font-bold text-[13px] text-gray-500 dark:text-neutral-400">
                    {tombstone}
                  </span>
                ) : (
                <div
                  onClick={() => {
                    if (comment.user?.id === user?.id) {
                      callbacks?.currentUserClickCallback?.();
                    } else {
                      callbacks?.otherUserClickCallback?.(
                        comment.user?.id ?? "",
                        comment.user?.foreignId
                      );
                    }
                  }}
                  style={resetP}
                  className="font-bold text-[13px] text-gray-900 dark:text-neutral-50"
                >
                  {getUserName(comment.user ?? {}, "username")}
                </div>
                )}
                {/* 🎨 CUSTOMIZATION: Timestamp typography */}
                <span className="text-xs text-gray-500 dark:text-neutral-400">
                  <FromNow
                    time={comment.createdAt}
                    fontSize={12}
                    color="inherit"
                    strings={strings.timeAgo}
                  />
                </span>
              </div>

              {tombstone && (
                <p
                  style={resetP}
                  className="text-sm italic text-gray-500 dark:text-neutral-400"
                >
                  {tombstone}
                </p>
              )}
              {!tombstone && comment.content && (
                <p
                  // A comment reads in the direction of its own text, whatever the
                  // direction of the page
                  dir="auto"
                  style={resetP}
                  className="text-sm text-gray-900 dark:text-neutral-200"
                >
                  {parseContentWithMentions(
                    comment.content,
                    comment.mentions
                      ?.filter((m): m is UserMention => 'username' in m)
                      .map((m) => ({ id: m.id, foreignId: m.foreignId ?? undefined, username: m.username })),
                    user?.id,
                    callbacks?.currentUserClickCallback,
                    callbacks?.otherUserClickCallback
                  )}
                </p>
              )}
              {!tombstone && comment.gif && (
                <img
                  src={comment.gif.gifUrl}
                  alt={comment.gif.altText}
                  className="rounded overflow-hidden object-cover"
                  style={{
                    width: gifAspectRatio > 1 ? 200 : 200 * gifAspectRatio,
                    height: gifAspectRatio < 1 ? 200 : 200 / gifAspectRatio,
                  }}
                />
              )}

              {isOwnRemoved && (
                <p
                  style={resetP}
                  className="text-xs text-gray-500 dark:text-neutral-400"
                >
                  {ownRemovedLabel}
                </p>
              )}

              {!tombstone && (
              <div
                style={resetDiv}
                className="flex flex-row items-center gap-2"
              >
                {canReply && (
                <button
                  onClick={() =>
                    comment.parentCommentId
                      ? handleShallowReply!(comment)
                      : handleDeepReply!(comment)
                  }
                  style={resetButton}
                  className="text-xs font-semibold text-gray-500 dark:text-neutral-400"
                >
                  {strings.reply}
                </button>
                )}
                {/* No menu on a comment with no author: it would only offer Report, which such a comment doesn't take. */}
                {hovered && !!comment.userId && ( // Conditionally render the EllipsisIcon button
                  <button
                    onClick={() =>
                      user && user.id === comment.userId
                        ? openCommentMenuModalOwner?.(comment)
                        : openCommentMenuModal?.(comment)
                    }
                    className="cursor-pointer"
                  >
                    <EllipsisIcon />
                  </button>
                )}
              </div>
              )}
            </div>
            {!tombstone && !isOwnRemoved && (
            <div
              className="flex flex-col items-center"
            >
              {/* 🎨 CUSTOMIZATION: Heart icon styling */}
              <HeartButton
                userUpvoted={userUpvotedComment}
                handleUpvote={handleUpvoteComment}
                handleRemoveUpvote={handleRemoveCommentUpvote}
                iconSize={14}
                emptyColor="rgb(156 163 175)" // gray-400
                fullColor="rgb(220 38 38)" // red-600 (light mode fallback)
                padding={4}
                paddingBottom={4}
              />
              <div
                className="text-xs text-gray-500 dark:text-neutral-400 font-normal"
              >
                {reactionCounts.like || 0}
              </div>
            </div>
            )}
          </div>
        </div>
        )}
        {!comment.parentCommentId && <Replies commentId={comment.id} />}
      </div>
    );
  }
);

export default Comment;
