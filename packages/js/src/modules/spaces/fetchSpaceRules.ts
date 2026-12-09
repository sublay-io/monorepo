import { SublayHttpClient } from "../../core/client";
import { FetchSpaceRulesResponse } from "../../interfaces/Rule";

export interface FetchSpaceRulesProps {
  spaceId: string;
}

export async function fetchSpaceRules(
  client: SublayHttpClient,
  data: FetchSpaceRulesProps
): Promise<FetchSpaceRulesResponse> {
  const { spaceId } = data;
  const response = await client.projectInstance.get<FetchSpaceRulesResponse>(
    `/spaces/${spaceId}/rules`
  );
  return response.data;
}
