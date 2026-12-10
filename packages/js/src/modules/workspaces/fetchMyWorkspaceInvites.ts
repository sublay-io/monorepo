import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { MyWorkspaceInvitation } from "../../interfaces/Workspace";

export interface FetchMyWorkspaceInvitesProps {
  /** `"files"` adds the file records to the response: each inviter's `avatarFile`. */
  include?: FilesIncludeParam;
}

export interface FetchMyWorkspaceInvitesResponse {
  data: MyWorkspaceInvitation[];
}

/**
 * The bearer-token user's LIVE pending invites (`status='pending' AND expiresAt
 * > now`), matched by `userId` from the token. Surfacing is NOT
 * verification-gated (the verified check applies when the user ACTS on an
 * invite — accept or decline).
 *
 * This is the INBOX read — invites addressed TO the caller. For the invites a
 * workspace has ISSUED, use `fetchWorkspaceInvites`.
 */
export async function fetchMyWorkspaceInvites(
  client: SublayHttpClient,
  data: FetchMyWorkspaceInvitesProps = {}
): Promise<FetchMyWorkspaceInvitesResponse> {
  const response =
    await client.projectInstance.get<FetchMyWorkspaceInvitesResponse>(
      "/workspace-invites",
      { params: { include: serializeInclude(data.include) } }
    );
  return response.data;
}
