import { SublayHttpClient } from "../../core/client";
import { GetTableProps, TableDescription } from "../../interfaces/Table";

/**
 * GET /db/tables/:tableName — describe a custom table: its columns,
 * timestamps/paranoid and access settings (service-key only). `tableName` is
 * logical.
 */
export async function getTable(
  client: SublayHttpClient,
  data: GetTableProps,
): Promise<TableDescription> {
  const response = await client.projectInstance.get<TableDescription>(
    `/db/tables/${data.tableName}`,
  );
  return response.data;
}
