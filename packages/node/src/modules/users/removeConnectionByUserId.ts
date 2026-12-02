import { SublayHttpClient } from "../../core/client";

export interface RemoveConnectionByUserIdProps {
  /** The other user in the connection (the target). */
  userId: string;
  /** The user withdrawing or disconnecting. */
  actingUserId: string;
}

/**
 * DELETE /users/:userId/connection — withdraw the request the caller sent
 * `:userId`, or remove an accepted connection with them; either deletes it.
 * Answers 204 with no body. A request `:userId` sent the caller is only
 * theirs to withdraw: 403 `connection/forbidden` (decline it instead).
 */
export async function removeConnectionByUserId(
  client: SublayHttpClient,
  data: RemoveConnectionByUserIdProps
): Promise<void> {
  const { userId, actingUserId } = data;
  await client.projectInstance.delete(`/users/${userId}/connection`, {
    params: { actingUserId },
  });
}
