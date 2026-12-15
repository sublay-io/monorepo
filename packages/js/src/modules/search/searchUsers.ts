import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { User } from "../../interfaces/User";

export interface SearchUsersProps {
  query: string;
  /** `"files"` adds the file records to the response: each user's `avatarFile` and `bannerFile`. */
  include?: FilesIncludeParam;
  limit?: number;
}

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
