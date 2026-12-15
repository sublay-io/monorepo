import { SublayHttpClient } from "../../core/client";
import { AiUsage } from "../../interfaces/AiUsage";

export interface FetchAiUsageProps {
  /** The user whose AI usage to read. Required: a service key names the user. */
  actingUserId: string;
}

/**
 * A user's AI usage in the current period, against the project's per-user
 * limits (`GET /ai/usage`). A user over a limit still gets their usage
 * (`used` at or above `max`).
 */
export async function fetchAiUsage(
  client: SublayHttpClient,
  data: FetchAiUsageProps
): Promise<AiUsage> {
  const response = await client.projectInstance.get<AiUsage>("/ai/usage", {
    params: { actingUserId: data.actingUserId },
  });
  return response.data;
}
