import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import {
  WorkspaceMemberIncludeParam,
  WorkspaceRosterEntry,
  WorkspaceRosterCountsResponse,
} from "../../interfaces/models/Workspace";
import { SublayError } from "../../errors/SublayError";

export interface FetchWorkspaceMembersProps {
  workspaceId: string;
  // Add-on buckets: `ancestorOwners`, `reachHolders`, `descendants`.
  // Default returns owner + direct members only. `files` adds each person's
  // `avatarFile` (`null` when none or without the files-images bundle).
  include?: WorkspaceMemberIncludeParam | null;
  // Numbers-only escape hatch — per-reason counts + distinct-user total.
  countOnly?: boolean | null;
}

/**
 * The callable `useFetchWorkspaceMembers` returns. Typed by `countOnly`: a
 * call without it (or with `false`) resolves to the roster (`{ data }`), a call
 * with `countOnly: true` to the counts. A `boolean` only known at runtime gets the
 * union.
 */
export interface FetchWorkspaceMembers {
  (
    props: FetchWorkspaceMembersProps & { countOnly: true }
  ): Promise<WorkspaceRosterCountsResponse>;
  (
    props: FetchWorkspaceMembersProps & { countOnly?: false }
  ): Promise<{ data: WorkspaceRosterEntry[] }>;
  (
    props: FetchWorkspaceMembersProps
  ): Promise<{ data: WorkspaceRosterEntry[] } | WorkspaceRosterCountsResponse>;
}

/**
 * Unified roster read — one entry per distinct user, each with a `reasons`
 * array. Returns the server body: the roster in full (never paginated) under
 * `data`. With `countOnly` it returns the counts instead
 * (`WorkspaceRosterCountsResponse`).
 *
 * Same-node `member` reasons carry both rank coordinates: absolute `rank` and
 * `relativeRank`, the offset from you (`1` = one rung below you, `-3` = three
 * above). Both are fenced together and both are absent for a caller who does
 * not operate people here. `descendant-member` reasons carry `rank` only.
 */
function useFetchWorkspaceMembers(): FetchWorkspaceMembers {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchWorkspaceMembers = useCallback(
    async ({
      workspaceId,
      include,
      countOnly,
    }: FetchWorkspaceMembersProps): Promise<
      { data: WorkspaceRosterEntry[] } | WorkspaceRosterCountsResponse
    > => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }
      if (!workspaceId) {
        throw new SublayError("Please pass a workspaceId");
      }

      const params: Record<string, any> = {};
      if (include && include.length > 0) {
        params.include = Array.isArray(include) ? include.join(",") : include;
      }
      if (countOnly != null) params.countOnly = countOnly;

      const response = await axios.get<
        { data: WorkspaceRosterEntry[] } | WorkspaceRosterCountsResponse
      >(`/${projectId}/workspaces/${workspaceId}/members`, { params });

      return response.data;
    },
    [projectId, axios]
  );

  return fetchWorkspaceMembers as FetchWorkspaceMembers;
}

export default useFetchWorkspaceMembers;
