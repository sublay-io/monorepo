import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { ConnectionRow } from "../../interfaces/Connection";

export interface AcceptConnectionProps {
  connectionId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  actingUserId: string;
}

/**
 * POST /connections/:connectionId/accept — accept a request the caller
 * received, pending or one they declined. Answers with the connection row (`user` = the requester, `type`
 * `"received"`).
 */
export async function acceptConnection(
  client: SublayHttpClient,
  data: AcceptConnectionProps
): Promise<ConnectionRow> {
  const { connectionId, actingUserId, include } = data;
  const response = await client.projectInstance.post<ConnectionRow>(
    `/connections/${connectionId}/accept`,
    { actingUserId, include }
  );
  return response.data;
}
