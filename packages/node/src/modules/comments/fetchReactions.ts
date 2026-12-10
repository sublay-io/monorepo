import type { FilesIncludeParam } from "../../interfaces/File";
import { serializeInclude } from "../../core/includeParam";
import { SublayHttpClient } from "../../core/client";
import { Reaction, ReactionType } from "../../interfaces/Reaction";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchCommentReactionsProps
  extends SpaceReputationContextParams {
  commentId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /**
   * List as this user (service key only): reactions from users they are
   * block-edged with are left out, and a comment on a post whose author
   * blocked them answers 404, as for their own access token. Omit it for the
   * anonymous view.
   */
  actingUserId?: string;
  reactionType?: ReactionType;
  page?: number;
  limit?: number;
  sortDir?: "asc" | "desc";
}

export async function fetchReactions(
  client: SublayHttpClient,
  data: FetchCommentReactionsProps
): Promise<PaginatedResponse<Reaction>> {
  const {
    commentId,
    spaceReputation,
    ...rest
  } = data;
  const response = await client.projectInstance.get<PaginatedResponse<Reaction>>(
    `/comments/${commentId}/reactions`,
    {
      params: {
        ...rest,
        include: serializeInclude(rest.include),
        ...buildSpaceReputationParams({ spaceReputation }),
      },
    }
  );
  return response.data;
}
