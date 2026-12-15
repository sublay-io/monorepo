import { SublayHttpClient } from "../../core/client";
import { AiUsage } from "../../interfaces/AiUsage";

/**
 * The signed-in user's AI usage in the current period, against the project's
 * per-user limits (`GET /ai/usage`). A user over a limit still gets their
 * usage (`used` at or above `max`).
 */
export async function fetchAiUsage(client: SublayHttpClient): Promise<AiUsage> {
  const response = await client.projectInstance.get<AiUsage>("/ai/usage");
  return response.data;
}
