import { SublayHttpClient } from "../../core/client";
import { FetchSpaceRulesResponse } from "../../interfaces/Rule";

export interface FetchSpaceRulesProps {
  spaceId: string;
  /**
   * Read as this user (service key only): exactly what their own access token
   * would get. Omit it for the anonymous view.
   */
  actingUserId?: string;
}

export async function fetchSpaceRules(
  client: SublayHttpClient,
  data: FetchSpaceRulesProps
): Promise<FetchSpaceRulesResponse> {
  const { spaceId, actingUserId } = data;
  const response = await client.projectInstance.get<FetchSpaceRulesResponse>(
    `/spaces/${spaceId}/rules`,
    { params: { actingUserId } }
  );
  return response.data;
}
