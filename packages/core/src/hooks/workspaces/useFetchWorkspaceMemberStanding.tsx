import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeConfig } from "../../utils/includeParam";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { WorkspaceMemberStanding } from "../../interfaces/models/Workspace";
import { SublayError } from "../../errors/SublayError";

export interface FetchWorkspaceMemberStandingProps {
  workspaceId: string;
  // The TARGET user whose standing to read — a path param, not an actor. The
  // actor is always the bearer-token user.
  targetUserId: string;
  /** `"files"` adds the user's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

/**
 * Read one user's resolved standing on a workspace (`{ user, reasons,
 * capabilities, permissions, rank, relativeRank, title, metadata }`), covering
 * every relation — owner, ancestor-owner, member, reach-holder.
 *
 * `relativeRank` is the target's `rank` as an offset from YOU (negative =
 * senior to you), and is fenced with `rank`: both are absent, not null, for a
 * caller who may not see the target's authority.
 *
 * For your own standing use `useFetchMyWorkspaceMembership`: the server
 * refuses your own id here (400 `workspace/own-member-id`).
 */
function useFetchWorkspaceMemberStanding(): (
  props: FetchWorkspaceMemberStandingProps
) => Promise<WorkspaceMemberStanding> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchWorkspaceMemberStanding = useCallback(
    async ({ workspaceId, targetUserId, include }: FetchWorkspaceMemberStandingProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }
      if (!workspaceId) {
        throw new SublayError("Please pass a workspaceId");
      }
      if (!targetUserId) {
        throw new SublayError("Please pass a targetUserId");
      }

      const response = await axios.get<WorkspaceMemberStanding>(
        `/${projectId}/workspaces/${workspaceId}/members/${targetUserId}`,
        includeConfig(include)
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchWorkspaceMemberStanding;
}

export default useFetchWorkspaceMemberStanding;
