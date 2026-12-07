import { SublayHttpClient } from "../core/client";
import { PaginatedResponse } from "./IPaginatedResponse";

/**
 * Custom-table types for the `/db` surface.
 *
 * Names mirror the server's `/db` contract exactly (page/limit/sortBy/sortDir/
 * filters/includeDeleted; the 10 filter operators; the 9 column types).
 */

export type DbFilterOperator =
  | "eq"
  | "ne"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "in"
  | "contains"
  | "like"
  | "isNull";

export interface DbFilter {
  column: string;
  operator: DbFilterOperator;
  value?: unknown;
}

export interface TableQuery {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  /** AND-combined filter clauses. Serialized to a JSON query param. */
  filters?: DbFilter[];
  /** Surface soft-deleted rows on a paranoid table. */
  includeDeleted?: boolean;
}

/** Shape every custom-table row shares (managed columns). */
export interface TableRow {
  id: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  [column: string]: unknown;
}

export type CustomColumnType =
  | "text"
  | "integer"
  | "float"
  | "boolean"
  | "timestamp"
  | "json"
  | "decimal"
  | "date"
  | "uuid";

export interface CustomColumnDefinition {
  columnName: string;
  dataType: CustomColumnType;
  nullable: boolean;
  defaultValue?: string | null;
}

/** Who can read a table's rows. */
export type ReadAccess = "service" | "owner" | "signedIn" | "public";

/** Who can insert rows into a table. */
export type InsertAccess = "service" | "signedIn" | "public";

/** Who can update, delete and restore a table's rows. */
export type ModifyAccess = "service" | "owner";

/** How an existing `userId` column is taken over when owned rows are turned on. */
export type AdoptExistingColumn = "keepValues" | "clearValues";

/** A table's access settings. */
export interface TableAccessSettings {
  /** The table is open to anyone until its three settings are chosen. */
  legacyOpen: boolean;
  readAccess: ReadAccess;
  insertAccess: InsertAccess;
  modifyAccess: ModifyAccess;
  /** Rows carry a `userId` author column. */
  ownedRows: boolean;
}

export interface CreateTableProps {
  /** Logical name — the server prepends `custom_`. */
  tableName: string;
  /** The table's own columns. Default none: the table has only its managed columns. */
  columns?: CustomColumnDefinition[];
  /** Emit createdAt/updatedAt. Default true. */
  timestamps?: boolean;
  /** Emit deletedAt (soft delete). Requires timestamps. Default false. */
  paranoid?: boolean;
  /** Default `"service"`. */
  readAccess?: ReadAccess;
  /** Default `"service"`. */
  insertAccess?: InsertAccess;
  /** Default `"service"`. */
  modifyAccess?: ModifyAccess;
  /** Add the `userId` author column. Default false. */
  ownedRows?: boolean;
}

/** What `createTable` returns: the logical name and the table's settings. */
export interface CreateTableResult extends TableAccessSettings {
  /** Logical name (no `custom_` prefix). */
  table: string;
}

export interface TableColumnDescription {
  name: string;
  /** `null` for a column type custom tables don't create. */
  dataType: CustomColumnType | null;
  nullable: boolean;
  defaultValue: string | null;
}

/** What `getTable` returns. */
export interface TableDescription extends TableAccessSettings {
  /** Logical name (no `custom_` prefix). */
  name: string;
  /** The table's own columns (the managed `id` and timestamps aren't listed). */
  columns: TableColumnDescription[];
  timestamps: boolean;
  paranoid: boolean;
}

export interface GetTableProps {
  /** Logical name (no `custom_` prefix). */
  tableName: string;
}

/** `updateTableAccess` input: the table plus the settings to change (each optional). */
export interface UpdateTableAccessProps {
  /** Logical name (no `custom_` prefix). */
  tableName: string;
  readAccess?: ReadAccess;
  insertAccess?: InsertAccess;
  modifyAccess?: ModifyAccess;
  ownedRows?: boolean;
  /** When turning owned rows on over an existing `userId` column. */
  adoptExistingColumn?: AdoptExistingColumn;
}

/** What `updateTableAccess` returns: the `getTable` shape. */
export interface UpdateTableAccessResult extends TableDescription {
  /** Present when owned rows were turned off (the column and its values are kept). */
  message?: string;
}

/** What `bulkCreate` returns: the inserted rows. */
export interface BulkCreateResult<T = TableRow> {
  data: T[];
}

export interface BulkDeleteResult {
  deletedCount: number;
  soft: boolean;
}

export interface BulkDeleteProps {
  rowIds?: string[];
  filters?: DbFilter[];
  force?: boolean;
}

/**
 * Per-table row-operations accessor returned by `client.table<T>(name)`.
 * A net-new callable-accessor pattern (the flat `bindModule` namespace can't
 * capture a per-call table name) — see `createTableAccessor`.
 */
export interface TableAccessor<T = TableRow> {
  find(query?: TableQuery): Promise<PaginatedResponse<T>>;
  findOne(rowId: string): Promise<T>;
  create(data: Partial<T> | Record<string, unknown>): Promise<T>;
  bulkCreate(
    rows: Array<Partial<T> | Record<string, unknown>>,
  ): Promise<BulkCreateResult<T>>;
  update(rowId: string, data: Partial<T> | Record<string, unknown>): Promise<T>;
  delete(rowId: string, opts?: { force?: boolean }): Promise<void>;
  bulkDelete(params: BulkDeleteProps): Promise<BulkDeleteResult>;
  restore(rowId: string): Promise<T>;
}

/** Factory type for the accessor (closes over client + table name). */
export type TableAccessorFactory = <T = TableRow>(
  client: SublayHttpClient,
  tableName: string,
) => TableAccessor<T>;
