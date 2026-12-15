import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { User } from "../../interfaces/User";

export interface SearchUsersProps {
  query: string;
  /** `"files"` adds the file records to the response: each user's `avatarFile` and `bannerFile`. */
  include?: FilesIncludeParam;
  /**
   * The user to search as. Required: AI needs a named user, and the search
   * counts against that user's AI limits. The response is exactly what their
   * own access token would get, with their block rules applied.
   */
  actingUserId: string;
  limit?: number;
}

/** One search hit, most similar first. */
export interface UserSearchResult {
  similarity: number;
  record: User;
}

export interface SearchUsersResponse {
  data: UserSearchResult[];
}

export async function searchUsers(
  client: SublayHttpClient,
  data: SearchUsersProps
): Promise<SearchUsersResponse> {
  const response = await client.projectInstance.post<SearchUsersResponse>(
    "/search/users",
    data
  );
  return response.data;
}
