/**
 * Shared `multipart/form-data` helpers for upload-bearing requests (storage
 * uploads, chat attachments, avatar/banner images). Content-Type is always
 * left to axios so the multipart boundary is set correctly — never hand-set it.
 */
import type { ImageOptions } from "../interfaces/ImageProcessing";

/**
 * A file to upload. Raw bytes carry no name or type, so pass them. Image fields take
 * JPEG, PNG, WebP, AVIF or TIFF; file fields take any file except programs,
 * scripts and Office files with macros (a `Uint8Array` without a `mimeType`
 * goes as `application/octet-stream`). A `Blob` keeps its own type.
 */
export interface UploadFile {
  file: Uint8Array | Blob;
  filename?: string;
  mimeType?: string;
}

/**
 * One image for a single-image field (`avatarFile`, `bannerFile`): the file
 * plus the processing options the server requires with it (`mode` included).
 */
export interface ImageSlotUpload extends UploadFile {
  options: ImageOptions;
}

/**
 * A list of images (`images`): the files plus the processing options applied
 * to every one (`mode` is required).
 */
export interface ImageListUpload {
  files: UploadFile[];
  options: ImageOptions;
}

/**
 * A list of files stored as uploaded (`files`), with optional options
 * (`pathParts`, the folder they are stored under).
 */
export interface FileListUpload {
  files: UploadFile[];
  options?: {
    pathParts?: string[];
  };
}

/** The list uploads a request carries. */
export interface ListUploads {
  images?: ImageListUpload;
  files?: FileListUpload;
}

/**
 * Wraps file bytes in a Blob so they can be appended to FormData. A Blob is
 * returned unchanged; a Uint8Array is wrapped with the given (or default) MIME type.
 */
export function toBlob(file: Uint8Array | Blob, mimeType?: string): Blob {
  // Cast needed because TypeScript's Blob constructor types are stricter than Node.js runtime allows
  return file instanceof Blob
    ? file
    : new Blob([file as unknown as BlobPart], {
        type: mimeType ?? "application/octet-stream",
      });
}

/** Appends file bytes under `field`, wrapping a Uint8Array in a Blob. */
export function appendFile(
  formData: FormData,
  field: string,
  file: Uint8Array | Blob,
  filename?: string,
  mimeType?: string
): void {
  formData.append(field, toBlob(file, mimeType), filename ?? "upload");
}

/**
 * Appends a slot image under `field` and its options as `<field>.options`
 * (a JSON string). Without a `filename`, the part is named `fallbackName`.
 */
export function appendImageSlot(
  formData: FormData,
  field: string,
  slot: ImageSlotUpload,
  fallbackName: string
): void {
  appendFile(formData, field, slot.file, slot.filename ?? fallbackName, slot.mimeType);
  formData.append(`${field}.options`, JSON.stringify(slot.options));
}

/**
 * Appends scalar/object fields to FormData. Objects and arrays are
 * JSON-stringified (the server parses them back), a `Date` goes as its ISO
 * string; `undefined` values are skipped.
 */
export function appendFields(
  formData: FormData,
  fields: Record<string, unknown>
): void {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    formData.append(
      key,
      value instanceof Date
        ? value.toISOString()
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value)
    );
  }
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
 * strings. Empty lists are left out. A part without a `filename` is named
 * `image` / `file`.
 */
export function appendListUploads(formData: FormData, lists: ListUploads): void {
  const { images, files } = lists;
  if (images && images.files.length > 0) {
    for (const f of images.files) {
      appendFile(formData, "images", f.file, f.filename ?? "image", f.mimeType);
    }
    formData.append("images.options", JSON.stringify(images.options));
  }
  if (files && files.files.length > 0) {
    for (const f of files.files) {
      appendFile(formData, "files", f.file, f.filename ?? "file", f.mimeType);
    }
    if (files.options) {
      formData.append("files.options", JSON.stringify(files.options));
    }
  }
}
