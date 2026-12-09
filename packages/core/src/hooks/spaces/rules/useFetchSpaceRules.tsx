import { useCallback } from "react";
import useProject from "../../projects/useProject";
import { Rule } from "../../../interfaces/models/Rule";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import { SublayError } from "../../../errors/SublayError";

export interface FetchSpaceRulesProps {
  spaceId: string;
}

function useFetchSpaceRules(): (props: FetchSpaceRulesProps) => Promise<Rule[]> {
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

      const response = await axios.get<{ data: Rule[]; count: number }>(
        `/${projectId}/spaces/${spaceId}/rules`
      );

      return response.data.data;
    },
    [projectId, axios]
  );

  return fetchManyRules;
}

export default useFetchSpaceRules;
