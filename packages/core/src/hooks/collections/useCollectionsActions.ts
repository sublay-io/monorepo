import { useCallback, useMemo, useRef } from "react";
import { useStore } from "react-redux";
import { useSublayDispatch, useSublaySelector } from "../../store/hooks";
import type { SublayState } from "../../store/sublayReducers";
import {
  setLoading,
  openCollection,
  goBack,
  goToRoot,
  setCurrentCollection,
  setSubCollections,
  updateCollectionInSubCollections,
  addNewCollectionAndNavigate,
  handleCollectionDeletion,
  prependCollectionEntity,
  removeCollectionEntity,
  insertCollectionEntityAt,
  resetCollections,
  handleError,
  setCollectionsError,
} from "../../store/slices/collectionsSlice";
import {
  renameSavedCollectionInLists,
  removeSavedCollectionsFromLists,
  updateEntityInLists,
} from "../../store/slices/entityListsSlice";
import {
  useLazyFetchRootCollectionQuery,
  useLazyFetchSubCollectionsQuery,
  useCreateCollectionMutation,
  useUpdateCollectionMutation,
  useDeleteCollectionMutation,
  useAddToCollectionMutation,
  useRemoveFromCollectionMutation,
} from "../../store/api/collectionsApi";
import { handleError as handleErrorUtil } from "../../utils/handleError";
import type {
  Collection,
  DeleteCollectionResponse,
} from "../../interfaces/models/Collection";
import type { Entity } from "../../interfaces/models/Entity";
import {
  SublayError,
  rethrowAsSublayError,
  toSublayError,
  toSublayErrorRecord,
} from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";
import useProject from "../projects/useProject";

export interface UseCollectionsActionsValues {
  openCollection: (collection: Collection) => void;
  goBack: () => void;
  goToRoot: () => void;
  /**
   * Loads. They never reject: a failure keeps what was loaded and sets the
   * collections `error` (`useCollections().error`); the next successful load
   * clears it.
   */
  fetchRootCollection: () => Promise<void>;
  fetchSubCollections: ({ collectionId }: { collectionId: string }) => Promise<void>;
  // The actions below reject with a `SublayError` when they fail:
  // `"sdk/invalid-input"` (before sending) for a missing argument, otherwise
  // the server's error. A missing project rejects without a `code`.
  /** Resolves with the new collection, which also becomes the current one. */
  createCollection: ({ parentCollectionId, name }: { parentCollectionId: string; name: string }) => Promise<Collection>;
  /** The collection's id and, next to it, the changes. Resolves with the updated collection. */
  updateCollection: ({ collectionId, name }: { collectionId: string; name: string }) => Promise<Collection>;
  /**
   * Resolves with `{ deletedCollectionIds }` (the collection and every
   * collection under it) once the delete succeeds.
   */
  deleteCollection: ({ collection }: { collection: Collection }) => Promise<DeleteCollectionResponse>;
  /** Shows the entity in the collection at once; takes it out again if the save fails. */
  addToCollection: ({ collectionId, entity }: { collectionId: string; entity: Entity }) => Promise<void>;
  /** Takes the entity out of the collection at once; puts it back if the removal fails. */
  removeFromCollection: ({ collectionId, entityId }: { collectionId: string; entityId: string }) => Promise<void>;
  resetCollections: () => void;
}

// A missing project: a setup mistake, refused without a code.
function noProject(): SublayError {
  return new SublayError("No projectId available.");
}

// A missing argument, refused before sending.
function missing(action: string, what: string): SublayError {
  return sdkError(
    SDK_ERROR_CODES.invalidInput,
    `[Sublay] ${action}: ${what} is required.`
  );
}

/**
 * Redux-powered hook that provides all collection actions
 * This replaces the individual hooks and provides a centralized way to manage collections.
 * The project is the one `SublayProvider` names.
 */
export function useCollectionsActions(): UseCollectionsActionsValues {
  const dispatch = useSublayDispatch();
  const { projectId } = useProject();
  // Read at the moment a request finishes (a ref would lag until the next
  // render), to see whether its collection was deleted meanwhile.
  const store = useStore<{ sublay: SublayState }>();

  // Use a ref so removeFromCollection can read the latest entities without being in deps
  const entitiesByCollectionId = useSublaySelector(
    (state) => state.sublay.collections.entitiesByCollectionId
  );
  const entitiesByCollectionIdRef = useRef(entitiesByCollectionId);
  entitiesByCollectionIdRef.current = entitiesByCollectionId;

  // Read for the collection's name when a save is shown in loaded entity lists.
  const collectionsById = useSublaySelector(
    (state) => state.sublay.collections.collectionsById
  );
  const collectionsByIdRef = useRef(collectionsById);
  collectionsByIdRef.current = collectionsById;

  // RTK Query hooks
  const [fetchRootCollectionQuery] = useLazyFetchRootCollectionQuery();
  const [fetchSubCollectionsQuery] = useLazyFetchSubCollectionsQuery();
  const [createCollectionMutation] = useCreateCollectionMutation();
  const [updateCollectionMutation] = useUpdateCollectionMutation();
  const [deleteCollectionMutation] = useDeleteCollectionMutation();
  const [addToCollectionMutation] = useAddToCollectionMutation();
  const [removeFromCollectionMutation] = useRemoveFromCollectionMutation();

  // Navigation actions
  const openCollectionAction = useCallback((collection: Collection) => {
    dispatch(openCollection(collection));
  }, [dispatch]);

  const goBackAction = useCallback(() => {
    dispatch(goBack());
  }, [dispatch]);

  const goToRootAction = useCallback(() => {
    dispatch(goToRoot());
  }, [dispatch]);

  // Fetch root collection
  const fetchRootCollection = useCallback(async () => {
    if (!projectId) {
      console.warn("Can't fetch root collection without projectId.");
      return;
    }

    dispatch(setLoading(true));

    try {
      const result = await fetchRootCollectionQuery({ projectId }).unwrap().catch(rethrowAsSublayError);
      if (result) {
        // The root collection has no parent
        const rootCollection = { ...result, parentCollectionId: null };
        dispatch(setCurrentCollection(rootCollection));
      }
      dispatch(setCollectionsError(null));
    } catch (err) {
      handleErrorUtil(err, "Failed fetching root collection");
      dispatch(handleError());
      dispatch(setCollectionsError(toSublayErrorRecord(err)));
    } finally {
      dispatch(setLoading(false));
    }
  }, [dispatch, fetchRootCollectionQuery, projectId]);

  // Fetch sub-collections
  const fetchSubCollections = useCallback(async ({ collectionId }: { collectionId: string }) => {
    if (!projectId || !collectionId) {
      console.warn("Can't fetch sub-collections without projectId and collectionId.");
      return;
    }

    dispatch(setLoading(true));

    try {
      const result = await fetchSubCollectionsQuery({ projectId, collectionId }).unwrap().catch(rethrowAsSublayError);
      if (result) {
        dispatch(setSubCollections({ collections: result, parentCollectionId: collectionId }));
      }
      dispatch(setCollectionsError(null));
    } catch (err) {
      handleErrorUtil(err, "Failed fetching sub-collections");
      dispatch(handleError());
      dispatch(setCollectionsError(toSublayErrorRecord(err)));
    } finally {
      dispatch(setLoading(false));
    }
  }, [dispatch, fetchSubCollectionsQuery, projectId]);

  // Create collection
  const createCollection = useCallback(async ({
    parentCollectionId,
    name,
  }: {
    parentCollectionId: string;
    name: string;
  }): Promise<Collection> => {
    if (!projectId) throw noProject();
    if (!parentCollectionId) throw missing("createCollection", "parentCollectionId");
    if (!name) throw missing("createCollection", "a name");

    let result: Collection;
    try {
      result = await createCollectionMutation({
        projectId,
        parentCollectionId,
        name,
      }).unwrap().catch(rethrowAsSublayError);
    } catch (err) {
      throw toSublayError(err);
    }

    dispatch(addNewCollectionAndNavigate(result));
    return result;
  }, [createCollectionMutation, dispatch, projectId]);

  // Update collection
  const updateCollection = useCallback(async (props: {
    collectionId: string;
    name: string;
  }): Promise<Collection> => {
    refuseUpdateWrapper("useCollectionsActions().updateCollection", props, "next to collectionId");
    // The id goes in the path; the body is the changes alone.
    const { collectionId, name } = props;
    if (!projectId) throw noProject();
    if (!collectionId) throw missing("updateCollection", "collectionId");

    let result: Collection;
    try {
      result = await updateCollectionMutation({
        projectId,
        collectionId,
        update: { name },
      }).unwrap().catch(rethrowAsSublayError);
    } catch (err) {
      throw toSublayError(err);
    }

    // Check if it's the current collection or a sub-collection
    dispatch(updateCollectionInSubCollections(result));
    // Loaded entities that list this collection in `saved` show the new name.
    if (result.name) {
      dispatch(
        renameSavedCollectionInLists({ collectionId, name: result.name })
      );
    }
    return result;
  }, [updateCollectionMutation, dispatch, projectId]);

  // Delete collection
  const deleteCollection = useCallback(async ({
    collection,
  }: {
    collection: Collection;
  }): Promise<DeleteCollectionResponse> => {
    if (!projectId) throw noProject();
    if (!collection?.id) throw missing("deleteCollection", "a collection");

    let deletedCollectionIds: string[];
    try {
      const result = await deleteCollectionMutation({
        projectId,
        collectionId: collection.id,
      }).unwrap().catch(rethrowAsSublayError);
      // The server names every collection the delete removed (this one and
      // every one under it).
      const returnedIds = result?.deletedCollectionIds;
      deletedCollectionIds = Array.isArray(returnedIds) ? returnedIds : [];
    } catch (err) {
      throw toSublayError(err);
    }

    dispatch(
      handleCollectionDeletion({
        collectionId: collection.id,
        parentId: collection.parentCollectionId,
        deletedCollectionIds,
      })
    );
    // Loaded entity lists fetched with `include=saved` stop listing the
    // deleted collections.
    dispatch(removeSavedCollectionsFromLists({ collectionIds: deletedCollectionIds }));

    return { deletedCollectionIds };
  }, [deleteCollectionMutation, dispatch, projectId]);

  // Add entity to collection — optimistically prepends to Redux state, reverts on error
  const addToCollection = useCallback(async ({
    collectionId,
    entity,
  }: {
    collectionId: string;
    entity: Entity;
  }): Promise<void> => {
    if (!projectId) throw noProject();
    if (!collectionId) throw missing("addToCollection", "collectionId");
    if (!entity?.id) throw missing("addToCollection", "an entity");

    // A repeat save of an entity already listed here neither adds a second
    // copy nor, if the call fails, takes out the copy that is really saved.
    const alreadyListed = !!store
      .getState()
      .sublay.collections.entitiesByCollectionId[collectionId]?.some(
        (e) => e.id === entity.id
      );
    if (!alreadyListed) {
      dispatch(prependCollectionEntity({ collectionId, entity }));
    }

    let collectionName: string | undefined;
    try {
      const result = await addToCollectionMutation({
        projectId,
        collectionId,
        entityId: entity.id,
      }).unwrap().catch(rethrowAsSublayError);
      collectionName =
        result?.name ?? collectionsByIdRef.current[collectionId]?.name;
    } catch (err) {
      if (!alreadyListed) {
        dispatch(removeCollectionEntity({ collectionId, entityId: entity.id }));
      }
      throw toSublayError(err);
    }

    // Loaded entity lists fetched with `include=saved` show the save too,
    // with the collection's name from the response. (Without a name the
    // collection couldn't be listed, so the lists are left as they are.)
    // A save that finishes after its collection (or one above it) was
    // deleted isn't shown: the delete already took it out of `saved`.
    const deletedMeanwhile =
      !!store.getState().sublay.collections.deletedCollectionIds[collectionId];
    if (collectionName !== undefined && !deletedMeanwhile) {
      dispatch(
        updateEntityInLists({
          entityId: entity.id,
          saved: { add: { id: collectionId, name: collectionName } },
        })
      );
    }
  }, [addToCollectionMutation, dispatch, store, projectId]);

  // Remove entity from collection — optimistically removes from Redux state, reverts on error
  const removeFromCollection = useCallback(async ({
    collectionId,
    entityId,
  }: {
    collectionId: string;
    entityId: string;
  }): Promise<void> => {
    if (!projectId) throw noProject();
    if (!collectionId) throw missing("removeFromCollection", "collectionId");
    if (!entityId) throw missing("removeFromCollection", "entityId");

    const currentList = entitiesByCollectionIdRef.current[collectionId] ?? [];
    const originalIndex = currentList.findIndex((e) => e.id === entityId);
    const entityToRestore = originalIndex !== -1 ? currentList[originalIndex] : undefined;
    dispatch(removeCollectionEntity({ collectionId, entityId }));

    try {
      await removeFromCollectionMutation({
        projectId,
        collectionId,
        entityId,
      }).unwrap().catch(rethrowAsSublayError);
    } catch (err) {
      if (entityToRestore) {
        dispatch(insertCollectionEntityAt({ collectionId, entity: entityToRestore, index: originalIndex }));
      }
      throw toSublayError(err);
    }

    // Loaded entity lists fetched with `include=saved` show the removal too.
    dispatch(updateEntityInLists({ entityId, saved: { remove: collectionId } }));
  }, [removeFromCollectionMutation, dispatch, projectId]);

  // Reset collections
  const resetCollectionsAction = useCallback(() => {
    dispatch(resetCollections());
  }, [dispatch]);

  return useMemo(
    () => ({
      // Navigation
      openCollection: openCollectionAction,
      goBack: goBackAction,
      goToRoot: goToRootAction,

      // Data fetching
      fetchRootCollection,
      fetchSubCollections,

      // CRUD operations
      createCollection,
      updateCollection,
      deleteCollection,
      addToCollection,
      removeFromCollection,

      // Utility
      resetCollections: resetCollectionsAction,
    }),
    [
      openCollectionAction,
      goBackAction,
      goToRootAction,
      fetchRootCollection,
      fetchSubCollections,
      createCollection,
      updateCollection,
      deleteCollection,
      addToCollection,
      removeFromCollection,
      resetCollectionsAction,
    ]
  );
}

export default useCollectionsActions;