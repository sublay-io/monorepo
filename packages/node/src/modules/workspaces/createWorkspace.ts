import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/formData";
import { Workspace } from "../../interfaces/Workspace";

export interface CreateWorkspaceProps {
  // The user the workspace is created as (becomes the owner). Required for the
  // service key — the server derives no session user from a service key.
  actingUserId: string;
  name: string;
  metadata?: Record<string, any>;
  /**
   * Set at creation only. Leave it out or pass `null` for none (a top-level
   * workspace); an empty string is refused.
   */
  parentWorkspaceId?: string | null;
}

export async function createWorkspace(
  client: SublayHttpClient,
  data: CreateWorkspaceProps
): Promise<Workspace> {
  // `data` is sent to the server whole. The workspaces endpoints refuse any
  // undeclared top-level field with a 400, so pass only the fields declared on
  // `CreateWorkspaceProps` — spreading a wider object (`{ ...template }`) fails
  // the request rather than having the extras ignored.
  const response = await client.projectInstance.post<Workspace>(
    "/workspaces",
    // On a create a `null` field means the same as leaving it out.
    withoutNulls(data)
  );
  return response.data;
}
