import { SublayHttpClient } from "../../core/client";

export interface IncrementEntityViewsProps {
  entityId: string;
  count?: number;
}

export async function incrementEntityViews(
  client: SublayHttpClient,
  data: IncrementEntityViewsProps
): Promise<void> {
  const { entityId, ...body } = data;
  const path = `/entities/${entityId}/increment-views`;
  // `count` is a JSON integer in the body (default 1 when omitted). The
  // server answers 204 with no body; fetch the entity for the new count.
  await client.projectInstance.post(path, body);
}
