import { SublayHttpClient } from "../../core/client";
import { CreateTableProps, CreateTableResult } from "../../interfaces/Table";

/**
 * POST /db/tables — create a custom table (service-key only). The body carries
 * the **logical** name; the server prepends `custom_`. Answers the logical
 * name and the table's access settings.
 */
export async function createTable(
  client: SublayHttpClient,
  data: CreateTableProps,
): Promise<CreateTableResult> {
  const response = await client.projectInstance.post<CreateTableResult>(
    `/db/tables`,
    data,
  );
  return response.data;
}
