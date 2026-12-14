import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import {
  Event,
  EventIncludeParam,
  EventStatus,
  EventType,
  RsvpStatus,
} from "../../interfaces/models/Event";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import { toIsoString } from "../../utils/dates";
import { SublayError } from "../../errors/SublayError";
import { serializeBracketParams } from "../../utils/bracketParams";

export interface EventTitleFilters {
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
  latitude: string | number;
  longitude: string | number;
  radius: string | number;
}

/**
 * Every optional field also takes `null`, meaning "not set": it is left out of
 * the request, the same as leaving it out.
 */
export interface FetchManyEventsProps {
  /**
   * The viewer's IANA timezone name, required, e.g.
   * `Intl.DateTimeFormat().resolvedOptions().timeZone`. All-day events' days,
   * the time window, `startsAfter` / `startsBefore` and the sort are
   * computed for this viewer.
   */
  timezone: string;
  page?: number | null;
  limit?: number | null;
  sortBy?: "startTime" | "going" | null;
  sortDir?: "asc" | "desc" | null;
  /**
   * Left out: events that haven't ended, i.e. upcoming or ongoing. `"any"`:
   * every event, past ones included. `startsAfter` / `startsBefore` narrow
   * the window; finished events need `"past"` or `"any"`.
   */
  timeWindow?: "upcoming" | "ongoing" | "past" | "any" | null;
  startsAfter?: string | Date | null; // ISO datetime string, or a Date
  startsBefore?: string | Date | null; // ISO datetime string, or a Date
  /** Only this space's events, or `"none"` for events not in any space. Left out: every event. */
  spaceId?: string | "none" | null;
  hostId?: string | null;
  type?: EventType | null;
  status?: EventStatus | null;
  /** RSVP statuses the logged-in user RSVP'd with, e.g. ["going","maybe"]. */
  myRsvp?: RsvpStatus | RsvpStatus[] | null;
  locationFilters?: EventLocationFilters | null;
  titleFilters?: EventTitleFilters | null;
  descriptionFilters?: EventDescriptionFilters | null;
  /** Associations to expand: `user`, `space`, `files`, `userRsvp`. */
  include?: EventIncludeParam | null;
}

type RsvpStatusFilter = "going" | "maybe" | "not-going";

function useFetchManyEvents(): (
  props: FetchManyEventsProps
) => Promise<PaginatedResponse<Event>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchManyEvents = useCallback(
    async (props: FetchManyEventsProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const params: Record<string, any> = { timezone: props.timezone };

      if (props.page != null) params.page = props.page;
      if (props.limit != null) params.limit = props.limit;
      if (props.sortBy) params.sortBy = props.sortBy;
      if (props.sortDir) params.sortDir = props.sortDir;
      if (props.timeWindow) params.timeWindow = props.timeWindow;
      if (props.startsAfter) params.startsAfter = toIsoString(props.startsAfter);
      if (props.startsBefore) params.startsBefore = toIsoString(props.startsBefore);
      if (props.spaceId) params.spaceId = props.spaceId;
      if (props.hostId) params.hostId = props.hostId;
      if (props.type) params.type = props.type;
      if (props.status) params.status = props.status;
      if (props.myRsvp) {
        params.myRsvp = Array.isArray(props.myRsvp)
          ? props.myRsvp.join(",")
          : props.myRsvp;
      }
      if (props.include) {
        params.include = Array.isArray(props.include)
          ? props.include.join(",")
          : props.include;
      }

      if (props.locationFilters) {
        Object.assign(params, serializeBracketParams(props.locationFilters, "locationFilters"));
      }
      if (props.titleFilters) {
        Object.assign(params, serializeBracketParams(props.titleFilters, "titleFilters"));
      }
      if (props.descriptionFilters) {
        Object.assign(
          params,
          serializeBracketParams(props.descriptionFilters, "descriptionFilters")
        );
      }

      const response = await axios.get<PaginatedResponse<Event>>(
        `/${projectId}/events`,
        { params }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchManyEvents;
}

export default useFetchManyEvents;
