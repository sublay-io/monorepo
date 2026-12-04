import { useCallback } from "react";
import useProject from "../../projects/useProject";
import { Rule } from "../../../interfaces/models/Rule";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import { SublayError } from "../../../errors/SublayError";
import { withoutNulls } from "../../../utils/uploads";

export interface CreateRuleProps {
  spaceId: string;
  title: string;
  description?: string | null;
}

function useCreateRule(): (props: CreateRuleProps) => Promise<Rule> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const createRule = useCallback(
    async ({ spaceId, title, description }: CreateRuleProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      if (!title) {
        throw new SublayError("Rule title is required");
      }

      const response = await axios.post(
        `/${projectId}/spaces/${spaceId}/rules`,
        // Sent as given; on a create a `null` field means the same as
        // leaving it out.
        withoutNulls({ title, description })
      );

      return response.data as Rule;
    },
    [projectId, axios]
  );

  return createRule;
}

export default useCreateRule;
