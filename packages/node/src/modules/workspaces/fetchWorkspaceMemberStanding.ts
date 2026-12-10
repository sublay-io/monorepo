import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { WorkspaceMemberStanding } from "../../interfaces/Workspace";

export interface FetchWorkspaceMemberStandingProps {
  workspaceId: string;
  // The target user whose standing to read (path param). Another member
  // only: naming the acting user is refused (400 `workspace/own-member-id`);
  // read your own with `fetchMyWorkspaceMembership`.
  targetUserId: string;
  /** `"files"` adds the file records to the response: the person's `avatarFile`. */
  include?: FilesIncludeParam;
  // The user this request acts as. Required: the request resolves and is
  // checked against THEIR authority, exactly as their own token would be.
  //
  // Here that means the same authority-field fence as the roster read: a key
  // acting as a member who does not operate people receives the standing WITHOUT
  // `rank`/`relativeRank`/`capabilities`/`permissions`.
  actingUserId: string;
}

/**
 * Read one user's resolved standing on a workspace (`reasons`, `capabilities`,
 * `permissions`, `rank`, `relativeRank`, `title`, `metadata`).
 *
 * `relativeRank` is the target's `rank` as an offset from the CALLER — the
 * acting user when one is named, negative meaning senior to them — and is
 * fenced with `rank`: both are absent, not null, for a caller who may not see
 * the target's authority. `null` when `rank` is `null`.
 */
export async function fetchWorkspaceMemberStanding(
  client: SublayHttpClient,
  data: FetchWorkspaceMemberStandingProps
): Promise<WorkspaceMemberStanding> {
  const { workspaceId, targetUserId, ...params } = data;
  const response =
    await client.projectInstance.get<WorkspaceMemberStanding>(
      `/workspaces/${workspaceId}/members/${targetUserId}`,
      { params: { ...params, include: serializeInclude(params.include) } }
    );
  return response.data;
}
