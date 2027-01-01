import { useCallback, useEffect, useRef, useState } from "react";
import { useStableObject } from "../useStableObject";

import useFetchEntity from "./useFetchEntity";
import useFetchEntityByForeignId from "./useFetchEntityByForeignId";
import useFetchOrCreateEntityByForeignId from "./useFetchOrCreateEntityByForeignId";
import useFetchEntityByShortId from "./useFetchEntityByShortId";
import useUpdateEntity, {
  UpdateEntityProps,
  applyEntityUpdate,
} from "./useUpdateEntity";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";
import useDeleteEntity from "./useDeleteEntity";

import {
  Entity,
  EntityIncludeParam,
  TopCommentsParams,
} from "../../interfaces/models/Entity";
import { handleError } from "../../utils/handleError";
import { SublayError, toSublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";
import { sendableTopCommentsParams } from "../../utils/topCommentsParams";
import { useSublaySelector } from "../../store/hooks";
import { selectUser as selectAuthUser } from "../../store/slices/authSlice";

/**
 * What a fetching provider asks the server to attach: the same `include` and
 * top-comment options the entity fetch hooks take. Allowed on every variant
 * so an identifier picked at runtime can share them; with `entity` they are
 * ignored (the entity is used as given).
 */
type EntityFetchOptions = TopCommentsParams & {
  include?: EntityIncludeParam;
};

export type UseEntityDataProps = EntityFetchOptions &
  (
    | {
        entity: Entity;
        entityId?: undefined;
        foreignId?: undefined;
        shortId?: undefined;
        createIfNotFound?: undefined;
      }
    | {
        entity?: undefined;
        entityId: string;
        foreignId?: undefined;
        shortId?: undefined;
        createIfNotFound?: undefined;
      }
    | {
        entity?: undefined;
        entityId?: undefined;
        foreignId?: undefined;
        shortId: string;
        createIfNotFound?: undefined;
      }
    | {
        entity?: undefined;
        entityId?: undefined;
        foreignId: string;
        shortId?: undefined;
        createIfNotFound?: boolean;
      }
  );

/**
 * The fetch options as a string, for the cache key and for telling whether the
 * held entity was fetched with the current options. It is built from what the
 * fetch hooks actually send: `include` joined with commas as given (order and
 * case are kept, as they are in the request), and the top-comment options only when `include` asks for
 * `topComments` (otherwise they aren't sent, so they don't change the key).
 */
function fetchOptionsKey({
  include,
  topCommentsLimit,
  topCommentsSortByReaction,
}: EntityFetchOptions): string {
  const sentInclude = Array.isArray(include) ? include.join(",") : include;
  const topComments = sendableTopCommentsParams(
    include,
    topCommentsLimit,
    topCommentsSortByReaction,
  );
  return JSON.stringify([
    sentInclude ?? null,
    topComments.topCommentsLimit ?? null,
    topComments.topCommentsSortByReaction ?? null,
  ]);
}

const NO_OPTIONS_KEY = fetchOptionsKey({});

/**
 * The cache entry the held entity belongs to: identifier key, options key,
 * and the Sublay id of the entity loaded there (null for a "not found"), so
 * an entity that isn't that one is never written into the entry.
 */
type HeldKey = { id: string; options: string; entityId: string | null };
const NOT_LOADED = Symbol("not loaded");

export interface UseEntityDataValues {
  /**
   * The entity. `undefined` before the first load, `null` when there is
   * nothing to show: a load failed (see `error`) or the entity was deleted.
   * While another entity loads, the previous one stays until it arrives; a
   * failed load never leaves it in place.
   */
  entity: Entity | null | undefined;
  setEntity: React.Dispatch<React.SetStateAction<Entity | null | undefined>>;
  /** `true` while the entity is being fetched. */
  loading: boolean;
  /**
   * Why the last load failed (`entity/not-found` for an entity that doesn't
   * exist or the viewer can't see), `null` otherwise. Only loads set it: an
   * action that fails rejects instead. A failed reload of the entity held
   * (new `include` or top-comment options) keeps it, with `error` set; any
   * other failed load leaves `entity` `null`.
   */
  error: SublayError | null;
  /**
   * Update the entity this provider holds; pass the changes alone. Resolves
   * with the updated entity, which the provider also shows (unless it moved
   * to another entity meanwhile).
   *
   * Rejects with a `SublayError`: `"sdk/not-loaded"` when no entity is held
   * yet, `"sdk/invalid-input"` when the changes are wrapped in an `update`
   * object (both before sending), otherwise the server's error.
   */
  updateEntity(
    changes: Omit<UpdateEntityProps, "entityId">,
  ): Promise<Entity>;
  /**
   * Delete the entity this provider holds. Resolves once the server deleted
   * it; the provider then reads it again (a ghost-mode entity is still
   * served as `"[deleted]"`, otherwise `entity` becomes `null`). That read is
   * a load: its failure doesn't reject.
   *
   * Rejects with a `SublayError`: `"sdk/not-loaded"` (before sending) when no
   * entity is held yet, otherwise the server's error, with the entity left
   * as it was.
   */
  deleteEntity: () => Promise<void>;
}

function useEntityData({
  entityId,
  foreignId,
  shortId,
  entity: entityProp,
  createIfNotFound,
  include,
  topCommentsLimit,
  topCommentsSortByReaction,
}: UseEntityDataProps): UseEntityDataValues {
  const [entity, setEntity] = useState<Entity | undefined | null>(entityProp);
  // Loading from the first render when there is an identifier to fetch, so
  // there's no frame that looks like neither loading nor loaded.
  const [loading, setLoading] = useState<boolean>(
    !entityProp && !!(entityId || foreignId || shortId),
  );
  const [error, setError] = useState<SublayError | null>(null);

  // Stable while their content is the same, so an inline
  // `include={["user", "space"]}` isn't a change on every render.
  const fetchOptions = useStableObject<EntityFetchOptions>({
    include,
    topCommentsLimit,
    topCommentsSortByReaction,
  });
  const optionsKey = fetchOptionsKey(fetchOptions);

  // Cache of entities by identifier, then by fetch options, so going back to
  // options used before shows that entity without a request.
  const entityCache = useRef<Record<string, Record<string, Entity>>>({});

  // The options the held entity was fetched with. When they change, the
  // entity is fetched again even though it matches the identifier.
  const heldOptionsKeyRef = useRef(optionsKey);

  // The cache entry the held entity belongs to (null when it didn't come from
  // a fetch by identifier), and the last value this hook itself put in state,
  // so a change made from outside (an edit merged in, a comment count, a
  // delete) can be told apart and written back to its entry.
  const heldCacheKeyRef = useRef<HeldKey | null>(null);

  // The identifier the request in flight is for (null when none), so clearing
  // the entity cancels only a request for that same identifier.
  const inFlightIdKeyRef = useRef<string | null>(null);
  const loadedValueRef = useRef<Entity | null | undefined | typeof NOT_LOADED>(
    NOT_LOADED,
  );

  // The held entity, read by the fetch effect without being one of its
  // dependencies, so a local change doesn't start another request.
  const entityRef = useRef(entity);
  entityRef.current = entity;

  // Every run of the fetch effect bumps this, and a response only lands if
  // no later run has happened: whatever a run decides (a fetch, the cache,
  // keeping the held entity, an entity prop) supersedes what was in flight.
  const requestSeqRef = useRef(0);
  // True while `deleteEntity` reads the deleted entity again.
  const readingAfterDeleteRef = useRef(false);

  // The entity carries the signed-in user's own reaction (`userReaction`), so
  // it is fetched again, and the cache dropped, when the user signs in, signs
  // out or switches accounts. An entity passed in as a prop is used as given.
  const userId = useSublaySelector(selectAuthUser)?.id ?? null;
  const fetchedForUserRef = useRef(userId);
  // The user the held entity was loaded for. A failed load keeps the held
  // entity only while it is this user's (never the previous account's).
  const heldForUserRef = useRef(userId);

  const fetchEntity = useFetchEntity();
  const fetchEntityByForeignId = useFetchEntityByForeignId();
  const fetchOrCreateEntityByForeignId = useFetchOrCreateEntityByForeignId();
  const fetchEntityByShortId = useFetchEntityByShortId();

  const updateEntity = useUpdateEntity();
  const deleteEntity = useDeleteEntity();

  const handleUpdateEntity = useCallback(
    async (changes: Omit<UpdateEntityProps, "entityId">) => {
      if (!entity) {
        throw sdkError(
          SDK_ERROR_CODES.notLoaded,
          "[Sublay] updateEntity: no entity is loaded yet.",
        );
      }
      refuseUpdateWrapper("useEntity().updateEntity", changes, "as the argument itself");
      let newEntity: Entity;
      try {
        newEntity = await updateEntity({
          ...changes,
          entityId: entity.id,
        });
      } catch (err) {
        throw toSublayError(err);
      }
      // `applyEntityUpdate` leaves a different entity alone, so a provider
      // that moved on meanwhile isn't written to.
      setEntity((current) => applyEntityUpdate(current, newEntity));
      return newEntity;
    },
    [entity, updateEntity],
  );

  // The identifier the provider targets now, read after an await.
  const targetRef = useRef({ entityId, foreignId, shortId });
  targetRef.current = { entityId, foreignId, shortId };
  // The fetch options now, read after an await.
  const fetchOptionsRef = useRef(fetchOptions);
  fetchOptionsRef.current = fetchOptions;

  const handleDeleteEntity = useCallback(async (): Promise<void> => {
    if (!entity) {
      throw sdkError(
        SDK_ERROR_CODES.notLoaded,
        "[Sublay] deleteEntity: no entity is loaded yet.",
      );
    }

    const deleted = entity;
    const deletedId = deleted.id;
    try {
      await deleteEntity({ entityId: deletedId });
    } catch (err) {
      throw toSublayError(err);
    }

    // Only what was deleted: the provider may have moved on to another
    // entity while the request was out.
    for (const [idKey, byOptions] of Object.entries(entityCache.current)) {
      if (Object.values(byOptions).some((cached) => cached.id === deletedId)) {
        delete entityCache.current[idKey];
      }
    }
    // Loading while the entity is read again (this also cancels a fetch of it
    // still in flight). What a delete leaves is no load failure: `error` is
    // cleared.
    const heldDeleted = entityRef.current?.id === deletedId;
    setEntity((current) => (current?.id === deletedId ? undefined : current));
    if (heldDeleted) {
      setLoading(true);
      setError(null);
    }
    readingAfterDeleteRef.current = true;

    // The project's deletion mode decides what a delete did, and the delete
    // answers the same in every mode: read the entity again. A ghost (the
    // author deleted it in ghost mode) is still served, as "[deleted]" with
    // `userDeletedAt` set; otherwise it's gone (404).
    let after: Entity | null = null;
    try {
      after = await fetchEntity({ entityId: deletedId, ...fetchOptionsRef.current });
    } catch (err) {
      if ((err as { status?: number })?.status !== 404) {
        handleError(err, "Failed to fetch entity after delete");
      }
    } finally {
      readingAfterDeleteRef.current = false;
    }

    // Only while the provider still shows nothing and still targets the
    // deleted entity (or holds it as a prop, with no identifier).
    const target = targetRef.current;
    const stillTargeted =
      (!target.entityId && !target.foreignId && !target.shortId) ||
      (!!target.entityId && target.entityId === deleted.id) ||
      (!!target.foreignId && target.foreignId === deleted.foreignId) ||
      (!!target.shortId && target.shortId === deleted.shortId);
    if (!stillTargeted) return;
    setEntity((current) => (current === undefined ? after : current));
    setLoading(false);
  }, [entity, deleteEntity, fetchEntity]);

  const showLoaded = (value: Entity | null, key: HeldKey) => {
    heldCacheKeyRef.current = key;
    loadedValueRef.current = value;
    heldForUserRef.current = userId;
    setEntity(value);
    setLoading(false);
    setError(null);
  };

  // A change to the held entity made from outside this hook's loading (an
  // edit merged in, a comment count, `setEntity`, a delete) is written back
  // to its cache entry, and the identifier's entries for other options are
  // dropped, since they no longer match it. Clearing the entity drops them
  // all and cancels a request in flight for that same identifier, so nothing
  // brings it back. Declared before the fetch effect so, when a change and
  // a switch of identifier land in one commit, the change is filed under the
  // identifier it was made on; and an entity that isn't the one loaded under
  // the held entry is never written into it.
  useEffect(() => {
    if (entity === loadedValueRef.current) return;
    const held = heldCacheKeyRef.current;
    if (!held) return;
    if (entity === undefined || entity === null) {
      delete entityCache.current[held.id];
      heldCacheKeyRef.current = null;
      if (inFlightIdKeyRef.current === held.id) {
        requestSeqRef.current += 1;
        // Not loading any more, unless a delete is reading the entity again.
        if (!readingAfterDeleteRef.current) setLoading(false);
      }
      return;
    }
    if (entity.id !== held.entityId) return;
    entityCache.current[held.id] = { [held.options]: entity };
  }, [entity]);

  useEffect(() => {
    const handleFetchEntity = async () => {
      const requestSeq = ++requestSeqRef.current;

      if (!foreignId && !entityId && !shortId) {
        // An entity prop (or nothing): the options don't apply.
        heldCacheKeyRef.current = null;
        heldOptionsKeyRef.current = NO_OPTIONS_KEY;
        setLoading(false);
        setError(null);
        return;
      }

      const idKey = `${entityId ?? ""}-${foreignId ?? ""}-${shortId ?? ""}`;
      const keyFor = (loaded: Entity | null): HeldKey => ({
        id: idKey,
        options: optionsKey,
        entityId: loaded?.id ?? null,
      });

      const userChanged = fetchedForUserRef.current !== userId;
      fetchedForUserRef.current = userId;
      if (userChanged) {
        entityCache.current = {};
        // The held entity was the previous user's: not written back.
        heldCacheKeyRef.current = null;
      } else if (heldOptionsKeyRef.current === optionsKey) {
        // Already holding this entity, fetched with these options.
        const held = entityRef.current;
        if (
          held &&
          heldForUserRef.current === userId &&
          ((entityId && held.id === entityId) ||
            (foreignId && held.foreignId === foreignId) ||
            (shortId && held.shortId === shortId))
        ) {
          heldCacheKeyRef.current = keyFor(held);
          setLoading(false);
          setError(null);
          return;
        }
      }

      // If we have a cached entity, update the state and exit.
      const cached = entityCache.current[idKey]?.[optionsKey];
      if (cached) {
        heldOptionsKeyRef.current = optionsKey;
        showLoaded(cached, keyFor(cached));
        return;
      }

      inFlightIdKeyRef.current = idKey;
      setLoading(true);
      setError(null);
      try {
        let fetchedEntity: Entity | null = null;
        const options = fetchOptions;

        if (entityId) {
          fetchedEntity = await fetchEntity({ entityId, ...options });
        } else if (foreignId) {
          fetchedEntity = createIfNotFound
            ? (await fetchOrCreateEntityByForeignId({ foreignId, ...options }))
                .entity
            : await fetchEntityByForeignId({ foreignId, ...options });
        } else if (shortId) {
          fetchedEntity = await fetchEntityByShortId({ shortId, ...options });
        }

        // Superseded by a later run. A local change made while this request
        // was in flight (and not superseded) is replaced by the response:
        // there is no general way to tell which of the two is newer.
        if (requestSeq !== requestSeqRef.current) return;
        heldOptionsKeyRef.current = optionsKey;

        if (fetchedEntity) {
          (entityCache.current[idKey] ??= {})[optionsKey] = fetchedEntity;
        }
        showLoaded(fetchedEntity, keyFor(fetchedEntity));
      } catch (err) {
        handleError(err, "Failed to fetch entity");
        if (requestSeq !== requestSeqRef.current) return;
        setError(toSublayError(err));
        setLoading(false);
        // The held entity stays only when it is the one asked for, loaded
        // for this same user (a reload with other options). Anything else
        // (another entity, or one the previous account loaded) is cleared.
        const held = entityRef.current;
        const keep =
          !!held &&
          heldForUserRef.current === userId &&
          ((!!entityId && held.id === entityId) ||
            (!!foreignId && held.foreignId === foreignId) ||
            (!!shortId && held.shortId === shortId));
        if (!keep) {
          heldCacheKeyRef.current = null;
          loadedValueRef.current = null;
          setEntity(null);
        }
      } finally {
        if (requestSeq === requestSeqRef.current) inFlightIdKeyRef.current = null;
      }
    };

    handleFetchEntity();
  }, [
    fetchEntity,
    fetchEntityByForeignId,
    fetchOrCreateEntityByForeignId,
    fetchEntityByShortId,
    entityId,
    foreignId,
    shortId,
    createIfNotFound,
    fetchOptions,
    optionsKey,
    userId,
  ]);

  // Stable while its content is the same, so an object created again on every
  // render (an inline `entity={{ ... }}`) isn't a change.
  const stableEntityProp = useStableObject(entityProp);
  useEffect(() => {
    if (stableEntityProp) {
      heldForUserRef.current = userId;
      setEntity(stableEntityProp);
    }
    // Only a new prop: the user it's held for is read when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stableEntityProp]);

  return {
    entity,
    setEntity,
    loading,
    error,
    updateEntity: handleUpdateEntity,
    deleteEntity: handleDeleteEntity,
  };
}

export default useEntityData;
