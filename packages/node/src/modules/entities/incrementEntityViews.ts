import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { EntityRecord } from "../../interfaces/Entity";
import type { File } from "../../interfaces/File";

export interface IncrementEntityViewsProps {
  entityId: string;
  count?: number;
  /** `"files"` adds the file records to the response: the entity's own files. */
  include?: FilesIncludeParam;
}

export async function incrementEntityViews(
  client: SublayHttpClient,
  data: IncrementEntityViewsProps
): Promise<EntityRecord & { files?: File[] }> {
  const { entityId, ...body } = data;
  const path = `/entities/${entityId}/increment-views`;
  // `count` is a JSON integer in the body (default 1 when omitted). The server
  // returns the stored entity record only (no computed fields), plus its
  // `files` with `include: "files"`.
  const response = await client.projectInstance.post<EntityRecord & { files?: File[] }>(path, body);
  return response.data;
}
