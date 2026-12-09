import { SublayHttpClient } from "../../core/client";

export interface FetchUnreadNotificationsCountResponse {
  count: number;
}

export interface FetchUnreadNotificationsCountProps {
  actingUserId: string;
}

/** GET /app-notifications/unread-count — `{ count }` of unread notifications. */
export async function fetchUnreadNotificationsCount(
  client: SublayHttpClient,
  data: FetchUnreadNotificationsCountProps
): Promise<FetchUnreadNotificationsCountResponse> {
  const response = await client.projectInstance.get<FetchUnreadNotificationsCountResponse>(
    "/app-notifications/unread-count",
    { params: data }
  );
  return response.data;
}
