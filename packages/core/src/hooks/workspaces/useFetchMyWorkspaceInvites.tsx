import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeConfig } from "../../utils/includeParam";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { MyWorkspaceInvitation } from "../../interfaces/models/Workspace";
import { SublayError } from "../../errors/SublayError";

/**
 * The bearer-token user's LIVE pending invites (`status='pending' AND expiresAt
 * > now`), matched by `userId` from the token. Surfacing is NOT
 * verification-gated (the verified check applies when the user ACTS on an
 * invite — accept or decline).
 */
export interface FetchMyWorkspaceInvitesProps {
  /** `"files"` adds each inviter's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

function useFetchMyWorkspaceInvites(): (
  props?: FetchMyWorkspaceInvitesProps
) => Promise<{ data: MyWorkspaceInvitation[] }> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchMyWorkspaceInvites = useCallback(async ({ include }: FetchMyWorkspaceInvitesProps = {}) => {
    if (!projectId) {
      throw new SublayError("No projectId available.");
    }

    const response = await axios.get<{ data: MyWorkspaceInvitation[] }>(
      `/${projectId}/workspace-invites`,
      includeConfig(include)
    );

    return response.data;
  }, [projectId, axios]);

  return fetchMyWorkspaceInvites;
}

export default useFetchMyWorkspaceInvites;
