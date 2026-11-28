import { useEffect, useMemo, useCallback } from "react";
import { useSublayDispatch, useSublaySelector } from "../../store/hooks";
import type { Entity } from "../../interfaces/models/Entity";

import {
  setProjectContext,
  selectCurrentCollection,
  selectSubCollections,
  selectCollectionsLoading,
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

  openCollection: (collection: Collection) => void;
  goBack: () => void;
  goToRoot: () => void;

  createCollection: (props: CreateCollectionProps) => Promise<void>;
  updateCollection: (props: UpdateCollectionProps) => Promise<void>;
  /**
   * Resolves to `{ deletedCollectionIds }` (the collection and every
   * collection under it) once the delete succeeds, or `undefined` when it
   * didn't happen.
   */
  deleteCollection: (
    props: DeleteCollectionProps,
  ) => Promise<DeleteCollectionResponse | undefined>;
  addToCollection: (props: AddToCollectionProps) => Promise<void>;
  removeFromCollection: (props: RemoveFromCollectionProps) => Promise<void>;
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

  // Wrapped CRUD operations that match the original interface
  const handleCreateCollection = useCallback(
    async ({ name }: CreateCollectionProps) => {
      if (!name) {
        console.error("No name provided.");
        return;
      }

      if (!currentCollection) {
        console.error("No current collection.");
        return;
      }

      if (!projectId) {
        console.error("No projectId available.");
        return;
      }

      await createCollectionAction({
        parentCollectionId: currentCollection.id,
        name,
      });
    },
    [createCollectionAction, currentCollection, projectId],
  );

  const handleUpdateCollection = useCallback(
    async (props: UpdateCollectionProps) => {
      refuseUpdateWrapper("useCollections().updateCollection", props, "next to collectionId");
      if (!projectId) {
        console.error("No projectId available.");
        return;
      }

      await updateCollectionAction(props);
    },
    [updateCollectionAction, projectId],
  );

  const handleDeleteCollection = useCallback(
    async ({ collection }: DeleteCollectionProps) => {
      if (!projectId) {
        console.error("No projectId available.");
        return;
      }

      return deleteCollectionAction({ collection });
    },
    [deleteCollectionAction, projectId],
  );

  const handleAddToCollection = useCallback(
    async ({ entity }: AddToCollectionProps) => {
      if (!entity?.id) {
        console.error("No entity provided.");
        return;
      }

      if (!currentCollection) {
        console.error("No current collection.");
        return;
      }

      if (!projectId) {
        console.error("No projectId available.");
        return;
      }

      await addToCollectionAction({
        collectionId: currentCollection.id,
        entity,
      });
    },
    [addToCollectionAction, currentCollection, projectId],
  );

  const handleRemoveFromCollection = useCallback(
    async ({ entityId }: RemoveFromCollectionProps) => {
      if (!currentCollection) {
        console.error("No current collection.");
        return;
      }

      if (!projectId) {
        console.error("No projectId available.");
        return;
      }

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
