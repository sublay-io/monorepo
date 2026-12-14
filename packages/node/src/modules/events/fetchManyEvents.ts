import { serializeInclude } from "../../core/includeParam";
import { SublayHttpClient } from "../../core/client";
import {
  Event,
  EventType,
  EventStatus,
  EventIncludeParam,
  RsvpStatus,
} from "../../interfaces/Event";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { flagParam } from "../../core/filterParams";

export interface EventTextFilters {
  /** `true`: only events with a title; `false`: only events without one. */
  hasTitle?: boolean;
  includes?: string | string[];
  doesNotInclude?: string | string[];
}

export interface EventDescriptionFilters {
  /** `true`: only events with a description; `false`: only events without one. */
  hasDescription?: boolean;
  includes?: string | string[];
  doesNotInclude?: string | string[];
}

export interface EventLocationFilters {
  latitude: string;
  longitude: string;
  radius: string;
}

export interface FetchManyEventsProps {
  /**
   * The viewer's IANA timezone name, required, e.g.
   * `Intl.DateTimeFormat().resolvedOptions().timeZone`. All-day events' days,
   * the time window, `startsAfter` / `startsBefore` and the sort are
   * computed for this viewer.
   */
  timezone: string;

  // Pagination
  page?: number;
  limit?: number; // 1 to 100; over 100 is a 400, never clamped

  // Sorting
  sortBy?: "startTime" | "going";
  sortDir?: "asc" | "desc";

  // Time filtering: derived window OR explicit range
  /**
   * Left out: events that haven't ended, i.e. upcoming or ongoing. `"any"`:
   * every event, past ones included. `startsAfter` / `startsBefore` narrow
   * the window; finished events need `"past"` or `"any"`.
   */
  timeWindow?: "upcoming" | "ongoing" | "past" | "any";
  startsAfter?: string | Date; // ISO datetime string, or a Date
  startsBefore?: string | Date; // ISO datetime string, or a Date

  // Scope / attribute filters
  /** Only this space's events, or `"none"` for events not in any space. Left out: every event. */
  spaceId?: string | "none";
  hostId?: string;
  type?: EventType;
  status?: EventStatus; // defaults to "active" server-side

  /**
   * RSVP statuses the requester RSVP'd with, e.g. `["going", "maybe"]`.
   * Requires `actingUserId` to be set.
   */
  myRsvp?: RsvpStatus | RsvpStatus[];

  // Geo proximity
  locationFilters?: EventLocationFilters;

  // Free-text filters
  titleFilters?: EventTextFilters;
  descriptionFilters?: EventDescriptionFilters;

  /** Associations to expand: `user`, `space`, `files`, `userRsvp`. */
  include?: EventIncludeParam;
  /**
   * List as this user (service key only): exactly what their own access token
   * would get (event visibility, the `myRsvp` filter, `userRsvp`). Omit it for
   * the anonymous view (public events only).
   */
  actingUserId?: string;
}

export async function fetchManyEvents(
  client: SublayHttpClient,
  data: FetchManyEventsProps
): Promise<PaginatedResponse<Event>> {
  const response = await client.projectInstance.get<PaginatedResponse<Event>>(
    `/events`,
    {
      params: {
        ...data,
        startsAfter:
          data.startsAfter instanceof Date
            ? data.startsAfter.toISOString()
            : data.startsAfter,
        startsBefore:
          data.startsBefore instanceof Date
            ? data.startsBefore.toISOString()
            : data.startsBefore,
        // The filter flags go out as the "true" / "false" the API takes.
        titleFilters: data.titleFilters && {
          ...data.titleFilters,
          hasTitle: flagParam(data.titleFilters.hasTitle),
        },
        descriptionFilters: data.descriptionFilters && {
          ...data.descriptionFilters,
          hasDescription: flagParam(data.descriptionFilters.hasDescription),
        },
        // One comma-separated value, like `include`.
        myRsvp: serializeInclude(data.myRsvp),
        include: serializeInclude(data.include),
      },
    }
  );
  return response.data;
}
