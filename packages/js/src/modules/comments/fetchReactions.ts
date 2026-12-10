import type { FilesIncludeParam } from "../../interfaces/File";
import { serializeInclude } from "../../core/includeParam";
import { SublayHttpClient } from "../../core/client";
import { Reaction, ReactionType } from "../../interfaces/Reaction";
import { PaginationMetadata } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchCommentReactionsProps
  extends SpaceReputationContextParams {
  commentId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  reactionType?: ReactionType;
  page?: number;
  limit?: number;
  sortDir?: "asc" | "desc";
}

export interface FetchCommentReactionsResponse {
  data: Reaction[];
  pagination: PaginationMetadata;
}

export async function fetchReactions(
  client: SublayHttpClient,
  data: FetchCommentReactionsProps
): Promise<FetchCommentReactionsResponse> {
  const {
    commentId,
    spaceReputation,
    ...rest
  } = data;
  const params = {
    ...rest,
    include: serializeInclude(rest.include),
    ...buildSpaceReputationParams({ spaceReputation }),
  };
  const response =
    await client.projectInstance.get<FetchCommentReactionsResponse>(
      `/comments/${commentId}/reactions`,
      { params }
    );
  return response.data;
}
