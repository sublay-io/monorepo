import { SublayHttpClient } from "../../core/client";
import {
  Event,
  EventType,
  EventUpdateIncludeParam,
  EventVisibility,
} from "../../interfaces/Event";
import {
  appendFields,
  appendImageSlot,
  appendListUploads,
  hasListUploads,
  nullsAsBlank,
  type FileListUpload,
  type ImageListUpload,
  type ImageSlotUpload,
} from "../../core/formData";

export interface UpdateEventProps {
  eventId: string;
  title?: string;
  /** `null` (or an empty string) clears it. */
  description?: string | null;
  /*
   * Times and dates (each kind edits its own pair):
   *   - a timed event edits `startTime`, `endTime` and `timezone` (which
   *     can't be cleared); `endTime` stays after `startTime`;
   *   - an all-day event edits `startDate`, `endDate` and `timezone`
   *     (`null` makes it floating);
   *   - sending the other kind's full pair switches the kind and clears the
   *     old pair (switching to timed needs a `timezone`, sent or already
   *     stored). `null` on a pair is only accepted alongside the full other
   *     pair.
   */
  startTime?: string | Date | null; // ISO datetime string, or a Date
  endTime?: string | Date | null; // ISO datetime string, or a Date
  startDate?: string | null; // YYYY-MM-DD
  endDate?: string | null; // YYYY-MM-DD, the event's last day
  /**
   * An IANA timezone name. `null` (or an empty string) clears it on an
   * all-day event (floating); a timed event's timezone can't be cleared.
   */
  timezone?: string | null;
  type?: EventType;
  /**
   * `null` (or an empty string) clears it. An online or hybrid event needs a
   * `url`.
   */
  url?: string | null;
  /** `null` (or an empty string) clears it. */
  venueName?: string | null;
  /**
   * `null` (or an empty string) clears it. A physical or hybrid event needs an
   * `address` or a `location`.
   */
  address?: string | null;
  /** `null` clears it. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  visibility?: EventVisibility;
  /** The most people who can RSVP `going`. `null` clears it (no limit). */
  capacity?: number | null;
  allowMaybe?: boolean;
  guestListVisible?: boolean;
  metadata?: Record<string, any>;
  /**
   * A new cover image, replacing the current one. When present the request
   * is sent as `multipart/form-data`. Requires the `files-images` bundle.
   */
  coverFile?: ImageSlotUpload;
  /**
   * Images APPENDED to the event's files.
   * Each carries its bytes and, for raw bytes, a `filename` and `mimeType`.
   * When present the request is sent as `multipart/form-data`. Requires the
   * `files-images` bundle.
   */
  images?: ImageListUpload;
  /**
   * Files APPENDED to the event's files, stored as uploaded. When
   * present the request is sent as `multipart/form-data`. Requires the
   * `files-images` bundle.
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
  /**
   * Ids of the event's files to remove: its images and/or the current cover
   * (`coverImageId`; removing it clears the cover). Each must be one of this
   * event's files, or the whole update is refused. Works with or without
   * uploads in the same request.
   */
  removeFileIds?: string[];
  /**
   * What the response adds: `"files"`, the event's files as they now are
   * (cover first) and its owner's `avatarFile`. Without it the
   * response has no `files`, even after an upload or removal.
   */
  include?: EventUpdateIncludeParam;
  /**
   * The event host this request acts as. It has exactly that user's powers
   * on the event and is recorded as theirs. Required.
   */
  actingUserId: string;
}

/**
 * Edits an event. Hosts only (403 `event/forbidden`), and on an event in a
 * space only while they are active members of it and not banned in it or a
 * space above it (403 `event/not-space-member`). The space's admins and
 * moderators can't edit events they don't host.
 */
export async function updateEvent(
  client: SublayHttpClient,
  data: UpdateEventProps
): Promise<Event> {
  const { eventId, coverFile, images, files, ...body } = data;
  const path = `/events/${eventId}`;

  if (coverFile || hasListUploads({ images, files })) {
    const formData = new FormData();
    // `include` as one comma-separated field. A `null` field goes as `""`,
    // which the server reads as "no value".
    const { include, ...fields } = body;
    appendFields(formData, {
      ...nullsAsBlank(fields),
      include: Array.isArray(include) ? include.join(",") : include,
    });
    if (coverFile) appendImageSlot(formData, "coverFile", coverFile, "cover");
    appendListUploads(formData, { images, files });
    const response = await client.projectInstance.patch<Event>(path, formData);
    return response.data;
  }

  const response = await client.projectInstance.patch<Event>(path, body);
  return response.data;
}
