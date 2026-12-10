import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Conversation } from "../../interfaces/Conversation";

export interface FetchSpaceConversationProps {
  spaceId: string;
  /** `"files"` adds the file records to the response: the conversation's `avatarFile`. */
  include?: FilesIncludeParam;
}

export async function fetchSpaceConversation(
  client: SublayHttpClient,
  data: FetchSpaceConversationProps
): Promise<Conversation> {
  const { spaceId, include } = data;
  const response = await client.projectInstance.get<Conversation>(
    `/spaces/${spaceId}/conversation`,
    { params: { include: serializeInclude(include) } }
  );
  return response.data;
}
