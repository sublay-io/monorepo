import type { ImageOptions } from "../interfaces/ImageProcessing";

/**
 * Helpers for building `multipart/form-data` request bodies. Shared by every
 * upload site (storage, chat messages, user avatar/banner) so they encode
 * fields identically: object/array values are JSON-stringified (the server
 * re-parses them), a `Date` goes as its ISO string, scalars are coerced to
 * strings, and `undefined` is skipped.
 *
 * Do NOT set the request's `Content-Type` manually for these bodies — axios sets
 * it to `undefined` for a `FormData` instance so the browser writes the
 * multipart boundary itself.
 */

/**
 * Append a single field: skip `undefined`, send a `Date` as its ISO string,
 * JSON-stringify objects/arrays.
 */
export function appendField(form: FormData, key: string, value: unknown): void {
  if (value === undefined) return;
  form.append(
    key,
    value instanceof Date
      ? value.toISOString()
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value)
  );
}

/** Append every own field of `fields` via {@link appendField}. */
export function appendFields(
  form: FormData,
  fields: Record<string, unknown>
): void {
  for (const [key, value] of Object.entries(fields)) {
    appendField(form, key, value);
  }
}

/**
 * Append a file part under `field`. The multipart filename is, in order of
 * precedence: an explicit `filename`, the `File`'s own name, then `fallback`.
 */
export function appendFile(
  form: FormData,
  field: string,
  file: Blob | File,
  opts?: { filename?: string; fallback?: string }
): void {
  const name =
    opts?.filename ??
    (file instanceof File && file.name ? file.name : undefined) ??
    opts?.fallback ??
    "upload";
  form.append(field, file, name);
}

/**
 * Inputs that steer a request rather than set a stored value. The "no value"
 * rules don't cover them, and on the server `null` there is not the same as
 * leaving it out (`actingUserId: null` is a 400, never "act as the app"), so
 * {@link withoutNulls} sends them as given, `null` included.
 */
const KEPT_AS_GIVEN = new Set([
  "actingUserId",
  "include",
  "spaceReputationId",
  "spaceReputationDescendants",
  "emailVerification",
]);

/**
 * On a create, a `null` field means the same as leaving it out, so every
 * create, JSON or multipart, leaves its `null` fields out. The inputs in
 * `KEPT_AS_GIVEN` (`actingUserId` and the like), and any field named in
 * `keep` (a route where `null` isn't the same as leaving it out), are sent as
 * given.
 */
export function withoutNulls<T extends object>(
  fields: T,
  keep: readonly string[] = []
): T {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key, value]) =>
        value !== null || KEPT_AS_GIVEN.has(key) || keep.includes(key)
    )
  ) as T;
}

/**
 * On an update that carries a file, every field travels as text, so `null`
 * can't be sent as such (it would arrive as the text "null"). The server reads
 * a blank field as "no value", the same as `null`, so each `null` field is
 * sent as `""`: `null` clears the field, with or without a file.
 */
export function nullsAsBlank(
  fields: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, value === null ? "" : value]),
  );
}

/**
 * A list of images (`images`): the files plus the processing options applied
 * to every one (`mode` is required).
 */
export interface ImageListUpload {
  files: (Blob | File)[];
  /** Image-processing config (must include `mode`) — see {@link ImageOptions}. */
  options: ImageOptions;
}

/**
 * A list of files stored as uploaded (`files`), with optional options
 * (`pathParts`, the folder they are stored under).
 */
export interface FileListUpload {
  files: (Blob | File)[];
  options?: {
    pathParts?: string[];
  };
}

/** The list uploads a request carries, or `undefined` for none. */
export interface ListUploads {
  images?: ImageListUpload;
  files?: FileListUpload;
}

/** Whether `lists` has any file to send (empty lists send nothing). */
export function hasListUploads(lists: ListUploads): boolean {
  return (
    (!!lists.images && lists.images.files.length > 0) ||
    (!!lists.files && lists.files.files.length > 0)
  );
}

/**
 * Appends a record's list uploads: images as `images` plus `images.options`,
 * raw files as `files` plus (when given) `files.options`, the options as JSON
 * strings. Empty lists are left out.
 */
export function appendListUploads(form: FormData, lists: ListUploads): void {
  const { images, files } = lists;
  if (images && images.files.length > 0) {
    images.files.forEach((file) =>
      appendFile(form, "images", file, { fallback: "image" })
    );
    appendField(form, "images.options", images.options);
  }
  if (files && files.files.length > 0) {
    files.files.forEach((file) =>
      appendFile(form, "files", file, { fallback: "file" })
    );
    appendField(form, "files.options", files.options);
  }
}
