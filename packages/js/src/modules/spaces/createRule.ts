import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/multipart";
import { Rule } from "../../interfaces/Rule";

export interface CreateRuleProps {
  spaceId: string;
  title: string;
  description?: string | null;
}

export async function createRule(
  client: SublayHttpClient,
  data: CreateRuleProps
): Promise<Rule> {
  const { spaceId, ...body } = data;
  const response = await client.projectInstance.post<Rule>(
    `/spaces/${spaceId}/rules`,
    // On a create a `null` field means the same as leaving it out.
    withoutNulls(body)
  );
  return response.data;
}
