import { useCallback } from "react";
import useProject from "../../projects/useProject";
import { Rule } from "../../../interfaces/models/Rule";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import { SublayError } from "../../../errors/SublayError";

export interface ReorderRulesProps {
  spaceId: string;
  ruleIds: string[];
}

/** Sets the rules' display order. Returns the server body, `{ data }`: every rule of the space in its new order. */
function useReorderRules(): (
  props: ReorderRulesProps
) => Promise<{ data: Rule[] }> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const reorderRules = useCallback(
    async ({ spaceId, ruleIds }: ReorderRulesProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      if (!ruleIds || ruleIds.length === 0) {
        throw new SublayError("Please pass at least one ruleId");
      }

      const response = await axios.post<{ data: Rule[] }>(
        `/${projectId}/spaces/${spaceId}/rules/reorder`,
        { ruleIds }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return reorderRules;
}

export default useReorderRules;
