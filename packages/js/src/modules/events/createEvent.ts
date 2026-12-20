import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Event, EventType, EventVisibility } from "../../interfaces/Event";
import type { ImageSlotUpload } from "../../interfaces/ImageProcessing";
import {
  appendFields,
  appendFile,
  appendListUploads,
  hasListUploads,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
} from "../../core/multipart";

/**
 * A timed event: it starts and ends at moments, in a timezone. `endTime` is
 * after `startTime`.
 */
export interface CreateTimedEventTimes {
  startTime: string | Date; // ISO datetime string, or a Date
  endTime: string | Date; // ISO datetime string, or a Date
  /** An IANA timezone name, e.g. `"Europe/London"`. Required on a timed event. */
  timezone: string;
  startDate?: never;
  endDate?: never;
}

/**
 * An all-day event: it covers whole days, from `startDate` to `endDate` (the
 * last day; the same date for a one-day event).
 */
export interface CreateAllDayEventTimes {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, on or after startDate
  /**
   * An IANA timezone name: the event's days are that place's days. `null`,
   * an empty string or left out: floating, its days are each viewer's own.
   */
  timezone?: string | null;
  startTime?: never;
  endTime?: never;
}

/** A timed event (`startTime`, `endTime`, `timezone`) or an all-day one (`startDate`, `endDate`). */
export type CreateEventProps = CreateEventBaseProps &
  (CreateTimedEventTimes | CreateAllDayEventTimes);

interface CreateEventBaseProps {
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  title: string;
  /** `null` (or an empty string) for none. */
  description?: string | null;
  type: EventType;
  /**
   * `null` (or an empty string) for none. An online or hybrid event needs a
   * `url`.
   */
  url?: string | null;
  /** `null` (or an empty string) for none. */
  venueName?: string | null;
  /**
   * `null` (or an empty string) for none. A physical or hybrid event needs an
   * `address` or a `location`.
   */
  address?: string | null;
  /** `null` for none. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  /**
   * Set at creation only. Leave it out or pass `null` for none; an empty
   * string is refused.
   */
  spaceId?: string | null;
  visibility?: EventVisibility; // defaults to "public" server-side
  /** The most people who can RSVP `going`. `null` for no limit. */
  capacity?: number | null;
  allowMaybe?: boolean;
  guestListVisible?: boolean;
  /** Additional host user IDs (the logged-in user is auto-added as a host). */
  hostIds?: string[];
  metadata?: Record<string, any>;
  /**
   * The cover image (one image). When present the request is sent as
   * `multipart/form-data`. Its file is returned in the event's `files`, and
   * `coverImageId` points at it. Requires the `files-images` bundle.
   */
  coverFile?: ImageSlotUpload;
  /**
   * Images in the event's files. When present the request is sent as
   * `multipart/form-data`.
   * Requires the `files-images` bundle.
   */
  images?: ImageListUpload;
  /**
   * Files in the event's files, stored as uploaded. When present the request
   * is sent as `multipart/form-data`. Requires the `files-images` bundle.
   */
  files?: FileListUpload;
  /**
   * The sub-folder the uploaded files go in, under the project's base folder
   * for this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
}

export async function createEvent(
  client: SublayHttpClient,
  data: CreateEventProps
): Promise<Event> {
  const { coverFile, images, files, ...fields } = data;
  // On a create a `null` field means the same as leaving it out.
  const body = withoutNulls(fields);

  const hasCover = !!coverFile;

  if (hasCover || hasListUploads({ images, files })) {
    const formData = new FormData();

    // Files go under `coverFile` / `images` / `files`. Object fields
    // (location/hostIds/metadata/pathParts) and booleans are stringified by
    // appendFields; the server coerces them back.
    if (coverFile) {
      appendFile(formData, "coverFile", coverFile.file, { fallback: "cover" });
    }
    appendListUploads(formData, { images, files });

    appendFields(formData, body);

    const response = await client.projectInstance.post<Event>(
      "/events",
      formData
    );
    return response.data;
  }

  const response = await client.projectInstance.post<Event>("/events", body);
  return response.data;
}
