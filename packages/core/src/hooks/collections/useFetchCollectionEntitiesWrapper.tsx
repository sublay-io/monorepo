import { useViewerKey } from "../list/useViewerKey";
import { useState } from "react";
import {
  CollectionEntityIncludeParam,
  Entity,
  TopCommentsParams,
} from "../../interfaces/models/Entity";
import {
  CollectionEntitiesSortByOptions,
  SortByReaction,
  SortType,
} from "../../interfaces/EntityListSortByOptions";
import { useLazyFetchCollectionEntitiesQuery } from "../../store/api/collectionsApi";
import { useListLoader } from "../list/useListLoader";
import { sendableSortDir } from "../../helpers/oneWaySorts";
import { pageNumberPaging } from "../list/paging";
import useProject from "../projects/useProject";
import useCollections from "./useCollections";
import { useSublayDispatch, useSublaySelector } from "../../store/hooks";
import {
  setCollectionEntities,
  appendCollectionEntities,
  selectCollectionEntities,
} from "../../store/slices/collectionsSlice";
import { type SublayError, rethrowAsSublayError } from "../../errors/SublayError";

export interface UseFetchCollectionEntitiesWrapperProps extends TopCommentsParams {
  collectionId?: string | null; // Optional - defaults to current collection from Redux
  limit?: number;
  /** No `"saved"`: every entity in a collection is saved. */
  include?: CollectionEntityIncludeParam;
  defaultSortBy?: CollectionEntitiesSortByOptions;
  defaultSortByReaction?: SortByReaction;
  defaultSortDir?: "asc" | "desc";
  /** How a `metadata.<prop>` sort compares values. Default `"auto"`. */
  defaultSortType?: SortType;
}

export interface UseFetchCollectionEntitiesWrapperValues {
  entities: Entity[];
  loading: boolean;
  /** The last load failure. Cleared when the next load starts; `loadMore()` retries it. */
  error: SublayError | null;
  /** Whether `loadMore()` has anything to fetch: a next page, or a load that failed. */
  hasMore: boolean;
  sortBy: CollectionEntitiesSortByOptions;
  sortByReaction: SortByReaction;
  sortDir: "asc" | "desc";
  sortType: SortType;
  setSortBy: (newSortBy: CollectionEntitiesSortByOptions) => void;
  setSortByReaction: (newSortByReaction: SortByReaction) => void;
  setSortDir: (newSortDir: "asc" | "desc") => void;
  setSortType: (newSortType: SortType) => void;
  /**
   * Load the next page, or retry the load that failed (a failed first page
   * included). Does nothing while loading or when there is nothing more.
   * Never rejects.
   */
  loadMore: () => Promise<void>;
  /** Reload from page 1 with the current sort. Never rejects. */
  refetch: () => Promise<void>;
}

function useFetchCollectionEntitiesWrapper(
  props: UseFetchCollectionEntitiesWrapperProps
): UseFetchCollectionEntitiesWrapperValues {
  const {
    collectionId: passedCollectionId,
    limit = 20,
    defaultSortBy = "addedAt",
    defaultSortByReaction = "upvote",
    defaultSortDir = "desc",
    defaultSortType = "auto",
    include,
    topCommentsLimit,
    topCommentsSortByReaction,
  } = props;

  const dispatch = useSublayDispatch();
  const { projectId } = useProject();
  const { currentCollection } = useCollections();
  const [fetchCollectionEntitiesQuery] = useLazyFetchCollectionEntitiesQuery();

  // A different viewer is a different list (an account change empties the
  // collections in the store too).
  const viewerId = useViewerKey();

  const effectiveCollectionId = passedCollectionId ?? currentCollection?.id;

  // Read entities from shared Redux state — written here and by useCollectionsActions for optimistic updates
  const entities = useSublaySelector(selectCollectionEntities(effectiveCollectionId));

  const [sortBy, setSortBy] = useState<CollectionEntitiesSortByOptions>(defaultSortBy);
  // Only sent when sortBy is "top" (see collectionsApi).
  const [sortByReaction, setSortByReaction] = useState<SortByReaction>(defaultSortByReaction);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(defaultSortDir);
  // Only sent with a `metadata.<prop>` sort (see collectionsApi).
  const [sortType, setSortType] = useState<SortType>(defaultSortType);

  // The one request builder for every page.
  const buildParams = (page: number) => ({
    projectId: projectId as string,
    collectionId: effectiveCollectionId as string,
    page,
    limit,
    sortBy,
    // Each only as it is sent (see collectionsApi), so changing one the
    // current sort ignores doesn't reload the list.
    sortByReaction: sortBy === "top" ? sortByReaction : undefined,
    sortDir: sendableSortDir(sortBy, sortDir),
    sortType: sortBy.startsWith("metadata.") ? sortType : undefined,
    include,
    topCommentsLimit,
    topCommentsSortByReaction,
  });

  // The entities live in the shared store (useCollectionsActions writes to
  // them optimistically), so a reset leaves them in place until page 1
  // replaces them.
  const list = useListLoader<Entity, number>({
    enabled: !!projectId && !!effectiveCollectionId,
    // Serialized, so an inline `include` array (a fresh reference every
    // render) doesn't restart the list.
    resetKey: JSON.stringify([viewerId, buildParams(1)]),
    fetchPage: pageNumberPaging((page) =>
      fetchCollectionEntitiesQuery(buildParams(page)).unwrap().catch(rethrowAsSublayError)
    ),
    onPage: (page, replace) => {
      const collectionId = effectiveCollectionId as string;
      dispatch(
        replace
          ? setCollectionEntities({ collectionId, entities: page.items })
          : appendCollectionEntities({ collectionId, entities: page.items })
      );
    },
    errorLabel: "Failed to fetch collection entities:",
  });

  return {
    entities,
    loading: list.loading,
    error: list.error,
    hasMore: list.hasMore,
    sortBy,
    sortByReaction,
    sortDir,
    sortType,
    setSortBy,
    setSortByReaction,
    setSortDir,
    setSortType,
    loadMore: list.loadMore,
    refetch: list.refetch,
  };
}

export default useFetchCollectionEntitiesWrapper;
