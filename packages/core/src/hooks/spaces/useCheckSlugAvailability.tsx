import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SublayError } from "../../errors/SublayError";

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

function useCheckSlugAvailability(): (props: CheckSlugAvailabilityProps) => Promise<CheckSlugAvailabilityResponse> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const checkSlugAvailability = useCallback(
    async ({ slug }: CheckSlugAvailabilityProps) => {
      if (!projectId) {
        throw new SublayError("No project specified");
      }

      if (!slug) {
        throw new SublayError("Please specify a slug");
      }

      const response = await axios.get<CheckSlugAvailabilityResponse>(
        `/${projectId}/spaces/check-slug`,
        { params: { slug } }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return checkSlugAvailability;
}

export default useCheckSlugAvailability;
