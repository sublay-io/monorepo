import type { UploadImageOptions } from "../interfaces/models/Image";

/** A file picked in React Native / Expo: a local `uri` plus its name and type. */
export interface NativeUploadFile {
  uri: string;
  name: string;
  type?: string;
}

/** A file to upload: a browser `File` or `Blob`, or a React Native file. */
export type UploadFileInput = File | Blob | NativeUploadFile;

/**
 * One image for a single-image field (`avatarFile`, `bannerFile`): the file
 * plus the processing options the server needs (`mode` is required).
 */
export interface ImageSlotUpload {
  file: UploadFileInput;
  options: UploadImageOptions;
}

function isBlob(file: UploadFileInput): file is Blob {
  return typeof Blob !== "undefined" && file instanceof Blob;
}

/**
 * A list of images (`images`): the files plus the processing options the
 * server needs with them (`mode` is required), applied to every image.
 */
export interface ImageListUpload {
  files: UploadFileInput[];
  options: UploadImageOptions;
}

/**
 * A list of files stored as uploaded (`files`), with optional options
 * (`pathParts`, the folder they are stored under).
 */
export interface FileListUpload {
  files: UploadFileInput[];
  options?: {
    pathParts?: string[];
  };
}

/**
 * Appends a file under `field`, as the platform's FormData expects it. A
 * React Native file without a `type` goes as `nativeDefaultType`.
 */
export function appendUploadFile(
  formData: FormData,
  field: string,
  file: UploadFileInput,
  nativeDefaultType = "image/jpeg",
): void {
  if (isBlob(file)) {
    if (typeof File !== "undefined" && file instanceof File) {
      formData.append(field, file, file.name);
    } else {
      formData.append(field, file);
    }
    return;
  }
  // React Native's FormData takes `{ uri, name, type }` in place of a Blob.
  formData.append(field, {
    uri: file.uri,
    name: file.name,
    type: file.type || nativeDefaultType,
  } as any);
}

/** Appends a slot image as `<field>` plus its options as `<field>.options` (JSON). */
export function appendImageSlot(
  formData: FormData,
  field: string,
  upload: ImageSlotUpload,
): void {
  appendUploadFile(formData, field, upload.file);
  formData.append(`${field}.options`, JSON.stringify(upload.options));
}

/** Whether a list upload has files to send. */
export function hasListFiles(
  upload: ImageListUpload | FileListUpload | undefined,
): boolean {
  return !!upload && upload.files.length > 0;
}

/** Appends a list's images as `images` plus their options as `images.options` (JSON). */
export function appendImageList(
  formData: FormData,
  upload: ImageListUpload,
): void {
  for (const file of upload.files) appendUploadFile(formData, "images", file);
  formData.append("images.options", JSON.stringify(upload.options));
}

/**
 * Appends a list's raw files as `files` plus, when given, their options as
 * `files.options` (JSON).
 */
export function appendFileList(
  formData: FormData,
  upload: FileListUpload,
): void {
  for (const file of upload.files) {
    appendUploadFile(formData, "files", file, "application/octet-stream");
  }
  if (upload.options) {
    formData.append("files.options", JSON.stringify(upload.options));
  }
}

/**
 * The `include` an update sends. An empty one (`""`, `[]`, only commas) is
 * the same as none. When the update changes the record's files (an upload
 * or a removal), `"files"` is always in it, so the response carries the
 * record's files as they now are: added to the caller's values when they
 * left it out, or sent alone when they passed none. Otherwise the caller's
 * `include` goes as given.
 */
export function updateIncludeFor<T extends string>(
  include: T | T[] | undefined,
  changesFiles: boolean,
): T | T[] | undefined {
  const values = (include === undefined ? [] : Array.isArray(include) ? include : [include])
    .flatMap((part) => part.split(","))
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (values.length === 0) return changesFiles ? ("files" as T) : undefined;
  if (changesFiles && !values.some((value) => value.toLowerCase() === "files")) {
    return [...values, "files"] as T[];
  }
  return include;
}

/** An `include` as one multipart field (a comma-separated value). */
export function includeField(include: string | string[]): string {
  return Array.isArray(include) ? include.join(",") : include;
}

/**
 * Appends every field of a multipart body as text: a string as it is, a
 * `Date` as its ISO string, an object or array as JSON, anything else through
 * `String`. `undefined` is skipped. Pass the fields through `withoutNulls`
 * (create) or `nullsAsBlank` (update) first, so no `null` reaches it.
 */
export function appendFields(
  formData: FormData,
  fields: Record<string, unknown>,
): void {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    formData.append(
      key,
      value instanceof Date
        ? value.toISOString()
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value),
    );
  }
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
  keep: readonly string[] = [],
): T {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key, value]) =>
        value !== null || KEPT_AS_GIVEN.has(key) || keep.includes(key),
    ),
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
