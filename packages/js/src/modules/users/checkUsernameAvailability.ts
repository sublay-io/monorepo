import { SublayHttpClient } from "../../core/client";

export interface CheckUsernameAvailabilityProps {
  username: string;
}

/**
 * The answer from `GET /users/check-username`: `available: true`, or why not. `"invalid"`
 * means saving would refuse the name, and `message` says which rule it breaks
 * (the same text saving gives; decide by `reason`, not by the wording).
 */
export type CheckUsernameAvailabilityResponse =
  | { available: true }
  | { available: false; reason: "taken" }
  | { available: false; reason: "invalid"; message: string };

export async function checkUsernameAvailability(
  client: SublayHttpClient,
  data: CheckUsernameAvailabilityProps
): Promise<CheckUsernameAvailabilityResponse> {
  const response =
    await client.projectInstance.get<CheckUsernameAvailabilityResponse>(
      "/users/check-username",
      { params: data }
    );
  return response.data;
}
