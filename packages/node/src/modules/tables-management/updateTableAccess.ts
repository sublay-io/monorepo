import { SublayHttpClient } from "../../core/client";
import {
  UpdateTableAccessProps,
  UpdateTableAccessResult,
} from "../../interfaces/Table";

/**
 * PATCH /db/tables/:tableName — change a custom table's access settings and
 * owned rows (service-key only). `tableName` is logical. Applied whole or not
 * at all; answers the `fetchTable` shape.
 */
export async function updateTableAccess(
  client: SublayHttpClient,
  data: UpdateTableAccessProps,
): Promise<UpdateTableAccessResult> {
  const { tableName, ...settings } = data;
  const response = await client.projectInstance.patch<UpdateTableAccessResult>(
    `/db/tables/${tableName}`,
    settings,
  );
  return response.data;
}
