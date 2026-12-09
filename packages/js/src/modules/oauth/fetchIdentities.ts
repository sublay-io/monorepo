import { SublayHttpClient } from "../../core/client";
import { FetchIdentitiesResponse } from "../../interfaces/OAuthIdentity";

/** List the current user's linked OAuth identities (authenticated). */
export async function fetchIdentities(
  client: SublayHttpClient
): Promise<FetchIdentitiesResponse> {
  const response = await client.projectInstance.get<FetchIdentitiesResponse>(
    "/oauth/identities"
  );
  return response.data;
}
