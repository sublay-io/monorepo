import { useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Event, EventType, EventVisibility } from "../../interfaces/models/Event";
import { toIsoString } from "../../utils/dates";
import {
  appendFields,
  appendFileList,
  appendImageList,
  appendImageSlot,
  hasListFiles,
  includeField,
  updateIncludeFor,
  withoutNulls,
  type FileListUpload,
  type ImageListUpload,
  type ImageSlotUpload,
} from "../../utils/uploads";
import { SublayError } from "../../errors/SublayError";
import type { FilesIncludeParam } from "../../interfaces/models/File";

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
   * The cover image. Its file is returned in the event's `files`, and
   * `coverImageId` points at it. Requires the files-images bundle.
   */
  coverFile?: ImageSlotUpload;
  /** Images in the event's files. Requires the files-images bundle. */
  images?: ImageListUpload;
  /** Files in the event's files, stored as uploaded. Requires the files-images bundle. */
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
   * `"files"` adds the event's own `files` and its owner's `avatarFile` to
   * the response. Always sent when the create uploads a cover, images or
   * files, so the created event comes back with them.
   */
  include?: FilesIncludeParam;
}

function useCreateEvent(): (props: CreateEventProps) => Promise<Event> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const createEvent = useCallback(
    async (props: CreateEventProps) => {
      const {
        title,
        description,
        startTime,
        endTime,
        startDate,
        endDate,
        timezone,
        type,
        url,
        venueName,
        address,
        location,
        spaceId,
        visibility,
        capacity,
        allowMaybe,
        guestListVisible,
        hostIds,
        metadata,
        coverFile,
        images,
        files,
        pathParts,
        include: includeProp,
      } = props;

      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const hasCover = !!coverFile && !!coverFile.file;
      const hasImages = hasListFiles(images);
      const hasFiles = hasListFiles(files);
      const include = updateIncludeFor(includeProp, hasCover || hasImages || hasFiles);

      // On a create a `null` field means the same as leaving it out.
      const fields = withoutNulls({
        title,
        description,
        startTime: startTime == null ? startTime : toIsoString(startTime),
        endTime: endTime == null ? endTime : toIsoString(endTime),
        startDate,
        endDate,
        timezone,
        type,
        url,
        venueName,
        address,
        location,
        spaceId,
        visibility,
        capacity,
        allowMaybe,
        guestListVisible,
        hostIds,
        metadata,
        pathParts,
      });

      if (hasCover || hasImages || hasFiles) {
        // Multipart path. Field names mirror the server route: `coverFile`,
        // `images`, `files`. Every other field as text (objects and arrays as
        // JSON).
        const formData = new FormData();
        appendFields(formData, fields);

        if (hasCover) appendImageSlot(formData, "coverFile", coverFile!);

        if (hasImages) appendImageList(formData, images!);
        if (hasFiles) appendFileList(formData, files!);
        if (include !== undefined) formData.append("include", includeField(include));

        const response = await axios.post<Event>(
          `/${projectId}/events`,
          formData,
          { headers: { "Content-Type": "multipart/form-data" } }
        );

        return response.data as Event;
      }

      // JSON path.
      const response = await axios.post<Event>(
        `/${projectId}/events`,
        include === undefined ? fields : { ...fields, include }
      );

      return response.data as Event;
    },
    [projectId, axios]
  );

  return createEvent;
}

export default useCreateEvent;
