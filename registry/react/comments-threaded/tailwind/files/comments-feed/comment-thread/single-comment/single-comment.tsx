import { useContext, useState } from "react";
import {
  Comment as CommentType,
  type CommentCreateError,
  type Mention,
  UserMention,
  getUserName,
  useCommentSection,
  useReactionToggle,
  useUser,
} from "@sublay/react-js";
import { parseContentWithMentions } from "~shared/react/parse-content-with-mentions";
import UserAvatar from "~shared/react/user-avatar";
import FromNow from "~shared/react/from-now";
import VoteButtons from "./vote-buttons";
import ActionMenu from "../action-menu";
import NewReplyForm from "../new-reply-form";
import IndentationThreadingLines, {
  AVATAR_GAP,
  AVATAR_OFFSET_TOP,
  AVATAR_SIZE,
  INDENT,
  MAX_INDENT_DEPTH,
  ROW_PADDING_Y,
  SECTION_PADDING_X,
  ThreadStem,
  ThreadCollapseButton,
  ThreadLineContext,
  circleInlineStart,
} from "./indentation-threading-lines";
import ReplyButtonAndInfo from "./reply-button-and-info";
import { getCommentCreateErrorMessage } from "../../../../utils/comment-create-error";
import { cn } from "~shared/react/cn";
import strings from "../../../../utils/strings";

interface SingleCommentProps {
  comment: CommentType;
  depth: number;
  hasReplies: boolean;
  isCollapsed: boolean;
  replyCount: number;
  /** Replies (or the row that loads them) are listed under this comment. */
  showReplies: boolean;
  onToggleCollapse: () => void;
}

// 🎨 CUSTOMIZATION: Where the threading line meets the reply form, measured
// from the top of the form's row (Default: 32px, level with its first line)
const REPLY_FORM_JOIN_Y = 32;

// The viewer's own reaction on a comment they can't otherwise interact with
// (its author blocked them): undoing it is still allowed.
function RemoveOwnReactionButton({ comment }: { comment: CommentType }) {
  const { currentReaction, toggleReaction } = useReactionToggle({
    targetType: "comment",
    targetId: comment.id,
    initialReaction: comment.userReaction,
    initialReactionCounts: comment.reactionCounts,
  });

  if (!currentReaction) return null;

  return (
    <button
      onClick={(event) => {
        // Inside a collapsed row: don't also expand it
        event.stopPropagation();
        // A failed toggle puts the reaction back on its own.
        toggleReaction({ reactionType: currentReaction }).catch(() => {});
      }}
      className="text-[13px] not-italic font-medium text-gray-500 dark:text-neutral-400 px-2 py-1 -ms-2 rounded bg-transparent border-none cursor-pointer hover:text-blue-600 dark:hover:text-blue-300"
    >
      {strings.removeYourVote}
    </button>
  );
}

function SingleComment({
  comment,
  depth,
  hasReplies,
  isCollapsed,
  replyCount,
  showReplies,
  onToggleCollapse,
}: SingleCommentProps) {
  const { user } = useUser();
  const { callbacks, highlightedComment, createError } = useCommentSection();
  const [showReplyForm, setShowReplyForm] = useState(false);
  const [replyContent, setReplyContent] = useState("");
  const [replyMentions, setReplyMentions] = useState<Mention[]>([]);
  // A reply to this comment that wasn't posted: the message shows under the
  // reply form, until the text is edited or something is sent again (the
  // section clears `createError` then). If the reply was refused because this
  // comment was deleted or removed in the meantime, the row has already turned
  // into its placeholder (no reply form), so the message shows on the row.
  const [dismissedReplyError, setDismissedReplyError] =
    useState<CommentCreateError | null>(null);
  const replyErrorMessage =
    createError &&
    createError.parentCommentId === comment.id &&
    createError !== dismissedReplyError
      ? getCommentCreateErrorMessage(createError)
      : null;
  const [showBlockedComment, setShowBlockedComment] = useState(false);

  // isUnavailable wins over every other marker (the author blocked the
  // viewer): a neutral row, no reply/react. A comment by someone the viewer
  // blocked starts collapsed, and can be shown (then replied to / reacted to).
  const isUnavailable = !!comment.isUnavailable;
  const isBlockedCollapsed =
    !isUnavailable && !!comment.isAuthorBlocked && !showBlockedComment;
  const isPlaceholderRow = isUnavailable || isBlockedCollapsed;
  // Reddit-style tombstone, after isUnavailable: a user-deleted comment, or a
  // moderator-removed one served as a placeholder (its author gets it in full,
  // with content, and sees it normally). Replies underneath stay visible.
  const tombstone = isUnavailable
    ? null
    : comment.userDeletedAt
      ? strings.deleted
      : comment.moderationStatus === "removed" && !comment.userId
        ? strings.removed
        : null;

  // The viewer's own moderator-removed comment comes back in full (only its
  // author sees it, with a note saying so). The server refuses votes on it and
  // direct replies to it, so there are no vote buttons or Reply; delete stays.
  const isOwnRemoved =
    !tombstone && comment.moderationStatus === "removed" && !!comment.userId;
  const ownRemovedLabel = strings.removedByModerator(comment.moderationReason);

  // How far this row sits in from the start edge of its thread. The highlight
  // reaches back across it, so a highlighted reply is coloured edge to edge.
  const indentationPx = Math.min(depth, MAX_INDENT_DEPTH) * INDENT;
  // ...and on across the section's own side padding, to its edges.
  const highlightReachStart = indentationPx + SECTION_PADDING_X;

  // The reply form is a row of its own under the comment, first on the line
  // its replies hang from.
  const showForm =
    showReplyForm &&
    !isPlaceholderRow &&
    !isCollapsed &&
    !tombstone &&
    !isOwnRemoved;

  const isHighlighted = highlightedComment?.comment.id === comment.id;
  // This comment's line (see ThreadLineContext)
  const line = useContext(ThreadLineContext);
  // The collapse circle's background: the row's, so the line seems to pass
  // behind it
  const circleBackgroundClass = isHighlighted
    ? "bg-gray-100 dark:bg-[#333333]"
    : "bg-white dark:bg-neutral-800";
  // 🎨 CUSTOMIZATION: Highlighted comment background: a neutral step away
  // from the section background
  const highlightClass = isHighlighted && "bg-gray-100 dark:bg-[#333333]";
  // 🎨 CUSTOMIZATION: Highlight color on the indentation beside it
  const highlightGutterClass = isHighlighted && "bg-blue-100 dark:bg-blue-950";

  // The API sends aspectRatio as a string (e.g. "1.5"), so coerce before doing
  // math with it. Falls back to 1 (square) if it's missing or unparsable.
  const gifAspectRatio = Number(comment.gif?.aspectRatio) || 1;

  return (
    <>
    <div
      className={cn(highlightGutterClass)}
      style={{
        marginInlineStart: `-${highlightReachStart}px`,
        marginInlineEnd: `-${SECTION_PADDING_X}px`,
        paddingInlineStart: `${highlightReachStart}px`,
      }}
    >
      <div
        className={cn("relative transition-colors duration-150", highlightClass)}
        // The end padding is the section's own, carried here so the
        // comment's highlight (not the strip's color) fills it
        style={{
          paddingBlock: `${ROW_PADDING_Y}px`,
          paddingInlineEnd: `${SECTION_PADDING_X}px`,
        }}
      >
        {/* Line from this comment's avatar down to the rows listed under it */}
        {(showReplies || showForm) && <ThreadStem line={line} />}

        {/* Rows without actions (deleted, removed, blocked): the ⊖ sits on
            the line just below the avatar instead */}
        {showReplies && line && (tombstone || isPlaceholderRow) && (
          <ThreadCollapseButton
            line={line}
            collapsed={false}
            className={circleBackgroundClass}
            style={{
              insetInlineStart: circleInlineStart(0),
              top: `${ROW_PADDING_Y + AVATAR_SIZE + 4}px`,
            }}
          />
        )}

        <div
          // Collapsed: one row, the ⊕ level with the name and text
          className={cn("flex", isCollapsed && "items-center cursor-pointer")}
          // A collapsed comment is one row: clicking it expands it
          onClick={isCollapsed ? onToggleCollapse : undefined}
        >
          {/* Avatar positioned for threading line connection with top margin */}
          <div
            className="shrink-0 relative"
            style={{
              marginInlineEnd: `${AVATAR_GAP}px`,
              marginTop: isCollapsed ? 0 : `${AVATAR_OFFSET_TOP}px`,
            }}
          >
            {isCollapsed && line ? (
              // Collapsed: ⊕ in place of the avatar, centered on the line
              <div
                className="relative"
                style={{ width: `${AVATAR_SIZE}px`, height: `${AVATAR_SIZE}px` }}
              >
                <ThreadCollapseButton
                  line={line}
                  collapsed
                  className={circleBackgroundClass}
                  style={{
                    insetInlineStart: circleInlineStart(0),
                    top: "50%",
                    transform: "translateY(-50%)",
                  }}
                />
              </div>
            ) : isPlaceholderRow || tombstone ? (
              <div
                className="relative z-10 rounded-full bg-gray-200 dark:bg-neutral-700"
                style={{ width: `${AVATAR_SIZE}px`, height: `${AVATAR_SIZE}px` }}
              />
            ) : (
              <div
                className="relative z-10 cursor-pointer"
                onClick={(event) => {
                  event.stopPropagation();
                  if (user?.id === comment.user?.id) {
                    callbacks?.currentUserClickCallback?.();
                  } else {
                    callbacks?.otherUserClickCallback?.(comment.user?.id ?? "", comment.user?.foreignId);
                  }
                }}
              >
                <UserAvatar
                  user={comment.user ?? {}}
                  borderRadius={AVATAR_SIZE}
                  size={AVATAR_SIZE}
                />
              </div>
            )}
          </div>

          {/* Comment content area */}
          {isPlaceholderRow ? (
            <div className="flex-1 min-w-0 flex items-center gap-2 min-h-7 text-[13px] italic text-gray-500 dark:text-neutral-400">
              {isUnavailable ? (
                <>
                  <span>{strings.unavailable}</span>
                  <RemoveOwnReactionButton comment={comment} />
                </>
              ) : (
                <>
                  <span>{strings.blockedAuthor}</span>
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      setShowBlockedComment(true);
                    }}
                    className="text-[13px] not-italic font-medium text-blue-600 dark:text-blue-400 bg-transparent border-none p-0 cursor-pointer hover:underline"
                  >
                    {strings.showAnyway}
                  </button>
                </>
              )}
            </div>
          ) : (
          <div className="flex-1 min-w-0">
            <div
              className={cn("flex items-center justify-between", !isCollapsed && "mb-1")}
              // 🎨 CUSTOMIZATION: Spacing
              // As tall as the avatar, so the name and date sit level with it
              style={{ minHeight: `${AVATAR_SIZE}px` }}
            >
              <div
                className="flex flex-1 min-w-0 items-center gap-2 text-[13px] text-gray-500 dark:text-neutral-400"
                // 🎨 CUSTOMIZATION: Typography and spacing
              >
                {tombstone ? (
                  <span className="font-medium text-[13px] text-gray-500 dark:text-neutral-400">
                    {tombstone}
                  </span>
                ) : (
                <span
                  className="font-medium text-[13px] text-gray-700 dark:text-white cursor-pointer hover:underline"
                  // 🎨 CUSTOMIZATION: Author name styling
                  onClick={(event) => {
                    event.stopPropagation();
                    if (user?.id === comment.user?.id) {
                      callbacks?.currentUserClickCallback?.();
                    } else {
                      callbacks?.otherUserClickCallback?.(comment.user?.id ?? "", comment.user?.foreignId);
                    }
                  }}
                >
                  {getUserName(comment.user ?? {})}
                </span>
                )}
                <span className="text-gray-500 dark:text-neutral-400">•</span>
                {/* Takes the row's size and color */}
                <FromNow
                  time={comment.createdAt}
                  strings={strings.timeAgo}
                  fontSize={13}
                  color="inherit"
                />
                {/* Collapsed: the text on the same line, cut to fit */}
                {isCollapsed && !tombstone && comment.content ? (
                  <>
                    <span className="text-gray-500 dark:text-neutral-400">•</span>
                    <span dir="auto" className="min-w-0 truncate">
                      {comment.content.replace(/\s+/g, " ")}
                    </span>
                  </>
                ) : null}
              </div>
            </div>

            {!isCollapsed && tombstone && (
              <p className="text-[13px] italic text-gray-500 dark:text-neutral-400 mb-3 leading-relaxed">
                {tombstone}
              </p>
            )}

            {!isCollapsed && tombstone && replyErrorMessage && (
              <p
                role="alert"
                className="text-[13px] text-gray-500 dark:text-neutral-400 mb-3"
              >
                {replyErrorMessage}
              </p>
            )}

            {!isCollapsed && !tombstone && (
              <>
                {comment.content && (
                  <p
                    // A comment reads in the direction of its own text, whatever the
                    // direction of the page
                    dir="auto"
                    className="text-[13px] text-gray-800 dark:text-neutral-200 mb-3 leading-relaxed"
                    // 🎨 CUSTOMIZATION: Comment body typography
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

                {comment.gif && (
                  <img
                    src={comment.gif.gifUrl}
                    alt={comment.gif.altText}
                    className="rounded overflow-hidden object-cover mb-3"
                    style={{
                      // 🎨 CUSTOMIZATION: GIF dimensions (dynamic based on aspect ratio)
                      width: gifAspectRatio > 1 ? 200 : 200 * gifAspectRatio,
                      height: gifAspectRatio < 1 ? 200 : 200 / gifAspectRatio,
                    }}
                  />
                )}

                {isOwnRemoved && (
                  <p className="text-[13px] text-gray-500 dark:text-neutral-400 mb-3">
                    {ownRemovedLabel}
                  </p>
                )}

                {isOwnRemoved && replyErrorMessage && (
                  <p
                    role="alert"
                    className="text-[13px] text-gray-500 dark:text-neutral-400 mb-3"
                  >
                    {replyErrorMessage}
                  </p>
                )}

                <div
                  className="relative flex items-center gap-[7px]"
                  // 🎨 CUSTOMIZATION: Actions layout
                >
                  {/* ⊖ on the line, level with the actions, when replies are
                      listed under the comment */}
                  {showReplies && line && (
                    <ThreadCollapseButton
                      line={line}
                      collapsed={false}
                      className={circleBackgroundClass}
                      style={{
                        // The actions start after the avatar and its gap
                        insetInlineStart: circleInlineStart(AVATAR_SIZE + AVATAR_GAP),
                        top: "50%",
                        transform: "translateY(-50%)",
                      }}
                    />
                  )}
                  <ReplyButtonAndInfo
                    hasReplies={replyCount > 0}
                    replyCount={replyCount}
                    setShowReplyForm={setShowReplyForm}
                    canReply={!isOwnRemoved}
                    menu={<ActionMenu comment={comment} />}
                  />
                  {/* Vote buttons inline with reply options */}
                  {!isOwnRemoved && (
                    <div className="shrink-0">
                      <VoteButtons
                        comment={comment}
                        size="small"
                        highlighted={isHighlighted}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
          )}
        </div>
      </div>
    </div>

    {/* Reply form: lined up with the comment's content, and pulled up into
        the row's bottom padding so it sits right under the reply button */}
    {showForm && (
      <div
        className={cn(highlightGutterClass)}
        style={{
          marginTop: `-${ROW_PADDING_Y}px`,
          marginInlineStart: `-${highlightReachStart}px`,
        marginInlineEnd: `-${SECTION_PADDING_X}px`,
          paddingInlineStart: `${highlightReachStart}px`,
        }}
      >
        <div
          className={cn(highlightClass)}
          style={{ paddingInlineEnd: `${SECTION_PADDING_X}px` }}
        >
        <div
          className="relative"
          style={{
            marginInlineStart: `${INDENT}px`,
            paddingInlineStart: `${AVATAR_SIZE + AVATAR_GAP - INDENT}px`,
            paddingBottom: `${ROW_PADDING_Y}px`,
          }}
        >
          <IndentationThreadingLines
            line={line}
            isLastReply={!showReplies}
            joinAt={REPLY_FORM_JOIN_Y}
            reach={AVATAR_SIZE + AVATAR_GAP - INDENT}
          />
          <NewReplyForm
            comment={comment}
            setShowReplyForm={setShowReplyForm}
            replyContent={replyContent}
            setReplyContent={setReplyContent}
            replyMentions={replyMentions}
            setReplyMentions={setReplyMentions}
            errorMessage={replyErrorMessage}
            onDismissError={() => {
              if (replyErrorMessage) setDismissedReplyError(createError ?? null);
            }}
          />
        </div>
        </div>
      </div>
    )}
    </>
  );
}

export default SingleComment;
