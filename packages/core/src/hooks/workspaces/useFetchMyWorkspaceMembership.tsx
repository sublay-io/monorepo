import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeConfig } from "../../utils/includeParam";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { WorkspaceMemberStanding } from "../../interfaces/models/Workspace";
import { SublayError } from "../../errors/SublayError";

export interface FetchMyWorkspaceMembershipProps {
  workspaceId: string;
  /** `"files"` adds the user's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

/**
 * Read the signed-in user's own standing on a workspace — the same record
 * `useFetchWorkspaceMemberStanding` returns for another user (`{ user,
 * reasons, capabilities, permissions, rank, relativeRank, title, metadata }`).
 *
 * Your own access is never hidden, so every field is present. `relativeRank`
 * is `0` when you have a member row here and `null` when you don't (an owner
 * or ancestor-owner without one). With no relation to the workspace at all
 * the call fails with 404 `workspace/not-found`, as for a missing workspace.
 */
function useFetchMyWorkspaceMembership(): (
  props: FetchMyWorkspaceMembershipProps
) => Promise<WorkspaceMemberStanding> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchMyWorkspaceMembership = useCallback(
    async ({ workspaceId, include }: FetchMyWorkspaceMembershipProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }
      if (!workspaceId) {
        throw new SublayError("Please pass a workspaceId");
      }

      const response = await axios.get<WorkspaceMemberStanding>(
        `/${projectId}/workspaces/${workspaceId}/members/me`,
        includeConfig(include)
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchMyWorkspaceMembership;
}

export default useFetchMyWorkspaceMembership;
