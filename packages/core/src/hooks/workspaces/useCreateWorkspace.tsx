import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { Workspace } from "../../interfaces/models/Workspace";
import { SublayError } from "../../errors/SublayError";
import { withoutNulls } from "../../utils/uploads";

export interface CreateWorkspaceProps {
  name: string;
  metadata?: Record<string, any>;
  /**
   * Set at creation only. Leave it out or pass `null` for none (a top-level
   * workspace); an empty string is refused.
   */
  parentWorkspaceId?: string | null;
}

/**
 * Create a root or child workspace. The creator (the bearer-token user) becomes
 * the owner. Root creation requires a verified email.
 */
function useCreateWorkspace(): (
  props: CreateWorkspaceProps
) => Promise<Workspace> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const createWorkspace = useCallback(
    async (props: CreateWorkspaceProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }
      if (!props.name) {
        throw new SublayError("Workspace name is required");
      }

      const response = await axios.post<Workspace>(
        `/${projectId}/workspaces`,
        // On a create a `null` field means the same as leaving it out.
        withoutNulls(props)
      );

      return response.data;
    },
    [projectId, axios]
  );

  return createWorkspace;
}

export default useCreateWorkspace;
