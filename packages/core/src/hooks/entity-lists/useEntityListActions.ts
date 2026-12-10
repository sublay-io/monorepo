import { useCallback } from "react";
import { useStore } from "react-redux";
import { useSublayDispatch } from "../../store/hooks";
import type { SublayState } from "../../store/sublayReducers";
import {
  setEntityListLoading,
  setEntityListEntities,
  setEntityListHasMore,
  addEntity,
  removeEntity,
  selectEntityList,
} from "../../store/slices/entityListsSlice";
import { includesFiles } from "../../utils/includeParam";
import {
  useLazyFetchEntitiesQuery,
  useCreateEntityMutation,
  useDeleteEntityMutation,
} from "../../store/api/entityListsApi";
import { handleError as handleErrorUtil } from "../../utils/handleError";
import useProject from "../projects/useProject";
import type { Entity, EntityIncludeParam } from "../../interfaces/models/Entity";
import type { ReactionType } from "../../interfaces/models/Reaction";
import type { EntityListSortByOptions, SortByReaction, SortDirection, SortType } from "../../interfaces/EntityListSortByOptions";
import type { TimeFrame } from "../../interfaces/TimeFrame";
import type { LocationFilters } from "../../interfaces/entity-filters/LocationFilters";
import type { MetadataFilters } from "../../interfaces/entity-filters/MetadataFilters";
import type { TitleFilters } from "../../interfaces/entity-filters/TitleFilters";
import type { ContentFilters } from "../../interfaces/entity-filters/ContentFilters";
import type { AttachmentsFilters } from "../../interfaces/entity-filters/AttachmentsFilters";
import type { KeywordsFilters } from "../../interfaces/entity-filters/KeywordsFilters";
import type { NsfwFilter } from "../../interfaces/NsfwFilter";
import type { SpaceReputationContextObject } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError, rethrowAsSublayError, toSublayError } from "../../errors/SublayError";

interface FetchEntitiesOptions {
  page: number;

  // Sort properties
  sortBy: EntityListSortByOptions;
  sortByReaction?: SortByReaction;
  sortDir?: SortDirection | null;
  sortType?: SortType;

  // Filter properties
  timeFrame?: TimeFrame | null;
  userId?: string | null;
  followedOnly?: boolean;
  locationFilters?: LocationFilters | null;
  keywordsFilters?: KeywordsFilters | null;
  metadataFilters?: MetadataFilters | null;
  titleFilters?: TitleFilters | null;
  contentFilters?: ContentFilters | null;
  attachmentsFilters?: AttachmentsFilters | null;
  nsfwFilter?: NsfwFilter | null;

  // Configuration
  /** A source id, or `"none"` for entities with no source. `null` / left out: any source. */
  sourceId?: string | "none" | null;
  /** A space id, or `"none"` for entities in no space. `null` / left out: any space, or none. */
  spaceId?: string | "none" | null;
  limit: number;
  include?: EntityIncludeParam | null;
  topCommentsLimit?: number | null;
  topCommentsSortByReaction?: ReactionType | null;
  /**
   * Flattened to `spaceReputationId`/`spaceReputationDescendants` before it
   * reaches the serializer.
   */
  spaceReputation?: SpaceReputationContextObject | null;
}

interface CreateEntityOptions {
  /** `null` (or an empty string) is the same as leaving it out. */
  foreignId?: string | null;
  /** `null` (or an empty string) for none. */
  title?: string | null;
  /** `null` (or an empty string) for none. */
  content?: string | null;
  attachments?: Record<string, any>[];
  keywords?: string[];
  /** `null` for none. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  metadata?: Record<string, any>;
  sourceId?: string | null;
  /**
   * Set at creation only. Leave it out or pass `null` for none; an empty
   * string is refused.
   */
  spaceId?: string | null;
  insertPosition?: "first" | "last";
}

interface DeleteEntityOptions {
  entityId: string;
}

export interface UseEntityListActionsValues {
  fetchEntities: (props: { listId: string } & FetchEntitiesOptions) => Promise<Entity[] | null>;
  /** JSON only: to create an entity with images or files, use `useCreateEntity`. */
  createEntity: (props: { listId: string } & CreateEntityOptions) => Promise<Entity | undefined>;
  deleteEntity: (props: { listId: string } & DeleteEntityOptions) => Promise<void>;
}

/**
 * Redux-powered hook that provides all entity list actions
 * Uses RTK Query for stable function references and proper caching
 */
/**
 * The implementation: `fetchEntities` also takes the list hooks' internal
 * `isCurrent` guard as a second argument (a load superseded meanwhile writes
 * nothing). Internal — not exported from the package.
 */
export function useEntityListActionsWithGuard() {
  const dispatch = useSublayDispatch();
  const store = useStore<{ sublay: SublayState }>();

  // Get project and user context
  const { projectId } = useProject();

  // RTK Query hooks
  const [triggerFetchEntities] = useLazyFetchEntitiesQuery();
  const [createEntityMutation] = useCreateEntityMutation();
  const [deleteEntityMutation] = useDeleteEntityMutation();

  // Fetch entities action
  const fetchEntities = useCallback(
    async (
      { listId, ...options }: { listId: string } & FetchEntitiesOptions,
      isCurrent: () => boolean = () => true
    ): Promise<Entity[] | null> => {
      if (!projectId) {
        throw new SublayError("No project ID available");
      }

      if (!options.sortBy) {
        console.warn("sortBy is required for fetching entities");
        return null;
      }

      dispatch(setEntityListLoading({ listId, loading: true }));

      // Normalize the reputation params at this input boundary so the
      // `spaceReputation` object never reaches RTK Query's serializer.
      const reputationParams = buildSpaceReputationParams({
        spaceReputation: options.spaceReputation,
      });

      try {
        const result = await triggerFetchEntities({
          projectId,
          page: options.page,
          sortBy: options.sortBy,
          sortByReaction: options.sortByReaction,
          sortDir: options.sortDir,
          sortType: options.sortType,
          timeFrame: options.timeFrame,
          userId: options.userId,
          sourceId: options.sourceId,
          spaceId: options.spaceId,
          followedOnly: options.followedOnly ?? false,
          limit: options.limit,
          locationFilters: options.locationFilters,
          keywordsFilters: options.keywordsFilters,
          metadataFilters: options.metadataFilters,
          titleFilters: options.titleFilters,
          contentFilters: options.contentFilters,
          attachmentsFilters: options.attachmentsFilters,
          nsfwFilter: options.nsfwFilter,
          include: options.include,
          topCommentsLimit: options.topCommentsLimit,
          topCommentsSortByReaction: options.topCommentsSortByReaction,
          spaceReputationId: reputationParams.spaceReputationId,
          spaceReputationDescendants: reputationParams.spaceReputationDescendants,
        }).unwrap().catch(rethrowAsSublayError);

        // A newer load (or a reset) replaced this one: it writes nothing.
        if (!isCurrent()) return null;

        if (result) {
          const append = options.page > 1;
          dispatch(setEntityListEntities({ listId, entities: result.data, append }));
          dispatch(
            setEntityListHasMore({
              listId,
              hasMore: result.pagination.hasMore,
            })
          );
          return result.data;
        }

        return null;
      } catch (err) {
        if (!isCurrent()) throw err;
        console.error(
          `[EntityListActionsRedux] Failed to fetch entities for listId: ${listId}`,
          err
        );
        handleErrorUtil(err, "Failed to fetch entities:");
        throw toSublayError(err);
      } finally {
        if (isCurrent()) dispatch(setEntityListLoading({ listId, loading: false }));
      }
    },
    [dispatch, projectId, triggerFetchEntities]
  );

  // Create entity action
  const createEntity = useCallback(
    async ({
      listId,
      ...options
    }: { listId: string } & CreateEntityOptions): Promise<Entity | undefined> => {
      if (!projectId) {
        throw new SublayError("No project ID available");
      }

      // The list shows the new entity beside fetched ones, so it comes back
      // with the same files when the list reads them.
      const listInclude = selectEntityList(store.getState(), listId)?.include;

      try {
        const newEntity = await createEntityMutation({
          projectId,
          foreignId: options.foreignId,
          title: options.title,
          content: options.content,
          attachments: options.attachments,
          keywords: options.keywords,
          location: options.location,
          metadata: options.metadata,
          sourceId: options.sourceId,
          spaceId: options.spaceId,
          ...(includesFiles(listInclude) ? { include: "files" as const } : {}),
        }).unwrap().catch(rethrowAsSublayError);

        // Add to the list
        dispatch(
          addEntity({
            listId,
            entity: newEntity,
            insertPosition: options.insertPosition,
          })
        );

        return newEntity;
      } catch (err) {
        handleErrorUtil(err, "Failed to create entity");
        throw toSublayError(err);
      }
    },
    [dispatch, store, projectId, createEntityMutation]
  );

  // Delete entity action
  const deleteEntity = useCallback(
    async ({ listId, ...options }: { listId: string } & DeleteEntityOptions): Promise<void> => {
      if (!projectId) {
        throw new SublayError("No project ID available");
      }

      try {
        await deleteEntityMutation({
          projectId,
          entityId: options.entityId,
        }).unwrap().catch(rethrowAsSublayError);

        // Remove from the list
        dispatch(removeEntity({ listId, entityId: options.entityId }));
      } catch (err) {
        handleErrorUtil(err, "Failed to delete entity");
        throw toSublayError(err);
      }
    },
    [dispatch, projectId, deleteEntityMutation]
  );

  return {
    fetchEntities,
    createEntity,
    deleteEntity,
  };
}

/** The list's low-level actions. Each takes one object: `{ listId, ... }`. */
export function useEntityListActions(): UseEntityListActionsValues {
  return useEntityListActionsWithGuard();
}

export default useEntityListActions;
