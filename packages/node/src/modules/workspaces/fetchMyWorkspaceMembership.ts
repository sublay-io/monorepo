import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { WorkspaceMemberStanding } from "../../interfaces/Workspace";

export interface FetchMyWorkspaceMembershipProps {
  workspaceId: string;
  /** `"files"` adds the file records to the response: the person's `avatarFile`. */
  include?: FilesIncludeParam;
  /** The user whose standing to read: the request acts as them. Required. */
  actingUserId: string;
}

/**
 * GET /workspaces/:workspaceId/members/me — the acting user's own resolved
 * standing on a workspace: the same record `fetchWorkspaceMemberStanding`
 * returns, never fenced. A user with no relation to the workspace gets
 * 404 `workspace/not-found`, as for a missing workspace. `relativeRank` is `0` when they hold a membership row, `null`
 * for an owner without one.
 */
export async function fetchMyWorkspaceMembership(
  client: SublayHttpClient,
  data: FetchMyWorkspaceMembershipProps
): Promise<WorkspaceMemberStanding> {
  const { workspaceId, actingUserId, include } = data;
  const response = await client.projectInstance.get<WorkspaceMemberStanding>(
    `/workspaces/${workspaceId}/members/me`,
    { params: { actingUserId, include: serializeInclude(include) } }
  );
  return response.data;
}
