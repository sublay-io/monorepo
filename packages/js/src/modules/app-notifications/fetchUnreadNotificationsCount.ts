import { SublayHttpClient } from "../../core/client";

export interface FetchUnreadNotificationsCountResponse {
  count: number;
}

/** GET /app-notifications/unread-count — `{ count }` of unread notifications. */
export async function fetchUnreadNotificationsCount(
  client: SublayHttpClient
): Promise<FetchUnreadNotificationsCountResponse> {
  const response = await client.projectInstance.get<FetchUnreadNotificationsCountResponse>(
    "/app-notifications/unread-count"
  );
  return response.data;
}
