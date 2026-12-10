import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { ConnectionStatus } from "../../interfaces/Connection";

export interface FetchConnectionStatusProps {
  /**
   * The other user in the connection (the target). The status is from the
   * perspective of the token holder.
   */
  userId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
}

/**
 * GET /users/:userId/connection — `{ isConnected }` (true once accepted), plus
 * the connection row whenever one exists between the two users, pending and
 * declined included. A decline shows only to the receiver: the requester sees
 * a declined request as pending.
 */
export async function fetchConnectionStatus(
  client: SublayHttpClient,
  data: FetchConnectionStatusProps
): Promise<ConnectionStatus> {
  const { userId, include } = data;
  const response =
    await client.projectInstance.get<ConnectionStatus>(
      `/users/${userId}/connection`,
      { params: { include: serializeInclude(include) } }
    );
  return response.data;
}
