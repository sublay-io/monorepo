import { UserSummary } from "./User";
import { SpaceSummary } from "./Space";
import { File } from "./File";

export type EventType = "online" | "physical" | "hybrid";
export type EventVisibility = "public" | "members" | "invite";
export type EventStatus = "active" | "cancelled";
export type RsvpStatus = "going" | "maybe" | "not-going";

export interface RsvpCounts {
  going: number;
  maybe: number;
  "not-going": number;
}

export interface Event {
  id: string;
  shortId: string;
  userId: string | null; // the event's owner (its creator); null after the owner's account is deleted
  user?: UserSummary | null; // Populated when include contains "user" (a user summary)
  title: string;
  description: string | null;
  /**
   * An event is timed or all-day, told apart by which pair is set. Timed:
   * `startTime` + `endTime` (ISO datetimes), dates null. All-day:
   * `startDate` + `endDate` (`YYYY-MM-DD`, `endDate` = the last day), times
   * null. Every event has an end.
   */
  startTime: string | null;
  endTime: string | null;
  /** An all-day event's first day (`YYYY-MM-DD`); null on a timed event. */
  startDate: string | null;
  /** An all-day event's last day (`YYYY-MM-DD`); null on a timed event. */
  endDate: string | null;
  /**
   * An IANA timezone name. Always set on timed events created or switched
   * through v8; may be empty or free text on events written by other API
   * versions. On an all-day event: set = its days are that place's days;
   * null = floating (its days are each viewer's own).
   */
  timezone: string | null;
  type: EventType;
  url: string | null;
  venueName: string | null;
  address: string | null;
  location: {
    type: "Point";
    coordinates: [number, number]; // [longitude, latitude]
  } | null;
  spaceId: string | null; // soft reference — no enforced cross-bundle FK
  space?: SpaceSummary | null; // Populated when include contains "space" (a space summary)
  visibility: EventVisibility;
  status: EventStatus;
  allowMaybe: boolean;
  guestListVisible: boolean;
  capacity: number | null;
  hostIds: string[]; // always includes the owner
  coverImageId: string | null;
  files?: File[]; // Present only when include contains "files" (`[]` without the files-images bundle)
  rsvpCounts: RsvpCounts;
  userRsvp: RsvpStatus | null; // The viewer's RSVP; null unless include contains "userRsvp" and there is a viewer
  metadata: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface EventRsvp {
  id: string;
  eventId: string;
  userId: string;
  user?: UserSummary | null; // A user summary, on guest-list reads (its `avatarFile` with include "files")
  status: RsvpStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * What cancelling an event returns: the full event, or `{ id, status }` when
 * the caller can't see the event (e.g. its owner, without active membership
 * of its space).
 */
export type CancelEventResponse = Event | { id: string; status: "cancelled" };

/**
 * What withdrawing an RSVP returns: the full event, or `{ id, userRsvp }`
 * when the caller can no longer see the event.
 */
export type WithdrawRsvpResponse = Event | { id: string; userRsvp: null };

/**
 * What removing a host returns: the full event, or `{ id }` when the caller
 * stepped down from an event they can no longer see.
 */
export type RemoveHostResponse = Event | { id: string };

export interface EventInvite {
  id: string;
  eventId: string;
  userId: string;
  user?: UserSummary | null; // A user summary, on invitee-list reads (its `avatarFile` with include "files")
  invitedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** `include` values the event fetches (single and list) accept. */
export type EventInclude = "user" | "space" | "files" | "userRsvp";
export type EventIncludeArray = EventInclude[];
export type EventIncludeParam = EventInclude | EventIncludeArray;

/**
 * `include` values the event update accepts (in its body): `"files"` adds
 * the event's files (cover first) and its owner's avatar to the response.
 */
export type EventUpdateInclude = "files";
export type EventUpdateIncludeArray = EventUpdateInclude[];
export type EventUpdateIncludeParam = EventUpdateInclude | EventUpdateIncludeArray;
