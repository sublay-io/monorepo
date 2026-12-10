import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { WorkspaceMemberStanding } from "../../interfaces/Workspace";

export interface FetchWorkspaceMemberStandingProps {
  workspaceId: string;
  // The TARGET user whose standing to read (path param — not the actor; the
  // actor is always the bearer-token user). Another member only: your own id
  // is refused (400 `workspace/own-member-id`); read your own with
  // `fetchMyWorkspaceMembership`.
  targetUserId: string;
  /** `"files"` adds the file records to the response: the person's `avatarFile`. */
  include?: FilesIncludeParam;
}

/**
 * Read one user's resolved standing on a workspace (`reasons`, `capabilities`,
 * `permissions`, `rank`, `relativeRank`, `title`, `metadata`).
 *
 * `relativeRank` is the target's `rank` as an offset from YOU (negative =
 * senior to you), and is fenced with `rank`: both are absent, not null, for a
 * caller who may not see the target's authority.
 */
export async function fetchWorkspaceMemberStanding(
  client: SublayHttpClient,
  data: FetchWorkspaceMemberStandingProps
): Promise<WorkspaceMemberStanding> {
  const { workspaceId, targetUserId, include } = data;
  const response = await client.projectInstance.get<WorkspaceMemberStanding>(
    `/workspaces/${workspaceId}/members/${targetUserId}`,
    { params: { include: serializeInclude(include) } }
  );
  return response.data;
}
