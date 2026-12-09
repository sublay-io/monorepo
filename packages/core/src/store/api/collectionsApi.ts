import { baseApi } from "./baseApi";
import { sendableSortDir } from "../../helpers/oneWaySorts";
import { sendableTopCommentsParams } from "../../utils/topCommentsParams";
import type {
  Collection,
  DeleteCollectionResponse,
} from "../../interfaces/models/Collection";
import type {
  CollectionEntityIncludeParam,
  Entity,
} from "../../interfaces/models/Entity";
import type { ReactionType } from "../../interfaces/models/Reaction";
import type {
  CollectionEntitiesSortByOptions,
  SortByReaction,
  SortType,
} from "../../interfaces/EntityListSortByOptions";

// API parameters types
interface FetchRootCollectionParams {
  projectId: string;
}

interface FetchSubCollectionsParams {
  projectId: string;
  collectionId: string;
}

interface FetchCollectionEntitiesParams {
  projectId: string;
  collectionId: string;
  page?: number;
  limit?: number;
  sortBy?: CollectionEntitiesSortByOptions;
  sortByReaction?: SortByReaction;
  sortDir?: "asc" | "desc";
  /** How a `metadata.<prop>` sort compares values. */
  sortType?: SortType;
  include?: CollectionEntityIncludeParam;
  topCommentsLimit?: number | null;
  topCommentsSortByReaction?: ReactionType | null;
}

interface FetchCollectionEntitiesResponse {
  data: Entity[];
  pagination: {
    page: number;
    pageSize: number;
    totalPages: number;
    totalItems: number;
    hasMore: boolean;
  };
}

interface CreateCollectionParams {
  projectId: string;
  parentCollectionId: string;
  name: string;
}

interface UpdateCollectionParams {
  projectId: string;
  collectionId: string;
  update: { name: string };
}

interface DeleteCollectionParams {
  projectId: string;
  collectionId: string;
}

interface AddToCollectionParams {
  projectId: string;
  collectionId: string;
  entityId: string;
}

/**
 * The collection's summary after an add or remove. The server answers 201 when
 * the entity was newly added and 200 when it was already there (add), and 200
 * whether or not it was there (remove).
 */
interface CollectionEntityMutationResponse {
  id: string;
  name: string;
  /** The collection's `entityCount` after the change, as the viewer sees it. */
  entityCount: number;
}

interface RemoveFromCollectionParams {
  projectId: string;
  collectionId: string;
  entityId: string;
}

// Extended API with collections endpoints
export const collectionsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Fetch root collection
    fetchRootCollection: builder.query<Collection, FetchRootCollectionParams>({
      query: ({ projectId }) => ({
        url: `/${projectId}/collections/root`,
        method: "GET",
      }),
      providesTags: (result, error, { projectId }) => [
        { type: "Collection" as const, id: `${projectId}-ROOT` },
        ...(result ? [{ type: "Collection" as const, id: result.id }] : []),
      ],
    }),

    // Fetch sub-collections for a parent collection
    fetchSubCollections: builder.query<Collection[], FetchSubCollectionsParams>({
      query: ({ projectId, collectionId }) => ({
        url: `/${projectId}/collections/${collectionId}/sub-collections`,
        method: "GET",
      }),
      // The server answers `{ data: Collection[] }`; the cache keeps the array.
      transformResponse: (response: { data: Collection[] }) => response.data,
      providesTags: (result, error, { projectId, collectionId }) => [
        { type: "Collection" as const, id: `${projectId}-${collectionId}-SUBS` },
        ...(result?.map(({ id }) => ({
          type: "Collection" as const,
          id,
        })) ?? []),
      ],
    }),

    // Fetch paginated entities in a collection
    fetchCollectionEntities: builder.query<FetchCollectionEntitiesResponse, FetchCollectionEntitiesParams>({
      query: ({ projectId, collectionId, page, limit, sortBy, sortByReaction, sortDir, sortType, include, topCommentsLimit, topCommentsSortByReaction }) => ({
        url: `/${projectId}/collections/${collectionId}/entities`,
        method: "GET",
        params: {
          page,
          limit,
          sortBy,
          // The server only accepts sortByReaction with sortBy=top (400 otherwise).
          sortByReaction: sortBy === "top" ? sortByReaction : undefined,
          // The server refuses sortDir with hot and controversial.
          sortDir: sendableSortDir(sortBy, sortDir),
          // Only a metadata sort reads it.
          sortType: sortBy?.startsWith("metadata.") ? sortType : undefined,
          include: Array.isArray(include) ? include.join(',') : include,
          // Only with include=topComments (the server 400s them otherwise).
          ...sendableTopCommentsParams(include, topCommentsLimit, topCommentsSortByReaction),
        },
      }),
      providesTags: (result, error, { collectionId }) => [
        { type: "CollectionEntities" as const, id: collectionId },
      ],
    }),

    // Create a new sub-collection
    createCollection: builder.mutation<Collection, CreateCollectionParams>({
      query: ({ projectId, parentCollectionId, name }) => ({
        url: `/${projectId}/collections/${parentCollectionId}/sub-collections`,
        method: "POST",
        body: { name },
      }),
      invalidatesTags: (result, error, { projectId, parentCollectionId }) => [
        { type: "Collection" as const, id: `${projectId}-${parentCollectionId}-SUBS` },
        ...(result ? [{ type: "Collection" as const, id: result.id }] : []),
      ],
    }),

    // Update collection properties (flat structure - matches space update pattern)
    updateCollection: builder.mutation<Collection, UpdateCollectionParams>({
      query: ({ projectId, collectionId, update }) => ({
        url: `/${projectId}/collections/${collectionId}`,
        method: "PATCH",
        body: update,
      }),
      // Optimistically update the cache
      async onQueryStarted(
        { projectId, collectionId, update },
        { dispatch, queryFulfilled }
      ) {
        // Update in all relevant queries
        const patches: any[] = [];

        // Update root collection if it's the one being updated
        patches.push(
          dispatch(
            collectionsApi.util.updateQueryData(
              "fetchRootCollection",
              { projectId },
              (draft) => {
                if (draft && draft.id === collectionId) {
                  if (update.name !== undefined) {
                    draft.name = update.name;
                  }
                }
              }
            )
          )
        );

        // Update in sub-collections queries (we need to find which parent contains this collection)
        // This is a simplified approach - in a real app you might want more sophisticated cache management
        try {
          await queryFulfilled;
        } catch {
          // Revert optimistic update on failure
          patches.forEach((patch) => patch.undo());
        }
      },
      invalidatesTags: (result, error, { collectionId }) => [
        { type: "Collection" as const, id: collectionId },
      ],
    }),

    // Delete a collection
    // Answers `{ deletedCollectionIds }` (the collection and every collection
    // under it).
    deleteCollection: builder.mutation<DeleteCollectionResponse, DeleteCollectionParams>({
      query: ({ projectId, collectionId }) => ({
        url: `/${projectId}/collections/${collectionId}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, { projectId, collectionId }) => [
        { type: "Collection" as const, id: collectionId },
        // Invalidate all sub-collections queries since we don't know which parent this belonged to
        { type: "Collection" as const, id: `${projectId}-SUBS-ALL` },
      ],
    }),

    // Add entity to collection (POST - create relationship)
    addToCollection: builder.mutation<CollectionEntityMutationResponse, AddToCollectionParams>({
      query: ({ projectId, collectionId, entityId }) => ({
        url: `/${projectId}/collections/${collectionId}/entities`,
        method: "POST",
        body: { entityId },
      }),
      invalidatesTags: (result, error, { collectionId }) => [
        { type: "Collection" as const, id: collectionId },
        { type: "CollectionEntities" as const, id: collectionId },
      ],
    }),

    // Remove entity from collection (DELETE - remove relationship)
    removeFromCollection: builder.mutation<CollectionEntityMutationResponse, RemoveFromCollectionParams>({
      query: ({ projectId, collectionId, entityId }) => ({
        url: `/${projectId}/collections/${collectionId}/entities/${entityId}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, { collectionId }) => [
        { type: "Collection" as const, id: collectionId },
        { type: "CollectionEntities" as const, id: collectionId },
      ],
    }),
  }),
});

// Export hooks for use in components
export const {
  useFetchRootCollectionQuery,
  useLazyFetchRootCollectionQuery,
  useFetchSubCollectionsQuery,
  useLazyFetchSubCollectionsQuery,
  useFetchCollectionEntitiesQuery,
  useLazyFetchCollectionEntitiesQuery,
  useCreateCollectionMutation,
  useUpdateCollectionMutation,
  useDeleteCollectionMutation,
  useAddToCollectionMutation,
  useRemoveFromCollectionMutation,
} = collectionsApi;

// Export for manual cache management
export const {
  fetchRootCollection,
  fetchSubCollections,
  fetchCollectionEntities,
  createCollection,
  updateCollection,
  deleteCollection,
  addToCollection,
  removeFromCollection,
} = collectionsApi.endpoints;