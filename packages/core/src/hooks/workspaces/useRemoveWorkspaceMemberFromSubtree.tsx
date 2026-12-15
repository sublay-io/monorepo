import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SublayError } from "../../errors/SublayError";

export interface RemoveWorkspaceMemberFromSubtreeProps {
  workspaceId: string;
  // The TARGET user to offboard from this node and every descendant — a path
  // param, not an actor. The actor is always the bearer-token user.
  targetUserId: string;
}

/**
 * One descendant the subtree sweep did NOT clear, where the target user still
 * holds a direct membership.
 *
 * `id` / `name` are masked TOGETHER: an entry the acting user may see carries
 * both, and one they may not carries `null` for both — the sweep reports THAT a
 * membership survived without disclosing the existence or name of a sealed
 * sub-workspace the actor has no authority over (the same sealing fence the
 * descendant roster read applies). Modelled as a discriminated union so a
 * `null` check on `id` narrows `name` too.
 */
export type SkippedWorkspace =
  | {
      // Visible: the actor has standing on this workspace.
      id: string;
      name: string;
      /** Why it was skipped. `out-of-reach`: the actor's authority does not extend there. */
      reason: "out-of-reach";
    }
  | {
      // Sealed: the actor has no standing there, so its identity is withheld.
      id: null;
      name: null;
      /** Why it was skipped. `out-of-reach`: the actor's authority does not extend there. */
      reason: "out-of-reach";
    };

export interface RemoveWorkspaceMemberFromSubtreeResponse {
  /** One entry per membership row the sweep removed. */
  removed: { workspaceId: string; userId: string }[];
  /**
   * One entry per descendant membership the target RETAINED because the sweep
   * could not reach it — named where the actor has standing on that node,
   * `{ id: null, name: null }` otherwise. Always empty for an owner /
   * ancestor-owner. A non-empty list means the offboarding is PARTIAL — never
   * conclude a user is fully removed from `removed` alone.
   */
  skipped: SkippedWorkspace[];
}

/**
 * Remove the target user's direct memberships on this workspace AND every
 * descendant. Requires `remove-member` (rank-bounded per node). Rejects with
 * 409 `workspace/owns-descendants` (nothing removed) if the user OWNS this
 * workspace or a descendant. Owned workspaces the actor has standing on always
 * count and are named; ones the actor has no standing on count only when the
 * target holds a membership this call would remove, and are listed as
 * `{ id: null, name: null }` after the named ones. The 409 body carries
 * `ownedWorkspaces: { id: string | null; name: string | null }[]`, one entry
 * per reported owned workspace. An owner must transfer or delete those first.
 *
 * A NON-owner's sweep can be PARTIAL: it stops at sealed sub-workspaces. Always
 * check `skipped` before treating someone as fully offboarded.
 */
function useRemoveWorkspaceMemberFromSubtree(): (
  props: RemoveWorkspaceMemberFromSubtreeProps
) => Promise<RemoveWorkspaceMemberFromSubtreeResponse> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const removeWorkspaceMemberFromSubtree = useCallback(
    async ({
      workspaceId,
      targetUserId,
    }: RemoveWorkspaceMemberFromSubtreeProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }
      if (!workspaceId) {
        throw new SublayError("Please pass a workspaceId");
      }
      if (!targetUserId) {
        throw new SublayError("Please pass a targetUserId");
      }

      const response =
        await axios.post<RemoveWorkspaceMemberFromSubtreeResponse>(
          `/${projectId}/workspaces/${workspaceId}/members/${targetUserId}/remove-from-subtree`,
          {}
        );

      return response.data;
    },
    [projectId, axios]
  );

  return removeWorkspaceMemberFromSubtree;
}

export default useRemoveWorkspaceMemberFromSubtree;
