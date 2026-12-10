import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/formData";
import { ConnectionRow } from "../../interfaces/Connection";

export interface RequestConnectionProps {
  /** The user the connection is requested with (the target). */
  userId: string;
  /** `"files"` adds the file records to the response: each person's `avatarFile`. */
  include?: FilesIncludeParam;
  /** The user sending the request (the requester). */
  actingUserId: string;
  /** `null` (or an empty string) for none. */
  message?: string | null;
}

/**
 * POST /users/:userId/connection — request a connection with `:userId`.
 * Answers 201 with the new pending connection row (`user` = `:userId`, `type`
 * `"sent"`). Repeating a request that is still pending, or requesting a user
 * you're already connected with, answers 200 with the existing row (the stored
 * message is kept, and `:userId` isn't notified again). A request `:userId`
 * already sent you, pending or declined by you, is a 409
 * `connection/request-received` whose body carries that row as `connection`,
 * so it can be accepted instead.
 */
export async function requestConnection(
  client: SublayHttpClient,
  data: RequestConnectionProps
): Promise<ConnectionRow> {
  const { userId, ...body } = data;
  const response = await client.projectInstance.post<ConnectionRow>(
    `/users/${userId}/connection`,
    // On a create a `null` field means the same as leaving it out.
    withoutNulls(body)
  );
  return response.data;
}
