import { useCallback, useEffect, useRef, useState } from "react";
import { useStableObject } from "../useStableObject";

import useFetchEvent from "./useFetchEvent";
import useUpdateEvent, { UpdateEventProps } from "./useUpdateEvent";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";
import useDeleteEvent from "./useDeleteEvent";
import useCancelEvent from "./useCancelEvent";
import useSetRsvp from "./useSetRsvp";
import useWithdrawRsvp from "./useWithdrawRsvp";

import {
  CancelEventResponse,
  Event,
  EventInclude,
  EventIncludeParam,
  RsvpStatus,
  WithdrawRsvpResponse,
} from "../../interfaces/models/Event";
import { handleError } from "../../utils/handleError";
import { toSublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";
import { keepHeldAvatar } from "../../utils/heldAvatar";

// A short body (`{ id, status }`, `{ id, userRsvp }`) answers a caller who
// can no longer see the event; a full event always carries its `shortId`.
function isFullEvent(
  body: Event | CancelEventResponse | WithdrawRsvpResponse
): body is Event {
  return "shortId" in body;
}

// Mutation responses carry `user` (a user summary) and `userRsvp`, and
// `files` with the owner's `avatarFile` only when they asked with
// `include: "files"`, which useUpdateEvent does whenever it changes the
// event's files. So they're merged onto the current event rather than
// replacing it: what a response leaves out (`space`, and `files` when not
// asked for) stays as the hook fetched it, and what it carries replaces the
// old value. `user` is merged one level deep (a `spaceReputation` the
// response lacks is kept), and the owner's held `avatarFile` is kept only
// while it is still their avatar (`keepHeldAvatar`).
function mergeEventResponse(
  current: Event | null | undefined,
  response: Event
): Event {
  if (!current || current.id !== response.id) return response;
  const merged: Event = { ...current, ...response };
  if (current.user && response.user) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { avatarFile: _held, ...heldRest } = current.user;
    merged.user =
      keepHeldAvatar({ ...heldRest, ...response.user }, current.user) ?? null;
  }
  return merged;
}

// The refusal of an action called before the event loaded.
function notLoaded(action: string) {
  return sdkError(
    SDK_ERROR_CODES.notLoaded,
    `[Sublay] ${action}: no event is loaded yet.`
  );
}

export type UseEventDataProps =
  | {
      event: Event;
      eventId?: undefined;
      include?: undefined;
    }
  | {
      event?: undefined;
      eventId: string;
      include?: EventIncludeParam;
    };

export interface UseEventDataValues {
  event: Event | null | undefined;
  setEvent: React.Dispatch<React.SetStateAction<Event | null | undefined>>;
  // Each action rejects with a `SublayError` when it fails:
  // `"sdk/not-loaded"` (before sending) when no event is held yet, otherwise
  // the server's error, with the event left as it was. When the provider
  // moved to another event while the request was out, the action still
  // resolves (it happened) and nothing is written to the event shown now.
  /**
   * Update the event this provider holds; pass the changes alone. Resolves
   * with the updated event as the server sent it, which the provider merges
   * onto the event it shows. Also rejects with `"sdk/invalid-input"` when the
   * changes are wrapped in an `update` object.
   */
  updateEvent(
    changes: Omit<UpdateEventProps, "eventId">
  ): Promise<Event>;
  /** Delete the event this provider holds. Resolves once it's deleted; `event` becomes `null`. */
  deleteEvent: () => Promise<void>;
  /**
   * Cancel the event this provider holds. Resolves with the server's answer:
   * the cancelled event, or `{ id, status }` when the caller can no longer
   * see it (then `event` becomes `null`).
   */
  cancelEvent: () => Promise<CancelEventResponse>;
  /**
   * RSVP to the event this provider holds. Resolves with the event as the
   * server sent it, carrying the new `userRsvp`.
   *
   * `timezone`: the RSVPer's IANA timezone name, read only for a floating
   * all-day event (see `useSetRsvp`).
   */
  setRsvp: (status: RsvpStatus, timezone?: string | null) => Promise<Event>;
  /**
   * Withdraw the caller's RSVP. Resolves with the server's answer: the
   * event, or `{ id, userRsvp }` when the caller can no longer see it (then
   * `event` becomes `null`).
   */
  withdrawRsvp: () => Promise<WithdrawRsvpResponse>;
}

function useEventData(props: UseEventDataProps): UseEventDataValues {
  const eventProp = "event" in props ? props.event : undefined;
  const eventId = "eventId" in props ? props.eventId : undefined;
  const include = "include" in props ? props.include : undefined;
  // Flattened to a string for the fetch effect's deps: an inline array is a
  // fresh reference every render and would re-run the effect each time.
  const includeKey = Array.isArray(include) ? include.join(",") : include;

  const [event, setEvent] = useState<Event | undefined | null>(eventProp);

  // Cache fetched events keyed by id.
  const eventCache = useRef<Record<string, Event>>({});
  // Ids of events deleted here, or answered with a short body (the caller
  // can no longer see them). The fetch effect shows `null` for them instead of
  // refilling them from the cache or the server.
  const goneIds = useRef<Set<string>>(new Set());

  const fetchEvent = useFetchEvent();
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();
  const cancelEvent = useCancelEvent();
  const setRsvp = useSetRsvp();
  const withdrawRsvp = useWithdrawRsvp();

  // Merge a full-event response onto the current state and keep the cache in
  // step, so switching away and back shows it. Merged onto the event held
  // now (never the one captured when the action started, so an RSVP that
  // landed meanwhile stays), and only while the hook holds that event.
  const applyEvent = useCallback((response: Event) => {
    const cached = eventCache.current[response.id];
    if (cached) eventCache.current[response.id] = mergeEventResponse(cached, response);
    setEvent((current) => {
      if (!current || current.id !== response.id) return current;
      const merged = mergeEventResponse(current, response);
      eventCache.current[response.id] = merged;
      return merged;
    });
  }, []);

  // The event is gone for this caller (deleted, or no longer visible). The
  // event shown becomes `null` only while it is that one.
  const markGone = useCallback((id: string) => {
    delete eventCache.current[id];
    goneIds.current.add(id);
    setEvent((current) => (current && current.id === id ? null : current));
  }, []);

  const handleUpdateEvent = useCallback(
    async (changes: Omit<UpdateEventProps, "eventId">): Promise<Event> => {
      if (!event) throw notLoaded("updateEvent");
      refuseUpdateWrapper("useEvent().updateEvent", changes, "as the argument itself");
      let newEvent: Event;
      try {
        newEvent = await updateEvent({ ...changes, eventId: event.id });
      } catch (err) {
        throw toSublayError(err);
      }
      applyEvent(newEvent);
      return newEvent;
    },
    [event, updateEvent, applyEvent]
  );

  const handleDeleteEvent = useCallback(async (): Promise<void> => {
    if (!event) throw notLoaded("deleteEvent");
    const id = event.id;
    try {
      await deleteEvent({ eventId: id });
    } catch (err) {
      throw toSublayError(err);
    }
    markGone(id);
  }, [event, deleteEvent, markGone]);

  const handleCancelEvent = useCallback(async (): Promise<CancelEventResponse> => {
    if (!event) throw notLoaded("cancelEvent");
    const id = event.id;
    let response: CancelEventResponse;
    try {
      response = await cancelEvent({ eventId: id });
    } catch (err) {
      throw toSublayError(err);
    }
    if (isFullEvent(response)) applyEvent(response);
    else markGone(id);
    return response;
  }, [event, cancelEvent, applyEvent, markGone]);

  const handleSetRsvp = useCallback(
    async (status: RsvpStatus, timezone?: string | null): Promise<Event> => {
      if (!event) throw notLoaded("setRsvp");
      let newEvent: Event;
      try {
        newEvent = await setRsvp(
          timezone === undefined
            ? { eventId: event.id, status }
            : { eventId: event.id, status, timezone },
        );
      } catch (err) {
        throw toSublayError(err);
      }
      applyEvent(newEvent);
      return newEvent;
    },
    [event, setRsvp, applyEvent]
  );

  const handleWithdrawRsvp = useCallback(async (): Promise<WithdrawRsvpResponse> => {
    if (!event) throw notLoaded("withdrawRsvp");
    const id = event.id;
    let response: WithdrawRsvpResponse;
    try {
      response = await withdrawRsvp({ eventId: id });
    } catch (err) {
      throw toSublayError(err);
    }
    if (isFullEvent(response)) applyEvent(response);
    else markGone(id);
    return response;
  }, [event, withdrawRsvp, applyEvent, markGone]);

  useEffect(() => {
    const handleFetchEvent = async () => {
      if (!eventId) return;
      if (event && event.id === eventId) return;

      // Gone (deleted or no longer visible): show nothing, never a refetch or
      // the previous id's event.
      if (goneIds.current.has(eventId)) {
        if (event !== null) setEvent(null);
        return;
      }

      if (eventCache.current[eventId]) {
        setEvent(eventCache.current[eventId]);
        return;
      }

      try {
        const fetchedEvent = await fetchEvent({
          eventId,
          include: includeKey
            ? (includeKey.split(",") as EventInclude[])
            : undefined,
        });
        if (fetchedEvent) {
          eventCache.current[eventId] = fetchedEvent;
          setEvent(fetchedEvent);
        } else {
          setEvent(null);
        }
      } catch (err) {
        handleError(err, "Failed to fetch event");
      }
    };

    handleFetchEvent();
  }, [fetchEvent, eventId, includeKey, event]);

  // Stable while its content is the same, so an object created again on every
  // render (an inline `event={{ ... }}`) isn't a change.
  const stableEventProp = useStableObject(eventProp);
  useEffect(() => {
    if (stableEventProp) setEvent(stableEventProp);
  }, [stableEventProp]);

  return {
    event,
    setEvent,
    updateEvent: handleUpdateEvent,
    deleteEvent: handleDeleteEvent,
    cancelEvent: handleCancelEvent,
    setRsvp: handleSetRsvp,
    withdrawRsvp: handleWithdrawRsvp,
  };
}

export default useEventData;
