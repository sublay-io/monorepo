import { SublayHttpClient } from "../../core/client";
import { ReorderRulesResponse } from "../../interfaces/Rule";

export interface ReorderRulesProps {
  spaceId: string;
  ruleIds: string[];
}

export async function reorderRules(
  client: SublayHttpClient,
  data: ReorderRulesProps
): Promise<ReorderRulesResponse> {
  const { spaceId, ruleIds } = data;
  const response = await client.projectInstance.post<ReorderRulesResponse>(
    `/spaces/${spaceId}/rules/reorder`,
    { ruleIds }
  );
  return response.data;
}
