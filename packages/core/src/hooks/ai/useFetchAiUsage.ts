import { useCallback } from "react";

import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { AiUsage } from "../../interfaces/AiUsage";
import { SublayError } from "../../errors/SublayError";

/**
 * Returns a function that fetches the signed-in user's AI usage in the
 * current period, against the project's per-user limits (`GET /ai/usage`).
 * A user over a limit still gets their usage (`used` at or above `max`).
 */
function useFetchAiUsage(): () => Promise<AiUsage> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchAiUsage = useCallback(async (): Promise<AiUsage> => {
    if (!projectId) {
      throw new SublayError("No project specified");
    }

    const response = await axios.get<AiUsage>(`/${projectId}/ai/usage`);
    return response.data;
  }, [axios, projectId]);

  return fetchAiUsage;
}

export default useFetchAiUsage;
