import { useCallback } from "react";
import useProject from "../../projects/useProject";
import { Rule } from "../../../interfaces/models/Rule";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import { SublayError } from "../../../errors/SublayError";

export interface FetchSpaceRulesProps {
  spaceId: string;
}

/** Every rule of a space, in display order. Returns the server body, `{ data }`. */
function useFetchSpaceRules(): (
  props: FetchSpaceRulesProps
) => Promise<{ data: Rule[] }> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchManyRules = useCallback(
    async ({ spaceId }: FetchSpaceRulesProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      const response = await axios.get<{ data: Rule[] }>(
        `/${projectId}/spaces/${spaceId}/rules`
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchManyRules;
}

export default useFetchSpaceRules;
