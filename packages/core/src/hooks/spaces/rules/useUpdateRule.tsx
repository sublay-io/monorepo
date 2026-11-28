import { useCallback } from "react";
import useProject from "../../projects/useProject";
import { Rule } from "../../../interfaces/models/Rule";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import { SublayError } from "../../../errors/SublayError";
import { refuseUpdateWrapper } from "../../../utils/refuseUpdateWrapper";

/**
 * The rule's space and id and, next to them, the changes. Fields left out are
 * kept as they are.
 */
export interface UpdateRuleProps {
  spaceId: string;
  ruleId: string;
  title?: string;
  description?: string | null;
}

function useUpdateRule(): (props: UpdateRuleProps) => Promise<Rule> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const updateRule = useCallback(
    async (props: UpdateRuleProps) => {
      refuseUpdateWrapper("useUpdateRule", props, "next to spaceId and ruleId");
      // The ids go in the path; the body is the changes alone.
      const { spaceId, ruleId, ...changes } = props;
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      if (!ruleId) {
        throw new SublayError("Please pass a ruleId");
      }

      const response = await axios.patch(
        `/${projectId}/spaces/${spaceId}/rules/${ruleId}`,
        changes
      );

      return response.data as Rule;
    },
    [projectId, axios]
  );

  return updateRule;
}

export default useUpdateRule;
