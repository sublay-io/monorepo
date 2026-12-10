import { useCallback } from "react";
import { Comment } from "../../interfaces/models/Comment";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { SublayError } from "../../errors/SublayError";

export interface UpdateCommentProps {
  commentId: string;
  /**
   * The new text. `null` or a blank string clears the text; the server allows
   * that only when the comment keeps a GIF, attachments or files.
   */
  content?: string | null;
  metadata?: Record<string, any>;
  /** `"files"` returns the comment's files with the updated comment. */
  include?: FilesIncludeParam;
}

function useUpdateComment(): (props: UpdateCommentProps) => Promise<Comment> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const updateComment = useCallback(
    async ({ commentId, content, metadata, include }: UpdateCommentProps) => {
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      // At least one of content or metadata must be provided
      if (content === undefined && metadata === undefined) {
        throw new SublayError("Either content or metadata must be provided");
      }

      // Validate metadata if provided
      if (
        metadata !== undefined &&
        (typeof metadata !== "object" ||
          metadata === null ||
          Array.isArray(metadata))
      ) {
        throw new SublayError("Metadata must be a valid object");
      }

      // Build request body with only provided fields
      const requestBody: {
        content?: string | null;
        metadata?: Record<string, any>;
        include?: FilesIncludeParam;
      } = {};
      if (content !== undefined) {
        requestBody.content = content;
      }
      if (metadata !== undefined) {
        requestBody.metadata = metadata;
      }
      if (include !== undefined) {
        requestBody.include = include;
      }

      const response = await axios.patch(
        `/${projectId}/comments/${commentId}`,
        requestBody
      );

      return response.data as Comment;
    },
    [projectId, axios]
  );

  return updateComment;
}

export default useUpdateComment;
