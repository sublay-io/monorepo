import { SublayHttpClient } from "../../core/client";

export interface CheckSlugAvailabilityProps {
  slug: string;
}

/**
 * The answer from `GET /spaces/check-slug`: `available: true`, or why not. `"invalid"`
 * means saving would refuse the name, and `message` says which rule it breaks
 * (the same text saving gives; decide by `reason`, not by the wording).
 */
export type CheckSlugAvailabilityResponse =
  | { available: true }
  | { available: false; reason: "taken" }
  | { available: false; reason: "invalid"; message: string };

export async function checkSlugAvailability(
  client: SublayHttpClient,
  data: CheckSlugAvailabilityProps
): Promise<CheckSlugAvailabilityResponse> {
  const response =
    await client.projectInstance.get<CheckSlugAvailabilityResponse>(
      "/spaces/check-slug",
      { params: data }
    );
  return response.data;
}
