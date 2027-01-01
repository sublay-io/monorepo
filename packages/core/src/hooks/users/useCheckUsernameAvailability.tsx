import { useCallback } from "react";

import useProject from "../projects/useProject";
import axios from "../../config/axios";
import { SublayError } from "../../errors/SublayError";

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

function useCheckUsernameAvailability(): (props: CheckUsernameAvailabilityProps) => Promise<CheckUsernameAvailabilityResponse> {
  const { projectId } = useProject();

  const checkUsernameAvailability = useCallback(
    async ({ username }: CheckUsernameAvailabilityProps) => {
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!username) {
        throw new SublayError("Please specify a username");
      }

      const response = await axios.get<CheckUsernameAvailabilityResponse>(`/${projectId}/users/check-username`, {
        params: { username },
      });

      return response.data;
    },
    [projectId]
  );

  return checkUsernameAvailability;
}

export default useCheckUsernameAvailability;
