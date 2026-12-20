import { useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Comment, GifData } from "../../interfaces/models/Comment";
import { Mention } from "../../interfaces/models/Mention";
import { useUser } from "../user";
import {
  appendFields,
  appendFileList,
  appendImageList,
  hasListFiles,
  includeField,
  updateIncludeFor,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../utils/uploads";
import { SublayError } from "../../errors/SublayError";
import type { FilesIncludeParam } from "../../interfaces/models/File";

export interface CreateCommentProps {
  entityId: string;
  /** `null` (or an empty string) is the same as leaving it out. */
  foreignId?: string | null;
  /**
   * The comment this one replies to. Set at creation only. Leave it out or
   * pass `null` for none; an empty string is refused.
   */
  parentCommentId?: string | null;
  /**
   * `null` (or an empty string) for none. A comment needs text, a GIF,
   * attachments or a file.
   */
  content?: string | null;
  /** `null` for none. */
  gif?: GifData | null;
  mentions?: Mention[];
  /**
   * The comment this one quotes. Set at creation only. Leave it out or pass
   * `null` for none; an empty string is refused.
   */
  referencedCommentId?: string | null;
  attachments?: Record<string, any>[];
  metadata?: Record<string, any>;
  /** Images on the comment. Sends multipart. Requires the files-images bundle. */
  images?: ImageListUpload;
  /**
   * Files on the comment, stored as uploaded. Sends multipart. Requires the
   * files-images bundle.
   */
  files?: FileListUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * `"files"` returns the comment's files and its author's avatar. Sent
   * automatically when the comment uploads images or files, so the response
   * carries what was uploaded.
   */
  include?: FilesIncludeParam;
}

// Hook for adding a comment
function useCreateComment(): (props: CreateCommentProps) => Promise<Comment> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const { user } = useUser();

  const createComment = useCallback(
    async (props: CreateCommentProps) => {
      const {
        entityId,
        foreignId,
        parentCommentId,
        content,
        gif,
        mentions,
        referencedCommentId,
        attachments,
        metadata,
        images,
        files,
        pathParts,
        include: includeProp,
      } = props;
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!entityId) {
        throw new SublayError("No entity ID was provided");
      }

      if (!user) {
        throw new SublayError("No authenticated user");
      }

      const hasImages = hasListFiles(images);
      const hasFiles = hasListFiles(files);

      // The server needs at least one of content, a gif, attachments, images
      // or files.
      if (
        !content?.trim() &&
        !gif &&
        !attachments?.length &&
        !hasImages &&
        !hasFiles
      ) {
        throw new SublayError(
          "No content, gif, attachments, images or files were provided"
        );
      }

      const include = updateIncludeFor(includeProp, hasImages || hasFiles);

      // On a create a `null` field means the same as leaving it out.
      const fields = withoutNulls({
        entityId,
        foreignId,
        content,
        gif,
        mentions,
        parentCommentId,
        referencedCommentId,
        attachments,
        metadata,
        pathParts,
      });

      if (hasImages || hasFiles) {
        // Multipart: every field as text (objects and arrays as JSON, which
        // the server parses back).
        const formData = new FormData();
        appendFields(formData, fields);
        if (include !== undefined) formData.append("include", includeField(include));

        if (hasImages) appendImageList(formData, images!);
        if (hasFiles) appendFileList(formData, files!);

        const response = await axios.post(`/${projectId}/comments`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        return response.data as Comment;
      }

      const response = await axios.post(
        `/${projectId}/comments`,
        include !== undefined ? { ...fields, include } : fields
      );
      return response.data as Comment;
    },
    [projectId, user, axios]
  );

  return createComment;
}

export default useCreateComment;
