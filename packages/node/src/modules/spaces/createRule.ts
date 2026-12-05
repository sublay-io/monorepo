import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/formData";
import { Rule } from "../../interfaces/Rule";

export interface CreateRuleProps {
  spaceId: string;
  title: string;
  description?: string | null;
  /**
   * The user this request acts as. The request has exactly that user's
   * permissions in the space and is recorded as theirs. Required.
   */
  actingUserId: string;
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
