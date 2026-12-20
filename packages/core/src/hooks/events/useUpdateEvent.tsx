import { useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import {
  Event,
  EventType,
  EventUpdateIncludeParam,
  EventVisibility,
} from "../../interfaces/models/Event";
import { toIsoString } from "../../utils/dates";
import {
  appendFields,
  appendFileList,
  appendImageList,
  appendImageSlot,
  hasListFiles,
  includeField,
  nullsAsBlank,
  updateIncludeFor,
  type FileListUpload,
  type ImageListUpload,
  type ImageSlotUpload,
} from "../../utils/uploads";
import { SublayError } from "../../errors/SublayError";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";

/**
 * The event's id and, next to it, the changes. Fields left out are kept as
 * they are.
 */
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
   * Ids of the event's files to remove: list files and/or the current
   * cover (`coverImageId`; removing it clears the cover). Each must be one
   * of this event's files, or the whole update is refused. Works alone or
   * with `images` / `files` (append) and `coverFile` (replace).
   */
  removeFileIds?: string[];
  /** New cover image (one image) — REPLACES the existing cover. Sends multipart. */
  coverFile?: ImageSlotUpload;
  /** Images APPENDED to the event's files. Sends multipart. */
  images?: ImageListUpload;
  /** Files APPENDED to the event's files, stored as uploaded. Sends multipart. */
  files?: FileListUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * What the response adds: `"files"`, the event's files as they now are
   * (cover first) and the host's avatar and banner files. Defaults to
   * `"files"` when the update uploads or removes files; otherwise none.
   */
  include?: EventUpdateIncludeParam;
}

/**
 * Edits an event. Hosts only (403 `event/forbidden`), and on an event in a
 * space only while they are active members of it and not banned in it or a
 * space above it (403 `event/not-space-member`). The space's admins and
 * moderators can't edit events they don't host.
 */
function useUpdateEvent(): (props: UpdateEventProps) => Promise<Event> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const updateEvent = useCallback(
    async (props: UpdateEventProps) => {
      refuseUpdateWrapper("useUpdateEvent", props, "next to eventId");
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      // The id goes in the path and the files as multipart parts; everything
      // else is a field.
      const { eventId, coverFile, images, files, include: includeProp, ...fields } = props;

      const hasCover = !!coverFile && !!coverFile.file;
      const hasImages = hasListFiles(images);
      const hasFiles = hasListFiles(files);
      const include = updateIncludeFor(
        includeProp,
        hasCover || hasImages || hasFiles || (fields.removeFileIds?.length ?? 0) > 0,
      );

      if (hasCover || hasImages || hasFiles) {
        // Multipart path. Field names mirror the server PATCH route:
        // `coverFile`, `images`, `files`.
        const formData = new FormData();

        // Every field as text (dates as ISO strings, objects and arrays as
        // JSON). A `null` field goes as `""`, which the server reads as "no
        // value", the same as `null`.
        appendFields(formData, nullsAsBlank(fields));
        if (include !== undefined) formData.append("include", includeField(include));

        if (hasCover) appendImageSlot(formData, "coverFile", coverFile!);

        if (hasImages) appendImageList(formData, images!);
        if (hasFiles) appendFileList(formData, files!);

        const response = await axios.patch<Event>(
          `/${projectId}/events/${eventId}`,
          formData,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
        return response.data as Event;
      }

      const response = await axios.patch(`/${projectId}/events/${eventId}`, {
        ...fields,
        ...(include !== undefined && { include }),
        startTime: fields.startTime == null ? fields.startTime : toIsoString(fields.startTime),
        endTime: fields.endTime == null ? fields.endTime : toIsoString(fields.endTime),
      });

      return response.data as Event;
    },
    [projectId, axios]
  );

  return updateEvent;
}

export default useUpdateEvent;
