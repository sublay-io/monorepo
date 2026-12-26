import { useEffect, useMemo, useCallback } from "react";
import { SublayError, fromSublayErrorRecord } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";
import { useSublayDispatch, useSublaySelector } from "../../store/hooks";
import type { Entity } from "../../interfaces/models/Entity";

import {
  setProjectContext,
  selectCurrentCollection,
  selectSubCollections,
  selectCollectionsLoading,
  selectCollectionsError,
  selectSubCollectionsMap,
  selectCurrentProjectId,
} from "../../store/slices/collectionsSlice";
import { useCollectionsActions } from "./useCollectionsActions";
import useProject from "../projects/useProject";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";
import { useUser } from "../user";
import type {
  Collection,
  DeleteCollectionResponse,
} from "../../interfaces/models/Collection";

export interface UseCollectionsProps {}

export interface CreateCollectionProps {
  name: string;
}

/** The collection's id and, next to it, the changes. */
export interface UpdateCollectionProps {
  collectionId: string;
  name: string;
}

export interface DeleteCollectionProps {
  collection: Collection;
}

export interface AddToCollectionProps {
  entity: Entity;
}

export interface RemoveFromCollectionProps {
  entityId: string;
}

export interface UseCollectionsValues {
  currentCollection: Collection | null;
  subCollections: Collection[];
  loading: boolean;
  /**
   * The last failed load of the collections (the root collection or a
   * collection's sub-collections), or `null`. A failed load keeps what was
   * loaded; the next successful load clears it. The actions below don't set
   * it: they reject.
   */
  error: SublayError | null;

  openCollection: (collection: Collection) => void;
  goBack: () => void;
  goToRoot: () => void;

  // The actions reject with a `SublayError` when they fail:
  // `"sdk/not-loaded"` (before sending) when they need the current
  // collection and none is loaded yet, `"sdk/invalid-input"` for a missing
  // argument, otherwise the server's error. A missing project rejects
  // without a `code`.
  /** Create a collection inside the current one. Resolves with it; it becomes the current collection. */
  createCollection: (props: CreateCollectionProps) => Promise<Collection>;
  /** Resolves with the updated collection. */
  updateCollection: (props: UpdateCollectionProps) => Promise<Collection>;
  /**
   * Resolves with `{ deletedCollectionIds }` (the collection and every
   * collection under it) once the delete succeeds.
   */
  deleteCollection: (
    props: DeleteCollectionProps,
  ) => Promise<DeleteCollectionResponse>;
  /** Save the entity into the current collection. */
  addToCollection: (props: AddToCollectionProps) => Promise<void>;
  /** Take the entity out of the current collection. */
  removeFromCollection: (props: RemoveFromCollectionProps) => Promise<void>;
}

// A missing project: a setup mistake, refused without a code.
function noProject(): SublayError {
  return new SublayError("No projectId available.");
}

function noCurrentCollection(action: string): SublayError {
  return sdkError(
    SDK_ERROR_CODES.notLoaded,
    `[Sublay] ${action}: no current collection is loaded yet.`,
  );
}

function missing(action: string, what: string): SublayError {
  return sdkError(
    SDK_ERROR_CODES.invalidInput,
    `[Sublay] ${action}: ${what} is required.`,
  );
}

/**
 * Redux-powered hook that provides the exact same interface as useCollectionsData()
 * This is a drop-in replacement for the Context-based hook
 */
function useCollections(_: UseCollectionsProps = {}): UseCollectionsValues {
  const dispatch = useSublayDispatch();

  // Get external context
  const { projectId } = useProject();
  const { user } = useUser();

  // Get Redux state
  const currentCollection = useSublaySelector(selectCurrentCollection);
  const subCollections = useSublaySelector(selectSubCollections);
  const loading = useSublaySelector(selectCollectionsLoading);
  const errorRecord = useSublaySelector(selectCollectionsError);
  const error = useMemo(
    () => (errorRecord ? fromSublayErrorRecord(errorRecord) : null),
    [errorRecord],
  );
  const subCollectionsMap = useSublaySelector(selectSubCollectionsMap);
  const collectionsById = useSublaySelector(
    (state) => state.sublay.collections.collectionsById,
  );
  const currentProjectId = useSublaySelector(selectCurrentProjectId);

  // Get actions
  const {
    openCollection,
    goBack,
    goToRoot,
    fetchRootCollection,
    fetchSubCollections,
    createCollection: createCollectionAction,
    updateCollection: updateCollectionAction,
    deleteCollection: deleteCollectionAction,
    addToCollection: addToCollectionAction,
    removeFromCollection: removeFromCollectionAction,
  } = useCollectionsActions();

  // Update Redux state when project changes
  useEffect(() => {
    if (projectId && projectId !== currentProjectId) {
      dispatch(setProjectContext(projectId));
    }
  }, [dispatch, projectId, currentProjectId]);

  // Fetch root collection when user and project are available.
  // Skip if a collection is already loaded for this project — otherwise mounting
  // useCollections() per leaf component (e.g. a BookmarkButton in every card)
  // hammers /collections/root and trips the rate limit.
  useEffect(() => {
    if (!user || !projectId) return;
    if (currentCollection && currentProjectId === projectId) return;

    fetchRootCollection();
  }, [fetchRootCollection, user, projectId, currentCollection, currentProjectId]);

  // Fetch sub-collections when current collection changes
  useEffect(() => {
    if (!user || !projectId || !currentCollection) return;

    // Check if sub-collections for this collection are already fetched
    if (subCollectionsMap[currentCollection.id] !== undefined) {
      return; // No need to fetch, we already have the mapping (even if empty)
    }

    fetchSubCollections({ collectionId: currentCollection.id });
  }, [
    fetchSubCollections,
    user,
    projectId,
    currentCollection,
    subCollectionsMap,
  ]);

  // Wrapped CRUD operations that match the original interface. Guard order:
  // no project (code-less), not loaded, then the missing argument.
  const handleCreateCollection = useCallback(
    async ({ name }: CreateCollectionProps): Promise<Collection> => {
      if (!projectId) throw noProject();
      if (!currentCollection) throw noCurrentCollection("createCollection");
      if (!name) throw missing("createCollection", "a name");

      return createCollectionAction({
        parentCollectionId: currentCollection.id,
        name,
      });
    },
    [createCollectionAction, currentCollection, projectId],
  );

  const handleUpdateCollection = useCallback(
    async (props: UpdateCollectionProps): Promise<Collection> => {
      if (!projectId) throw noProject();
      refuseUpdateWrapper("useCollections().updateCollection", props, "next to collectionId");

      return updateCollectionAction(props);
    },
    [updateCollectionAction, projectId],
  );

  const handleDeleteCollection = useCallback(
    async ({ collection }: DeleteCollectionProps): Promise<DeleteCollectionResponse> => {
      if (!projectId) throw noProject();

      return deleteCollectionAction({ collection });
    },
    [deleteCollectionAction, projectId],
  );

  const handleAddToCollection = useCallback(
    async ({ entity }: AddToCollectionProps): Promise<void> => {
      if (!projectId) throw noProject();
      if (!currentCollection) throw noCurrentCollection("addToCollection");
      if (!entity?.id) throw missing("addToCollection", "an entity");

      await addToCollectionAction({
        collectionId: currentCollection.id,
        entity,
      });
    },
    [addToCollectionAction, currentCollection, projectId],
  );

  const handleRemoveFromCollection = useCallback(
    async ({ entityId }: RemoveFromCollectionProps): Promise<void> => {
      if (!projectId) throw noProject();
      if (!currentCollection) throw noCurrentCollection("removeFromCollection");
      if (!entityId) throw missing("removeFromCollection", "entityId");

      await removeFromCollectionAction({
        collectionId: currentCollection.id,
        entityId,
      });
    },
    [removeFromCollectionAction, currentCollection, projectId],
  );

  // Return the same interface as the original hook
  return useMemo(
    () => ({
      currentCollection,
      subCollections,
      loading,
      error,

      openCollection,
      goBack,
      goToRoot,

      createCollection: handleCreateCollection,
      updateCollection: handleUpdateCollection,
      deleteCollection: handleDeleteCollection,
      addToCollection: handleAddToCollection,
      removeFromCollection: handleRemoveFromCollection,
    }),
    [
      currentCollection,
      subCollections,
      loading,
      error,
      openCollection,
      goBack,
      goToRoot,
      handleCreateCollection,
      handleUpdateCollection,
      handleDeleteCollection,
      handleAddToCollection,
      handleRemoveFromCollection,
    ],
  );
}

export default useCollections;
